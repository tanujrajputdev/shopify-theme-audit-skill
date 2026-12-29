// Checks that read theme files. Each finding points at a real line. `review: true` marks a
// lead the scanner cannot prove; those are listed for a person to judge and never scored.
import { hasAttr } from './liquid.mjs';
import { parseThemeJson } from './theme.mjs';
import { APPS, FIRST_PARTY, hostOf } from './apps.mjs';
import { AI_SEARCH_BOTS, AI_TRAINING_BOTS, blockingRule, parseRobots } from './robots.mjs';

const GLOBAL_CSS_LIMIT = 50_000; // compressed bytes; this audit's own threshold, not Shopify's
const DEPRECATED_FILTERS = {
  img_url: 'image_url',
  img_tag: 'image_tag',
  product_img_url: 'image_url',
  collection_img_url: 'image_url',
  article_img_url: 'image_url',
  hex_to_rgba: 'color_to_rgb or color_modify',
  currency_selector: 'the localization form',
};
const DEPRECATED = new RegExp(`\\|\\s*(${Object.keys(DEPRECATED_FILTERS).join('|')})\\b`, 'g');
const SECRETS = [
  ['Shopify access token', /shp(?:at|ca|pa|ss)_[a-fA-F0-9]{32}/],
  ['Stripe live secret key', /[sr]k_live_[A-Za-z0-9]{20,}/],
  ['Klaviyo private key', /\bpk_[a-f0-9]{34}\b/],
  ['SendGrid key', /SG\.[\w-]{22}\.[\w-]{43}/],
  ['Slack token', /xox[bpar]-[A-Za-z0-9-]{20,}/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
];

const inKind = (ctx, kind) => ctx.some((b) => b.kind === kind);
const loopsOver = (ctx, re) => ctx.filter((b) => b.kind === 'for' && re.test(b.expr));
// Rendered only after the visitor opens or types something, so not part of the page load.
const ON_DEMAND = /predictive[-_]search|quick[-_](add|view|order)|cart[-_](drawer|notification)/;
const LCP_MIN_WIDTH = 300; // an image requested narrower than this is a thumbnail, not the hero
const conditional = (ctx) => ctx.some((b) => ['if', 'unless', 'case'].includes(b.kind));
const customerFacing = (f) => /^(layout|sections|snippets|blocks|templates)\//.test(f.path) && !/robots|gift_card/.test(f.path);

export function runSourceChecks(theme) {
  const findings = [];
  const add = (id, file, at, note, { review = false, evidence } = {}) => {
    const src = typeof file === 'string' ? null : file;
    const line = src ? (at === null ? null : src.lineAt(at)) : at;
    let seen = evidence ?? (src && line ? src.lineText(line) : '');
    // A tag split over several lines is no evidence from its first line alone.
    if (evidence === undefined && src && line && seen.length < 12) seen = src.text.slice(at, at + 200).replace(/\s+/g, ' ');
    findings.push({
      id,
      file: src ? src.path : file,
      line,
      evidence: seen.slice(0, 160),
      note,
      review,
    });
  };
  const files = [...theme.files.values()].filter(customerFacing);
  const { layout } = theme;
  const headSnippets = new Set(theme.head.snippets.map((s) => s.path));
  const inHead = (f, at) => headSnippets.has(f.path) || (f === layout && at < theme.head.end);
  const headSources = layout ? [layout, ...theme.head.snippets] : [];

  // --- scripts: C1, H1, APP-C1 -------------------------------------------------------------
  for (const f of files) {
    const scripts = f
      .tags('script')
      .filter((t) => t.attrs.src && !('async' in t.attrs) && !('defer' in t.attrs))
      .filter((t) => !t.attrs.type || /javascript/i.test(t.attrs.type))
      .map((t) => ({ offset: t.offset, src: t.attrs.src }));
    for (const s of f.statements) {
      if (s.name === 'output' && /\|\s*script_tag\b/.test(s.expr)) {
        scripts.push({ offset: s.offset, src: s.expr.match(/['"]([^'"]+)['"]/)?.[1] ?? '' });
      }
    }
    const contentAt = f === layout ? f.code.indexOf('content_for_layout') : -1;
    for (const { offset, src } of scripts) {
      if (f.contextAt(offset).some((b) => /design_mode/.test(b.expr))) continue;
      const host = hostOf(src);
      const thirdParty = host && !FIRST_PARTY.test(host);
      if (inHead(f, offset)) {
        add(thirdParty ? 'APP-C1' : 'C1', f, offset, `Nothing below this renders until ${thirdParty ? host : 'the script'} has downloaded and run.`);
      } else if (contentAt === -1 || offset < contentAt) {
        add('H1', f, offset, 'The browser stops reading the page here until the script has run.');
      }
    }
  }

  // --- images: C3, C6, S-H5 ----------------------------------------------------------------
  for (const f of files) {
    const noscript = [...f.markup.matchAll(/<noscript[\s\S]*?<\/noscript>/gi)].map((m) => [m.index, m.index + m[0].length]);
    for (const { offset, attrs } of f.tags('img')) {
      if (noscript.some(([a, b]) => offset > a && offset < b)) continue;
      const ctx = f.contextAt(offset);
      if (!('loading' in attrs) && !('data-src' in attrs) && inKind(ctx, 'for') && !ON_DEMAND.test(f.path) && !loopsOver(ctx, /\bin\s+cart\./).length) {
        add('C3', f, offset, 'Every image in this loop downloads on page load, seen or not.');
      }
      const reserved = /aspect-ratio/.test(attrs.style ?? '') || /^data:/.test(attrs.src ?? '');
      if (!(hasAttr(attrs, 'width') && hasAttr(attrs, 'height')) && !reserved) {
        add('C6', f, offset, 'The browser cannot reserve space, so content jumps when the image arrives.');
      }
      if (!hasAttr(attrs, 'alt')) add('S-H5', f, offset, 'Screen readers fall back to the file name.');
    }
  }

  // --- first image on the page: H3, H8 -----------------------------------------------------
  for (const template of ['index', 'product', 'collection']) {
    const path = theme.firstSection(template);
    if (!path) continue;
    const f = theme.files.get(path);
    const images = [
      ...f.tags('img').map((t) => ({ offset: t.offset, text: t.raw, loading: t.attrs.loading })),
      ...f.statements
        .filter((s) => s.name === 'output' && /\|\s*image_tag\b/.test(s.expr))
        .map((s) => ({ offset: s.offset, text: s.expr, loading: s.expr.match(/\bloading:\s*['"](\w+)['"]/)?.[1] })),
    ]
      .filter((i) => !(Number(i.text.match(/image_url:[^|}]*\bwidth:\s*(\d+)/)?.[1]) < LCP_MIN_WIDTH))
      .sort((a, b) => a.offset - b.offset);
    if (!images.length) continue;
    const [first] = images;
    if (first.loading === 'lazy' && !findings.some((x) => x.id === 'H8' && x.file === path)) {
      add('H8', f, first.offset, `This is the first section on the ${template} template, so the image is on screen at load.`);
    }
    const everything = theme.closure([path], { depth: 2 }).map((s) => s.code).join('\n') + headSources.map((s) => s.code).join('\n');
    const hinted = /fetchpriority/.test(everything) || /image_tag[^}]*preload:\s*true/.test(everything) || /<link[^>]+rel=["']preload["'][^>]+as=["']image/.test(everything);
    if (template !== 'collection' && !hinted && !findings.some((x) => x.id === 'H3' && x.file === path)) {
      add('H3', f, first.offset, `First image on the ${template} template. Nothing tells the browser to fetch it first.`);
    }
  }

  // --- loops: C4, M1 -----------------------------------------------------------------------
  for (const f of files) {
    const reads = new Map();
    for (const s of f.statements) {
      if (s.name === 'for') {
        const meta = s.expr.match(/\bin\s+(?:shop\.)?metaobjects[.[][^\s]+\.values/);
        const paginated = f.contextAt(s.offset - 1).some((b) => b.kind === 'paginate');
        if (meta && !/\blimit:/.test(s.expr) && !paginated) {
          add('C4', f, s.offset, 'Loops over every metaobject entry with no limit. Each entry is a backend read.');
        }
      }
      for (const m of s.expr.matchAll(/\b([a-z_][\w.]*)\.metafields\.([\w-]+)\.([\w-]+)/gi)) {
        const key = m[0];
        if (!reads.has(key)) reads.set(key, []);
        reads.get(key).push(s.offset);
        const ctx = f.contextAt(s.offset);
        const owner = m[1].split('.')[0];
        const productLoops = loopsOver(ctx, /\bin\s+[\w.]*products\b/);
        const variantLoop = loopsOver(ctx, new RegExp(`^${owner}\\s+in\\s+[\\w.]*variants\\b`)).length > 0;
        const loopVars = ctx.filter((b) => b.kind === 'for').map((b) => b.expr.split(/\s/)[0]);
        if (variantLoop) add('C4', f, s.offset, `Reads ${key} once for every variant.`);
        else if (productLoops.length && ['collection', 'shop', 'settings', 'section'].includes(owner) && !loopVars.includes(owner)) {
          add('C4', f, s.offset, `${key} is the same on every pass. Read it once before the loop.`);
        }
      }
    }
    for (const [key, at] of reads) {
      if (at.length >= 3) add('M1', f, at[0], `${key} is read ${at.length} times in this file. Assign it once.`);
    }
  }

  // --- deprecated Liquid: M8. Lazy-load libraries: M9 --------------------------------------
  for (const f of theme.files.values()) {
    for (const s of f.statements) {
      if (s.name === 'include') add('M8', f, s.offset, 'Replace include with render, and pass in the variables the snippet needs.');
      for (const [, filter] of s.expr.matchAll(DEPRECATED)) add('M8', f, s.offset, `${filter} is deprecated. Use ${DEPRECATED_FILTERS[filter]}.`);
    }
    if (!customerFacing(f)) continue;
    const lazy = f.tags('img').find((t) => 'data-src' in t.attrs || 'data-srcset' in t.attrs);
    if (lazy) add('M9', f, lazy.offset, 'The real address sits in data-src, so the browser cannot find the image until JavaScript runs.');
  }

  // --- security: SEC-C1, SEC-C2 ------------------------------------------------------------
  for (const f of theme.files.values()) {
    for (const s of f.statements) {
      if (s.name !== 'output' || !/^search\.terms\b/.test(s.expr)) continue;
      if (/\|\s*(escape|escape_once|json|url_encode|url_escape|url_param_escape|handle|handleize|size|strip_html)\b/.test(s.expr)) continue;
      add('SEC-C1', f, s.offset, 'Liquid does not escape output, so a crafted search link can inject markup into this page.');
    }
  }
  const everyText = [...[...theme.files].map(([p, s]) => [p, s.text]), ...theme.raw];
  for (const [path, text] of everyText) {
    for (const [label, re] of SECRETS) {
      const m = re.exec(text);
      if (!m) continue;
      const line = text.slice(0, m.index).split('\n').length;
      add('SEC-C2', path, line, `${label}. Anyone who can read the theme can use it. Revoke it, then remove it.`, { evidence: `${m[0].slice(0, 7)}… (value hidden)` });
    }
  }

  // --- <head> and page furniture -----------------------------------------------------------
  if (layout) {
    const headCode = [layout.code.slice(0, theme.head.end), ...theme.head.snippets.map((s) => s.code)].join('\n');
    const find = (name, test) =>
      headSources.flatMap((f) => f.tags(name).filter((t) => (f !== layout || t.offset < theme.head.end) && test(t.attrs)).map((t) => ({ f, ...t })));
    const headLine = Math.max(0, layout.markup.search(/<head[\s>]/i));

    const titles = find('title', () => true);
    if (!titles.length) add('S-C1', layout, headLine, 'No <title> in the layout head.');
    const plain = titles.filter((t) => !conditional(t.f.contextAt(t.offset)));
    if (plain.length > 1) add('S-C1', plain[1].f, plain[1].offset, 'A second <title> is always printed.');
    for (const t of titles) {
      const body = t.f.markup.slice(t.end, t.f.markup.indexOf('</title', t.end));
      if (titles.length === 1 && !/page_title|title/.test(body)) add('S-C1', t.f, t.offset, 'The title never changes from page to page.');
    }
    if (!find('meta', (a) => a.name === 'description').length) add('S-C2', layout, headLine, 'No <meta name="description"> in the layout head.');

    const canonicals = find('link', (a) => a.rel === 'canonical');
    if (!canonicals.length) add('S-C3', layout, headLine, 'No canonical link in the layout head.');
    for (const c of canonicals) {
      const href = c.attrs.href ?? '';
      const around = c.f.contextAt(c.offset).map((b) => b.expr).join(' ');
      if (!href.includes('{{')) add('S-C3', c.f, c.offset, 'Every page claims the same canonical address.');
      else if (/current_page|paginate/.test(around) && !/canonical_url/.test(href) && !/page=/.test(href)) {
        add('H6', c.f, c.offset, 'Pages 2 and up name page 1 as canonical. Google says to give each page its own.');
      }
    }
    const og = ['og:title', 'og:description', 'og:image', 'og:url'].filter((p) => !headCode.includes(p));
    if (og.length) add('S-H3', layout, headLine, `Missing: ${og.join(', ')}.`);
    if (!headCode.includes('twitter:card')) add('S-L1', layout, headLine, 'Links shared on X get the small card instead of the large image.');
    for (const l of find('link', (a) => 'hreflang' in a)) add('S-M7', l.f, l.offset, 'content_for_header already prints hreflang tags for every market and language.');

    // skip link: must exist, come before the main content, and point at an id that exists
    const bodySources = theme.closure(['layout/theme.liquid'], { depth: 2 });
    const skip = bodySources.flatMap((f) => f.tags('a').map((t) => ({ f, ...t }))).find((t) => /skip/i.test(`${t.attrs.class ?? ''} ${t.attrs.id ?? ''}`) || /^#(main|content|maincontent)/i.test(t.attrs.href ?? ''));
    const bodyAt = Math.max(0, layout.markup.search(/<body[\s>]/i));
    if (!skip) add('C5', layout, bodyAt, 'Keyboard users must tab through the whole menu on every page.');
    else {
      const target = skip.attrs.href?.match(/^#([\w-]+)$/)?.[1];
      const exists = target && [...theme.files.values()].some((f) => new RegExp(`id=["']${target}["']`).test(f.code));
      if (target && !exists) add('C5', skip.f, skip.offset, `The skip link points at #${target}, but nothing has that id.`);
    }

    // CSS that every page downloads
    const css = new Map();
    for (const f of headSources) {
      for (const m of f.code.matchAll(/['"]([\w.-]+\.css)['"]\s*\|\s*asset_url/g)) {
        if (f === layout && m.index > theme.head.end) continue;
        if (!conditional(f.contextAt(m.index))) css.set(m[1], { f, at: m.index, size: theme.gzipSize(`assets/${m[1]}`) });
      }
    }
    const total = [...css.values()].reduce((n, c) => n + c.size, 0);
    if (total > GLOBAL_CSS_LIMIT) {
      const [name, big] = [...css].sort((a, b) => b[1].size - a[1].size)[0];
      add('H4', big.f, big.at, `${Math.round(total / 1000)}KB of compressed CSS on every page; ${name} is ${Math.round(big.size / 1000)}KB. The 50KB line is this audit's own.`);
    }
  }

  // --- structured data ---------------------------------------------------------------------
  const allCode = files.map((f) => f.code).join('\n');
  // JSON-LD or microdata; search engines read both.
  const mentions = (type) => new RegExp(`["']@type["']\\s*:\\s*["']${type}["']|itemtype=["']https?://schema\\.org/${type}["']`).test(allCode);
  const has = (re) => files.find((f) => re.test(f.path));
  const anchor = (re) => has(re) ?? layout;
  const productFile = anchor(/^(sections\/(main-product|product-information|product-template|product)|templates\/product)\.liquid$/);
  if (!mentions('Product(Group)?') && !/\bproduct\s*\|\s*structured_data/.test(allCode)) {
    add('S-C5', productFile, 0, 'No Product data anywhere in the theme. {{ product | structured_data }} adds it in one line.', { evidence: '(not present in any file)' });
  }
  const articleFile = has(/^(sections\/(main-article|article-template|article)|templates\/article)\.liquid$/);
  if (articleFile && !mentions('(Blog|News)?(Article|Posting)') && !/\barticle\s*\|\s*structured_data/.test(allCode)) {
    add('AEO-H4', articleFile, 0, 'No Article data anywhere in the theme. {{ article | structured_data }} adds it in one line.', { evidence: '(not present in any file)' });
  }
  if (layout && !mentions('(Organization|OnlineStore|Store|LocalBusiness)')) {
    add('GEO-H1', layout, 0, 'Nothing links the brand name to its logo and social profiles.', { evidence: '(not present in any file)' });
  }
  if (!mentions('BreadcrumbList')) {
    for (const f of files) {
      const nav = [...f.tags('nav'), ...f.tags('ol'), ...f.tags('ul'), ...f.tags('div')].find((t) => /breadcrumb/i.test(`${t.attrs.class ?? ''} ${t.attrs['aria-label'] ?? ''}`));
      if (nav) { add('M5', f, nav.offset, 'Breadcrumbs are visible but not marked up.'); break; }
    }
  }
  for (const f of theme.closure(theme.jsonSections('sections/header-group.json').concat('sections/header.liquid'), { depth: 2 })) {
    for (const h of f.tags('h1')) {
      const guarded = f.contextAt(h.offset).some((b) => /page_type|template/.test(b.expr));
      if (!guarded) add('S-H1', f, h.offset, 'The header prints an <h1> on every page, next to the page\'s own.', { review: conditional(f.contextAt(h.offset)) });
    }
  }

  // --- robots.txt: R-C1, S-C4 --------------------------------------------------------------
  const robots = theme.files.get('templates/robots.txt.liquid');
  if (robots) {
    const text = robots.code.replace(/{%[\s\S]*?%}|{{[\s\S]*?}}/g, (s) => s.replace(/[^\n]/g, ' '));
    const groups = parseRobots(text);
    const everyone = blockingRule(groups, '*', '/');
    if (everyone) add('S-C4', 'templates/robots.txt.liquid', everyone.line, 'Tells every crawler to stay out of the whole store.', { evidence: robots.lineText(everyone.line) });
    else {
      const sitemap = blockingRule(groups, '*', '/sitemap.xml');
      if (sitemap) add('S-C4', 'templates/robots.txt.liquid', sitemap.line, 'Blocks the sitemap.', { evidence: robots.lineText(sitemap.line) });
      const trainingOpen = AI_TRAINING_BOTS.some((b) => !blockingRule(groups, b, '/products/x'));
      for (const [bot, where] of Object.entries(AI_SEARCH_BOTS)) {
        const rule = blockingRule(groups, bot, '/products/x');
        if (rule) add('R-C1', 'templates/robots.txt.liquid', rule.line, `Blocks ${bot}, which keeps the store out of ${where}.${trainingOpen ? ' Training crawlers are still allowed, which is probably the reverse of what was intended.' : ''}`, { evidence: robots.lineText(rule.line) });
      }
    }
  }

  // --- small leftovers: L1, L2 -------------------------------------------------------------
  for (const [path, text] of theme.raw) {
    if (!/^assets\/.+\.js$/.test(path) || /\.min\.js$|vendor|jquery|swiper|polyfill/i.test(path)) continue;
    const code = text.replace(/\/\*[\s\S]*?\*\//g, (s) => s.replace(/[^\n]/g, ' ')).replace(/(^|\s)\/\/[^\n]*/g, (s) => s.replace(/[^\n]/g, ' '));
    const at = code.search(/\bconsole\.log\(/);
    if (at !== -1) {
      const line = code.slice(0, at).split('\n').length;
      add('L1', path, line, 'Debug output in production.', { evidence: text.split('\n')[line - 1].trim() });
    }
  }
  for (const f of files) {
    for (const m of f.sent.matchAll(/<!--(?!\[if)([\s\S]*?)-->/g)) {
      const isCode = /<\/?(div|section|script|img|a|p|span|ul|li|form|button)[\s>]/i.test(m[1]);
      if (isCode && m[1].split('\n').length >= 4) {
        add('L2', f, m.index, 'HTML comments are sent to the browser. Delete the block, or use a Liquid comment.');
      }
    }
  }

  const apps = findApps(theme, files, headSources, add);
  return { findings, apps };
}

function findApps(theme, files, headSources, add) {
  const apps = new Map();
  const note = (app, detail) => {
    if (!apps.has(app.name)) apps.set(app.name, { name: app.name, type: app.type, active: false, where: [] });
    const entry = apps.get(app.name);
    entry.active ||= detail.active;
    if (entry.where.length < 5) entry.where.push(detail.where);
  };

  // App embeds and app blocks that the theme editor has saved, with their on/off state.
  const blocksIn = (node, path) => {
    if (!node || typeof node !== 'object') return;
    if (typeof node.type === 'string' && node.type.startsWith('shopify://apps/')) {
      const handle = node.type.split('/')[3];
      const app = APPS.find((a) => a.embed.test(handle)) ?? { name: handle, type: 'other' };
      note(app, { active: !node.disabled, where: `${path} (${node.disabled ? 'turned off' : 'on'})` });
    }
    for (const child of Object.values(node)) blocksIn(child, path);
  };
  const { current } = theme.settings;
  blocksIn(typeof current === 'string' ? theme.settings.presets?.[current] : current, 'config/settings_data.json');
  for (const [path, text] of theme.raw) {
    if (/^(templates|sections)\/.+\.json$/.test(path) && text.includes('shopify://apps/')) blocksIn(parseThemeJson(text), path);
  }

  for (const f of files) {
    for (const app of APPS) {
      const at = f.code.search(app.code);
      if (at === -1) continue;
      note(app, { active: true, where: `${f.path}:${f.lineAt(at)}` });
      if (app.type === 'overlay') add('APP-C6', f, at, `${app.name} overlay. It does not fix the markup underneath, and the FTC fined accessiBe $1M for claiming otherwise.`);
      if (app.type === 'builder' && headSources.includes(f)) add('APP-C5', f, at, `${app.name} loads on every page, including ones it did not build.`);
    }
  }
  const active = [...apps.values()].filter((a) => a.active);
  for (const a of active.filter((x) => x.type === 'overlay' && !x.where.some((w) => /\.liquid:/.test(w)))) {
    add('APP-C6', 'config/settings_data.json', null, `${a.name} overlay is switched on as an app embed.`);
  }
  const reviews = active.filter((a) => a.type === 'reviews');
  if (reviews.length > 1) {
    const [file, line] = reviews[1].where[0].split(' ')[0].split(':');
    add('APP-H2', file, line ? Number(line) : null, `${reviews.map((r) => r.name).join(' and ')} are both active.`);
  }
  const code = files.map((f) => [f, f.code]);
  const gtm = code.some(([, c]) => /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]{5,}/.test(c));
  const gtag = code.find(([, c]) => /googletagmanager\.com\/gtag\/js/.test(c));
  if (gtm && gtag) add('APP-M2', gtag[0], gtag[1].search(/googletagmanager\.com\/gtag\/js/), 'If the GTM container also sends to this property, every event is counted twice.');
  return [...apps.values()];
}
