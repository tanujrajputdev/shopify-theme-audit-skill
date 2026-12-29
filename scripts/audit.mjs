#!/usr/bin/env node
// Shopify theme audit. Node 18+, no dependencies. Reads the theme; never writes to it.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { findThemeRoot, Theme } from './lib/theme.mjs';
import { runSourceChecks } from './lib/source-checks.mjs';
import { runLiveChecks } from './lib/live-checks.mjs';
import { buildResult, compare, toMarkdown } from './lib/report.mjs';

const HOME = join(dirname(fileURLToPath(import.meta.url)), '..');
const registry = JSON.parse(readFileSync(join(HOME, 'checks.json'), 'utf8'));
const REFERENCES = ['before-after.md', 'audit-checklist.md', 'seo-aeo-geo-checklist.md', 'apps-audit.md'];
const SEVERITIES = ['critical', 'high', 'medium', 'low'];

const HELP = `Usage:
  audit.mjs [theme-folder]            audit theme files (default: current folder)
  audit.mjs --url store.com           audit a published storefront's HTML
  audit.mjs [folder] --url store.com  both, scored together
  audit.mjs explain <ID> [<ID>...]    print the check and its fix
  audit.mjs list                      list every check

Options:
  --json <file>       save full results (use as a later --baseline)
  --md <file>         save the report
  --baseline <file>   compare with an earlier --json file
  --fail-on <level>   exit 1 on findings at this severity or worse (new ones only, with --baseline)
  --limit <n>         places to show per check (default 5)
  --no-theme-check    skip Shopify's linter

Set PSI_API_KEY to add measured speed to --url runs.`;

function fail(message) {
  console.error(message);
  process.exit(2);
}

