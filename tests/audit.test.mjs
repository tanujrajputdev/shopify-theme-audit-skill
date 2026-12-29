import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { explain } from '../scripts/audit.mjs';
import { findTagEnd, parseAttrs, Source } from '../scripts/lib/liquid.mjs';
import { isOwnHost, runLiveChecks } from '../scripts/lib/live-checks.mjs';
import { buildResult, compare } from '../scripts/lib/report.mjs';
import { blockingRule, parseRobots } from '../scripts/lib/robots.mjs';
import { runSourceChecks } from '../scripts/lib/source-checks.mjs';
import { Theme } from '../scripts/lib/theme.mjs';
import { parseThemeCheck } from '../scripts/lib/theme-check.mjs';
import { BROKEN, BROKEN_EXPECTED, CLEAN, writeTheme } from './themes.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const registry = JSON.parse(readFileSync(join(ROOT, 'checks.json'), 'utf8'));
const made = [];
const build = (files) => { const root = writeTheme(files); made.push(root); return root; };
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
const scan = (files) => runSourceChecks(new Theme(build(files)));
const cli = (...args) =>
  new Promise((done) => execFile(process.execPath, [join(ROOT, 'scripts/audit.mjs'), ...args], (error, stdout, stderr) => done({ code: error?.code ?? 0, stdout, stderr })));

test('finds every planted defect at its exact line, and nothing else', () => {
  const found = scan(BROKEN).findings.filter((f) => !f.review).map((f) => `${f.id} ${f.file}:${f.line}`);
  assert.deepEqual([...new Set(found)].sort(), [...BROKEN_EXPECTED].sort());
});

test('covers every check the registry says the scanner does on source', () => {
  const planted = new Set(BROKEN_EXPECTED.map((e) => e.split(' ')[0]));
  const missing = registry.checks.filter((c) => c.by.includes('source') && !planted.has(c.id)).map((c) => c.id);
  assert.deepEqual(missing, ['S-C3']); // tested on its own below, since H6 needs a canonical
  const noCanonical = { ...CLEAN, 'snippets/meta-tags.liquid': CLEAN['snippets/meta-tags.liquid'].replace(/<link.*\n/, '') };
  assert.deepEqual(scan(noCanonical).findings.map((f) => f.id), ['S-C3']);
});

test('reports nothing on a clean theme full of decoys', () => {
  assert.deepEqual(scan(CLEAN).findings, []);
});

test('never repeats a credential', () => {
  const secret = scan(BROKEN).findings.find((f) => f.id === 'SEC-C2');
  assert.match(secret.evidence, /value hidden/);
  assert.ok(!JSON.stringify(secret).includes('a1b2c3d4'));
});

test('reads app state from the theme editor data', () => {
  const { apps } = scan(BROKEN);
  assert.equal(apps.find((a) => a.name === 'Loox').active, true);
  assert.equal(apps.find((a) => a.name === 'Klaviyo').active, false);
});

test('reads tags and attributes that contain Liquid', () => {
  const tag = `<img alt="{{ a | default: "x > y" }}" {% if b %}loading="lazy"{% endif %} width=10 hidden>`;
  assert.equal(findTagEnd(`${tag}<p>`, 0), tag.length);
  assert.deepEqual(Object.keys(parseAttrs(tag)), ['alt', 'loading', 'width', 'hidden']);
  const src = new Source('x', '{% liquid\n  for a in b\n    if c\n      echo a\n    endif\n  endfor\n%}');
  const echo = src.statements.find((s) => s.name === 'output');
  assert.equal(src.lineAt(echo.offset), 4);
  assert.deepEqual(src.contextAt(echo.offset).map((b) => b.kind), ['for', 'if']);
});

test('applies robots.txt the way crawlers do', () => {
  const groups = parseRobots('User-agent: *\nDisallow: /cart\nAllow: /cart/ok\nDisallow: /*.pdf$\n\nUser-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: Open\nAllow: /');
  assert.equal(blockingRule(groups, 'OAI-SearchBot', '/products/x'), null); // unnamed, so it follows *
  assert.equal(blockingRule(groups, 'OAI-SearchBot', '/cart').line, 2);
  assert.equal(blockingRule(groups, 'OAI-SearchBot', '/cart/ok'), null); // longest match wins
  assert.ok(blockingRule(groups, 'x', '/a.pdf'));
  assert.equal(blockingRule(groups, 'x', '/a.pdf?b'), null);
  assert.ok(blockingRule(groups, 'ccbot', '/products/x'));
  assert.equal(blockingRule(groups, 'Open', '/cart'), null); // its own group replaces *
});

