// Loads a theme from disk and answers "what does this file pull in?" and
// "what renders first on this template?", which most loading checks depend on.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { Source } from './liquid.mjs';

const DIRS = ['layout', 'templates', 'sections', 'snippets', 'blocks', 'assets', 'config'];
const MAX_BYTES = 3_000_000;

export function findThemeRoot(dir) {
  for (const sub of ['', 'src', 'theme', 'shopify', 'dist']) {
    if (existsSync(join(dir, sub, 'layout', 'theme.liquid'))) return join(dir, sub);
  }
  return null;
}

/** Shopify prefixes generated JSON with a block comment, so plain JSON.parse fails on it. */
export function parseThemeJson(text) {
  try {
    return JSON.parse(text.replace(/^\s*\/\*[\s\S]*?\*\//, ''));
  } catch {
    return null;
  }
}

export class Theme {
  constructor(root) {
    this.root = root;
    this.files = new Map(); // path -> Source (liquid only)
    this.raw = new Map(); // path -> text (json, js, css)
    for (const dir of DIRS) this.#walk(join(root, dir));

    this.settings = parseThemeJson(this.raw.get('config/settings_data.json') ?? '') ?? {};
    const schema = parseThemeJson(this.raw.get('config/settings_schema.json') ?? '') ?? [];
    const info = Array.isArray(schema) ? schema.find((s) => s?.name === 'theme_info') : null;
    this.name = info?.theme_name ?? 'Unknown theme';
    this.version = info?.theme_version ?? null;
    this.layout = this.files.get('layout/theme.liquid');
  }

  #walk(dir) {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) this.#walk(full);
      if (!entry.isFile() || statSync(full).size > MAX_BYTES) continue;
      const path = relative(this.root, full).split(sep).join('/');
      if (path.endsWith('.liquid') && !/\.(css|scss|js)\.liquid$/.test(path)) {
        this.files.set(path, new Source(path, readFileSync(full, 'utf8')));
      } else if (/\.(json|js|css|scss|liquid)$/.test(path)) {
        this.raw.set(path, readFileSync(full, 'utf8'));
      }
    }
  }

  get architecture() {
    const has = (re) => [...this.files.keys(), ...this.raw.keys()].some((p) => re.test(p));
    const usesBlockTag = [...this.files.values()].some((f) => f.statements.some((s) => s.name === 'block'));
    if (has(/^templates\/.+\.json$/)) return has(/^blocks\//) ? 'Online Store 2.0 with theme blocks' : 'Online Store 2.0';
    if (usesBlockTag) return 'Liquid templates with block tags';
    return 'Legacy (1.0): Liquid templates only';
  }

  /** Theme files a source renders directly. */
  refs(source) {
    const out = [];
    for (const s of source.statements) {
      const name = s.expr.match(/^['"]([^'"]+)['"]/)?.[1];
      if (!name) continue;
      if (s.name === 'render' || s.name === 'include') out.push(`snippets/${name}.liquid`);
      else if (s.name === 'section') out.push(`sections/${name}.liquid`);
      else if (s.name === 'sections') out.push(...this.jsonSections(`sections/${name}.json`));
      else if (s.name === 'block') out.push(`blocks/${name}.liquid`);
      else if (s.name === 'content_for' && name === 'block') {
        const type = s.expr.match(/type:\s*['"]([^'"]+)['"]/)?.[1];
        if (type) out.push(`blocks/${type}.liquid`);
      }
    }
    return out.filter((p) => this.files.has(p));
  }

  /** `start` plus everything it renders, breadth first. `only` limits which refs are followed. */
  closure(starts, { depth = 4, only = null } = {}) {
    const seen = new Set(starts.filter((p) => this.files.has(p)));
    let edge = [...seen];
    for (let d = 0; d < depth && edge.length; d++) {
      const next = [];
      for (const path of edge) {
        for (const ref of this.refs(this.files.get(path))) {
          if (seen.has(ref) || (only && !only.test(ref))) continue;
          seen.add(ref);
          next.push(ref);
        }
      }
      edge = next;
    }
    return [...seen].map((p) => this.files.get(p));
  }

  /** Section files listed by a JSON template or section group, in render order. */
  jsonSections(path) {
    const json = parseThemeJson(this.raw.get(path) ?? '');
    if (!json?.sections) return [];
    return (json.order ?? Object.keys(json.sections))
      .map((id) => json.sections[id])
      .filter((s) => s && !s.disabled && typeof s.type === 'string')
      .map((s) => `sections/${s.type}.liquid`);
  }

  /** The first section on a template, e.g. the homepage hero. Null if it cannot be resolved. */
  firstSection(template) {
    const first = this.jsonSections(`templates/${template}.json`)[0];
    return first && this.files.has(first) ? first : null;
  }

  /** Text of the layout up to </head>, plus the snippets rendered inside it. */
  get head() {
    if (this._head) return this._head;
    if (!this.layout) return (this._head = { end: 0, snippets: [] });
    const at = this.layout.markup.search(/<\/head/i);
    const end = at === -1 ? this.layout.markup.length : at;
    const direct = this.layout.statements
      .filter((s) => s.offset < end && (s.name === 'render' || s.name === 'include'))
      .map((s) => `snippets/${s.expr.match(/^['"]([^'"]+)['"]/)?.[1]}.liquid`);
    return (this._head = { end, snippets: this.closure(direct, { only: /^snippets\// }) });
  }

  gzipSize(assetPath) {
    const text = this.raw.get(assetPath) ?? this.raw.get(`${assetPath}.liquid`);
    return text ? gzipSync(text).length : 0;
  }
}