/** Sections of the reference files whose heading names `id`, ignoring "#" lines in code fences. */
export function explain(id) {
  const names = (heading) => new RegExp(`(^|[^\\w-])${id}(?![\\w-])`).test(heading);
  const parts = [];
  for (const file of REFERENCES) {
    let fenced = false;
    let level = 0;
    let taking = null;
    for (const line of readFileSync(join(HOME, file), 'utf8').split('\n')) {
      if (/^\s*(>\s*)?```/.test(line)) fenced = !fenced;
      const h = fenced ? null : line.match(/^(#{1,4}) (.*)/);
      if (h && taking && h[1].length <= level) taking = null;
      if (h && !taking && names(h[2])) {
        level = h[1].length;
        parts.push((taking = [`<!-- ${file} -->`]));
      }
      taking?.push(line);
    }
  }
  return parts.map((p) => p.join('\n').replace(/\n+---\s*$/, '').trimEnd()).join('\n\n');
}

function runThemeCheck(root) {
  const covered = new Set(['ParserBlockingScript', 'DeprecatedFilter', 'DeprecatedTag', 'ImgWidthAndHeight', 'DeprecateLazysizes', 'DeprecateBgsizes']);
  return new Promise((done) => {
    execFile('shopify', ['theme', 'check', '--path', root, '--output', 'json', '--no-color'], { maxBuffer: 1e8, timeout: 180_000 }, (error, stdout) => {
      if (error?.code === 'ENOENT') return done({ ran: false, reason: 'the Shopify CLI is not installed.' });
      let report;
      try { report = JSON.parse(stdout.slice(stdout.indexOf('['))); } catch { return done({ ran: false, reason: 'the Shopify CLI returned no readable result.' }); }
      const all = report.flatMap((r) => r.offenses.map((o) => ({ file: relative(root, r.path), line: o.start_row + 1, check: o.check, severity: o.severity, message: o.message })));
      const own = all.filter((o) => !covered.has(o.check));
      const errors = own.filter((o) => o.severity === 'error');
      done({ ran: true, errors: errors.length, warnings: own.length - errors.length, overlap: all.length - own.length, top: errors.slice(0, 10) });
    });
  });
}

function readIgnore(root, notes) {
  const path = join(root, '.theme-audit.json');
  if (!existsSync(path)) return [];
  let rules;
  try { rules = JSON.parse(readFileSync(path, 'utf8')).ignore ?? []; } catch { return fail(`${path} is not valid JSON.`); }
  return rules.filter((r) => {
    if (r.id && r.reason) return true;
    notes.push(`.theme-audit.json: skipped the ${r.id ?? 'unnamed'} rule because it has no reason.`);
    return false;
  });
}

async function main() {
  let args;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: {
        url: { type: 'string' }, json: { type: 'string' }, md: { type: 'string' }, baseline: { type: 'string' },
        'fail-on': { type: 'string' }, limit: { type: 'string', default: '5' }, 'no-theme-check': { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) { return fail(`${error.message}\n\n${HELP}`); }
  const { values: opt, positionals: [first, ...rest] } = args;
  if (opt.help) return console.log(HELP);

  if (first === 'list') {
    for (const c of registry.checks) console.log(`${c.id.padEnd(7)} ${c.severity.padEnd(8)} ${c.by.join('+').padEnd(11)} ${c.title}`);
    return;
  }
  if (first === 'explain') {
    if (!rest.length) return fail('Name at least one check, e.g. explain C3');
    for (const raw of rest) {
      const id = raw.toUpperCase();
      const retired = registry.retired[id];
      const check = registry.checks.find((c) => c.id === id);
      if (retired) console.log(`# ${id} is retired\n\n${retired.why}${retired.now ? ` See ${retired.now}.` : ''}\n`);
      else if (!check) console.log(`# ${id}: no such check\n`);
      else console.log(`# ${id}: ${check.title} (${check.severity}, −${registry.points[check.severity]})\n\n${explain(id)}\n`);
    }
    return;
  }
  if (opt['fail-on'] && !SEVERITIES.includes(opt['fail-on'])) return fail(`--fail-on takes one of: ${SEVERITIES.join(', ')}`);
  const limit = Number(opt.limit);
  if (!Number.isInteger(limit) || limit < 1) return fail('--limit takes a whole number of 1 or more.');

  const root = findThemeRoot(resolve(first ?? '.'));
  if (!root && (first || !opt.url)) return fail(`No layout/theme.liquid under ${resolve(first ?? '.')}. Pass the theme folder, or --url for a live store.`);
  const useSource = Boolean(root && (first || !opt.url));

  let baseline = null;
  if (opt.baseline) {
    try { baseline = JSON.parse(readFileSync(opt.baseline, 'utf8')); } catch { return fail(`Cannot read the baseline ${opt.baseline}.`); }
    if (!baseline.score || !Array.isArray(baseline.checks)) return fail(`${opt.baseline} is not a saved audit.`);
  }

  const notes = [];
  const theme = useSource ? new Theme(root) : null;
  const ignore = useSource ? readIgnore(root, notes) : [];
  const [source, live, themeCheck] = await Promise.all([
    theme ? runSourceChecks(theme) : null,
    opt.url ? runLiveChecks(opt.url, { psiKey: process.env.PSI_API_KEY }) : null,
    theme && !opt['no-theme-check'] ? runThemeCheck(root) : null,
  ]);
  if (live && !live.pages.length && !source) return fail(live.notes.join('\n'));
  if (live) notes.push(...live.notes);

  const result = buildResult({
    registry,
    ignore,
    findings: [...(source?.findings ?? []), ...(live?.findings ?? [])],
    date: new Date().toISOString().slice(0, 10),
    basis: [source && 'theme files', live?.pages.length && `live HTML of ${live.pages.join(', ')}`].filter(Boolean).join(' and '),
    theme: theme && { name: theme.name, version: theme.version, architecture: theme.architecture, files: theme.files.size },
    store: live?.base ?? null,
    apps: [...(source?.apps ?? []), ...(live?.apps ?? []).filter((a) => !source?.apps.some((s) => s.name === a.name && s.active))],
    speed: live?.speed ?? null,
    themeCheck,
    notes,
  });
  const diff = baseline && compare(baseline, result);
  const report = toMarkdown(result, { diff, limit });
  if (opt.json) writeFileSync(opt.json, `${JSON.stringify(result, null, 2)}\n`);
  if (opt.md) writeFileSync(opt.md, report);
  console.log(report);

  if (opt['fail-on']) {
    const bad = SEVERITIES.slice(0, SEVERITIES.indexOf(opt['fail-on']) + 1);
    const pool = diff ? diff.added.map((f) => f.id) : result.checks.map((c) => c.id);
    if (pool.some((id) => bad.includes(registry.checks.find((c) => c.id === id).severity))) process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