const result = (findings, ignore) => buildResult({ registry, findings, ignore, basis: 'x', apps: [], notes: [] });
const finding = (id, file = 'a', evidence = id) => ({ id, file, line: 1, evidence, note: '', review: false });

test('scores each failed check once, and ignores review items', () => {
  const r = result([finding('C3', 'a'), finding('C3', 'b'), finding('S-L1'), { ...finding('H5'), review: true }]);
  assert.deepEqual(r.score, { overall: 89, technical: 90, search: 99, grade: 'B' });
  assert.equal(result([finding('C3')], [{ id: 'C3', file: 'a', reason: 'ok' }]).score.overall, 100);
});

test('compares two runs even when lines have moved', () => {
  const before = result([finding('C3'), finding('C6'), finding('C6')]);
  const moved = { ...finding('C6'), line: 99 };
  const diff = compare(before, result([moved, finding('L1')]));
  assert.deepEqual([diff.fixed.map((f) => f.id), diff.added.map((f) => f.id)], [['C3', 'C6'], ['L1']]);
});

test('command line: save, ignore, compare, fail and refuse', async () => {
  const root = build(BROKEN);
  const saved = join(root, 'before.json');
  const first = await cli(root, '--no-theme-check', '--json', saved, '--fail-on', 'critical');
  assert.equal(first.code, 1);
  writeFileSync(join(root, '.theme-audit.json'), JSON.stringify({ ignore: [{ id: 'L1', reason: 'kept on purpose' }, { id: 'C1' }] }));
  writeFileSync(join(root, 'sections/main-search.liquid'), '<h2>{{ search.terms | escape }}</h2>\n');
  const second = await cli(root, '--no-theme-check', '--baseline', saved, '--fail-on', 'low');
  assert.equal(second.code, 0); // old problems remain, but none are new
  assert.match(second.stdout, /Fixed: SEC-C1/);
  assert.match(second.stdout, /1 finding\(s\) hidden/);
  assert.match(second.stdout, /skipped the C1 rule because it has no reason/);
  const refused = await Promise.all([cli(join(root, 'assets')), cli('--nope'), cli(root, '--limit', '0'), cli(root, '--fail-on', 'bad')]);
  assert.deepEqual(refused.map((r) => r.code), [2, 2, 2, 2]);
});

test('every check can be explained, and docs name only real checks', () => {
  const known = new Set([...registry.checks.map((c) => c.id), ...Object.keys(registry.retired)]);
  for (const c of registry.checks) {
    assert.ok(explain(c.id).length > 40, `${c.id} has no explanation`);
    assert.ok(!registry.retired[c.id], `${c.id} is both active and retired`);
    if (!c.by.includes('review')) assert.match(explain(c.id), /before-after|\*\*Fix/, `${c.id} has no fix`);
  }
  for (const [id, r] of Object.entries(registry.retired)) if (r.now) assert.ok(registry.checks.some((c) => c.id === r.now), `${id} points nowhere`);
  for (const file of ['before-after.md', 'audit-checklist.md', 'seo-aeo-geo-checklist.md', 'apps-audit.md', 'CLAUDE.md', 'README.md']) {
    for (const [, id] of readFileSync(join(ROOT, file), 'utf8').matchAll(/`((?:SEC-|APP-|S-|R-|AEO-|GEO-)?[CHML]\d)`/g)) assert.ok(known.has(id), `${file} mentions unknown check ${id}`);
  }
});

