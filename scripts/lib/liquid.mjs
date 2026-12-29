// A small, dependency-free reader for Liquid + HTML. It is not a full parser: it knows
// enough to find tags, attributes and enclosing if/for blocks without being fooled by
// comments, schema JSON, script bodies, or a ">" inside {{ ... }}.

export const blank = (s) => s.replace(/[^\n]/g, ' ');

const block = (name) =>
  new RegExp(`{%-?\\s*${name}\\b[^%]*-?%}[\\s\\S]*?{%-?\\s*end${name}\\s*-?%}`, 'g');

/** Index just past the tag that opens at `i` (text[i] === '<'), skipping Liquid and quotes. */
export function findTagEnd(text, i) {
  let quote = null;
  for (let p = i + 1; p < text.length; p++) {
    if (text[p] === '{' && (text[p + 1] === '{' || text[p + 1] === '%')) {
      const close = text.indexOf(text[p + 1] === '{' ? '}}' : '%}', p + 2);
      if (close === -1) return text.length;
      p = close + 1;
      continue;
    }
    if (quote) {
      if (text[p] === quote) quote = null;
    } else if (text[p] === '"' || text[p] === "'") quote = text[p];
    else if (text[p] === '>') return p + 1;
  }
  return text.length;
}

/** Attributes of one HTML tag. Attributes wrapped in {% if %} still count as present. */
export function parseAttrs(tag) {
  const attrs = {};
  let p = tag.search(/[\s/>]/);
  if (p === -1) return attrs;
  const liquidEnd = (at) => {
    const close = tag.indexOf(tag[at + 1] === '{' ? '}}' : '%}', at + 2);
    return close === -1 ? tag.length : close + 2;
  };
  const isLiquid = (at) => tag[at] === '{' && (tag[at + 1] === '{' || tag[at + 1] === '%');
  while (p < tag.length) {
    if (isLiquid(p)) { p = liquidEnd(p); continue; }
    if (/[\s/>"'=]/.test(tag[p])) { p++; continue; }
    const start = p;
    while (p < tag.length && !/[\s=>"']/.test(tag[p]) && !isLiquid(p) && !(tag[p] === '/' && tag[p + 1] === '>')) p++;
    if (p === start) { p++; continue; }
    const name = tag.slice(start, p).toLowerCase();
    let q = p;
    while (/\s/.test(tag[q] ?? '')) q++;
    let value = null;
    if (tag[q] === '=') {
      q++;
      while (/\s/.test(tag[q] ?? '')) q++;
      const quote = tag[q] === '"' || tag[q] === "'" ? tag[q++] : null;
      const from = q;
      while (q < tag.length) {
        if (isLiquid(q)) { q = liquidEnd(q); continue; }
        if (quote ? tag[q] === quote : /[\s>]/.test(tag[q])) break;
        q++;
      }
      value = tag.slice(from, q);
      p = quote ? q + 1 : q;
    }
    if (!(name in attrs)) attrs[name] = value;
  }
  return attrs;
}

/** True for a plain attribute or one a framework binds, such as Vue's :alt or Alpine's x-bind:alt. */
export const hasAttr = (attrs, name) => [name, `:${name}`, `v-bind:${name}`, `x-bind:${name}`].some((n) => n in attrs);

const OPENERS = new Set(['if', 'unless', 'case', 'for', 'tablerow', 'form', 'paginate', 'capture']);

export class Source {
  constructor(path, text) {
    this.path = path;
    this.text = text;
    this.lineStarts = [0];
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') this.lineStarts.push(i + 1);

    // `code`: comments, docs and schema blanked out. Offsets and line numbers are unchanged.
    // `sent`: Liquid comments removed, HTML comments kept, because the browser receives those.
    this.sent = text
      .replace(block('comment'), blank)
      .replace(block('doc'), blank)
      .replace(/{%-?\s*#[\s\S]*?%}/g, blank);
    this.code = this.sent
      .replace(/<!--[\s\S]*?-->/g, blank)
      .replace(block('schema'), blank);

    // `markup`: also blanks script/style bodies, so only real HTML tags remain.
    this.markup = this.code
      .replace(block('javascript'), blank)
      .replace(block('stylesheet'), blank);
    for (const name of ['script', 'style']) {
      const re = new RegExp(`<${name}(?=[\\s>])`, 'gi');
      let m;
      while ((m = re.exec(this.markup))) {
        const end = findTagEnd(this.markup, m.index);
        const rest = this.markup.slice(end);
        const close = rest.search(new RegExp(`</${name}`, 'i'));
        if (close > 0) {
          this.markup = this.markup.slice(0, end) + blank(rest.slice(0, close)) + rest.slice(close);
        }
        re.lastIndex = end;
      }
    }
  }

  lineAt(offset) {
    let lo = 0;
    let hi = this.lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.lineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  }

  lineText(line) {
    return this.text.slice(this.lineStarts[line - 1], this.lineStarts[line] ?? undefined).trim();
  }

  /** Every `<name ...>` in the real markup, with parsed attributes. */
  tags(name) {
    const re = new RegExp(`<${name}(?=[\\s>/])`, 'gi');
    const out = [];
    let m;
    while ((m = re.exec(this.markup))) {
      const end = findTagEnd(this.markup, m.index);
      const raw = this.markup.slice(m.index, end);
      out.push({ offset: m.index, end, raw, attrs: parseAttrs(raw) });
      re.lastIndex = end;
    }
    return out;
  }

  /** Every Liquid statement: `{{ }}` outputs, `{% %}` tags, and each line of `{% liquid %}`. */
  get statements() {
    if (this._statements) return this._statements;
    const out = [];
    const re = /{{-?([\s\S]*?)-?}}|{%-?([\s\S]*?)-?%}/g;
    let m;
    while ((m = re.exec(this.code))) {
      if (m[1] !== undefined) {
        out.push({ offset: m.index, name: 'output', expr: m[1].trim() });
        continue;
      }
      const body = m[2];
      const bodyAt = m.index + m[0].indexOf(body);
      const lines = /^\s*liquid\b/.test(body)
        ? body.replace(/^(\s*)liquid/, '$1      ').matchAll(/[^\n]+/g)
        : [Object.assign([body], { index: 0 })];
      for (const l of lines) {
        const t = l[0].trim();
        if (!t || t.startsWith('#')) continue;
        const [, name, expr] = t.match(/^(\S+)\s*([\s\S]*)$/);
        const offset = bodyAt + l.index + l[0].search(/\S/);
        out.push(name === 'echo' ? { offset, name: 'output', expr } : { offset, name, expr });
      }
    }
    return (this._statements = out);
  }

  /** Enclosing Liquid blocks at `offset`, outermost first: [{ kind, expr }]. */
  contextAt(offset) {
    if (!this._contexts) {
      const stack = [];
      this._contexts = [{ offset: -1, stack: [] }];
      for (const s of this.statements) {
        if (OPENERS.has(s.name)) stack.push({ kind: s.name, expr: s.expr });
        else if (/^end/.test(s.name) && OPENERS.has(s.name.slice(3))) {
          const at = stack.map((b) => b.kind).lastIndexOf(s.name.slice(3));
          if (at !== -1) stack.length = at;
        } else if (['elsif', 'when', 'else'].includes(s.name) && stack.length) {
          const top = stack.at(-1);
          stack[stack.length - 1] = { kind: top.kind, expr: `${top.expr} | ${s.name} ${s.expr}` };
        } else continue;
        this._contexts.push({ offset: s.offset, stack: [...stack] });
      }
    }
    let lo = 0;
    let hi = this._contexts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this._contexts[mid].offset <= offset) lo = mid;
      else hi = mid - 1;
    }
    return this._contexts[lo].stack;
  }
}