test('live checks read raw HTML', async () => {
  const good = (extra = '') => `<html><head><title>A good long page title</title><meta name="description" content="${'word '.repeat(15)}"><link rel="canonical" href="/x"><meta property="og:title" content="a"><meta property="og:description" content="a"><meta property="og:image:url" content="a"><meta property="og:url" content="a"><meta name="twitter:card" content="a"></head><body><a href="#main">Skip</a><script>Shopify.theme={}</script>${extra}</body></html>`;
  const routes = {
    '/': good('<script type="application/ld+json">{"@type":"Organization"}</script>'),
    '/products.json': JSON.stringify({ products: [{ handle: 'mug', body_html: '', variants: [{ price: '1299.00' }] }] }),
    '/collections.json': JSON.stringify({ collections: [{ handle: 'all', products_count: 3 }] }),
    '/products/mug': good('<b>$1,299.00</b><img src="a.jpg"><script type="application/ld+json">{"@type":"Product",}</script>'),
    '/collections/all': good('<h1>a</h1><h1>b</h1>'),
    '/robots.txt': 'User-agent: PerplexityBot\nDisallow: /products',
  };
  const server = createServer((req, res) => {
    const body = routes[req.url.split('?')[0]];
    res.writeHead(body ? 200 : 404).end(body ?? '');
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  try {
    const live = await runLiveChecks(`http://127.0.0.1:${server.address().port}`);
    const ids = (review) => live.findings.filter((f) => f.review === review).map((f) => `${f.id} ${f.file}`).sort();
    assert.deepEqual(ids(false), ['C6 /products/mug', 'R-C1 /robots.txt', 'S-C5 /products/mug', 'S-C6 /products/mug', 'S-H1 /collections/all', 'S-H5 /products/mug']);
    assert.deepEqual(ids(true), ['R-C2 /policies/refund-policy', 'R-C2 /policies/shipping-policy']);
    const down = await runLiveChecks('http://127.0.0.1:1');
    assert.equal(down.findings.length, 0);
    assert.match(down.notes[0], /Could not load/);
  } finally {
    server.close();
  }
});

test('counts only other companies as third parties, after following the store\'s redirect', async () => {
  const scripts = (hosts) => hosts.map((h) => `<script async src="//${h}/x.js"></script>`).join('');
  const others = ['a.com', 'b.com', 'c.com', 'd.com', 'e.com'].map((h) => `cdn.${h}`);
  let own;
  const store = createServer((req, res) => {
    const pages = {
      '/': scripts([...others, own, 'cdn.shopify.com']),
      '/collections.json': JSON.stringify({ collections: [{ handle: 'all', products_count: 1 }] }),
      '/collections/all': scripts([...others, 'cdn.f.com']),
    };
    const body = pages[req.url.split('?')[0]];
    res.writeHead(body ? 200 : 404).end(body ?? '');
  });
  const redirect = createServer((req, res) => res.writeHead(301, { location: `http://${own}${req.url}` }).end());
  for (const s of [store, redirect]) await new Promise((ready) => s.listen(0, '127.0.0.1', ready));
  own = `127.0.0.1:${store.address().port}`;
  try {
    const live = await runLiveChecks(`http://127.0.0.1:${redirect.address().port}`);
    assert.equal(live.base, `http://${own}`);
    assert.deepEqual(live.findings.filter((f) => f.id === 'APP-C4').map((f) => f.file), ['/collections/all']);
    assert.ok(isOwnHost('www.shop.com', 'https://shop.com') && isOwnHost('shop.com', 'https://www.shop.com') && isOwnHost('assets.shop.com', 'https://www.shop.com'));
    assert.ok(!isOwnHost('notshop.com', 'https://shop.com') && !isOwnHost('shop.com.evil.net', 'https://shop.com'));
  } finally {
    store.close();
    redirect.close();
  }
});

test("reads Shopify's linter output from CLI 4 and CLI 5", () => {
  const same = { check: 'UnusedAssign', severity: 'warning', message: 'x' };
  const want = [{ file: 'sections/a.liquid', line: 3, ...same }];
  const v4 = JSON.stringify([{ path: '/shop/sections/a.liquid', offenses: [{ ...same, start_row: 2 }] }]);
  const v5 = JSON.stringify({ valid: true, issues: [{ ...same, filePath: '/shop/sections/a.liquid', startRow: 3 }], errorCount: 0 });
  assert.deepEqual(parseThemeCheck(v4, '/shop'), want);
  assert.deepEqual(parseThemeCheck(`${v5}\n`, '/shop'), want);
  assert.throws(() => parseThemeCheck('{"error":"no theme"}', '/shop'));
  assert.throws(() => parseThemeCheck('', '/shop'));
});
