// Checks that read a published storefront the way a crawler does: raw HTML, no JavaScript.
import { hasAttr, Source } from './liquid.mjs';
import { APPS, FIRST_PARTY, hostOf } from './apps.mjs';
import { AI_SEARCH_BOTS, blockingRule, parseRobots } from './robots.mjs';

const UA = 'Mozilla/5.0 (compatible; shopify-theme-audit)';
const MAX_ORIGINS = 5;

async function get(url) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
    return { ok: res.ok, status: res.status, url: res.url, text: await res.text() };
  } catch (error) {
    return { ok: false, status: 0, url, text: '', error: error.cause?.code ?? error.name };
  }
}
const json = (r) => { try { return JSON.parse(r.text); } catch { return null; } };
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&ndash;|&#8211;/g, '–').replace(/\s+/g, ' ').trim();
const textOf = (html) => decode(html.replace(/<(script|style|noscript|svg|header|footer|nav)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '));

function typesIn(node, found = []) {
  if (Array.isArray(node)) node.forEach((n) => typesIn(n, found));
  else if (node && typeof node === 'object') {
    if (node['@type']) found.push(node);
    Object.values(node).forEach((n) => typesIn(n, found));
  }
  return found;
}
const isType = (n, re) => [].concat(n['@type']).some((t) => re.test(t));

/** Is this script host the store itself? www and other subdomains count as the store. */
export function isOwnHost(host, base) {
  const site = new URL(base).hostname.replace(/^www\./, '');
  return host === site || host.endsWith(`.${site}`);
}

export async function runLiveChecks(input, { psiKey } = {}) {
  let base = new URL(/^https?:\/\//.test(input) ? input : `https://${input}`).origin;
  const findings = [];
  const notes = [];
  const apps = new Map();
  const add = (id, page, line, note, { evidence = '', review = false } = {}) =>
    findings.push({ id, file: page, line, evidence: evidence.replace(/\s+/g, ' ').slice(0, 160), note, review });

  // Stores redirect (shop.com to www.shop.com, or to a market domain). Audit where shoppers land.
  const home = await get(`${base}/`);
  if (home.ok) base = new URL(home.url).origin;
  if (!home.ok) return { base, findings, notes: [`Could not load ${base}/ (${home.error ?? `HTTP ${home.status}`}). No live checks ran.`], apps: [], pages: [] };
  if (/\/password\/?$/.test(new URL(home.url).pathname)) {
    return { base, findings, notes: ['The store is behind its password page. No live checks ran.'], apps: [], pages: [] };
  }
  const [robots, products, collections, agents, shipping, refund] = await Promise.all([
    get(`${base}/robots.txt`),
    get(`${base}/products.json?limit=1`),
    get(`${base}/collections.json?limit=5`),
    get(`${base}/agents.md`),
    get(`${base}/policies/shipping-policy`),
    get(`${base}/policies/refund-policy`),
  ]);
  if (!/cdn\.shopify\.com|Shopify\.(shop|theme)/.test(home.text)) notes.push('This does not look like a Shopify storefront, so treat the results with care.');
  else if (!/Shopify\.theme\b/.test(home.text)) notes.push('No Shopify theme runs this storefront (it looks headless), so fixes belong in its own codebase, not in Liquid.');

  const product = json(products)?.products?.[0];
  const collection = json(collections)?.collections?.find((c) => c.products_count > 0);
  const link = (kind) => home.text.match(new RegExp(`href=["'](?:${base})?(/(?:collections/[^/"']+/)?${kind}/[^"'?#/]+)`))?.[1];
  const targets = [
    ['home', '/'],
    ['product', product ? `/products/${product.handle}` : link('products')],
    ['collection', collection ? `/collections/${collection.handle}` : link('collections')],
  ];
  const pages = [];
  await Promise.all(targets.map(async ([kind, path]) => {
    if (!path) return void notes.push(`No ${kind} page found, so ${kind} checks were skipped.`);
    const res = kind === 'home' ? home : await get(base + path);
    if (!res.ok) return void notes.push(`${path} returned ${res.error ?? `HTTP ${res.status}`}, so ${kind} checks were skipped.`);
    pages.push({ kind, path, src: new Source(path, res.text) });
  }));
  pages.sort((a, b) => targets.findIndex((t) => t[0] === a.kind) - targets.findIndex((t) => t[0] === b.kind));

  for (const page of pages) checkPage(page);

  function checkPage({ kind, path, src }) {
    const at = (offset) => src.lineAt(offset);
    const headEnd = src.markup.search(/<\/head/i);

    const titles = src.tags('title').filter((t) => headEnd === -1 || t.offset < headEnd);
    if (titles.length !== 1) add('S-C1', path, null, titles.length ? `${titles.length} <title> tags.` : 'No <title>.');
    else {
      const title = decode(src.markup.slice(titles[0].end, src.markup.indexOf('</title', titles[0].end)));
      if (title.length < 15 || title.length > 65) add('S-M1', path, at(titles[0].offset), `${title.length} characters.`, { evidence: title, review: true });
    }
    const metas = src.tags('meta');
    const meta = (key) => metas.find((t) => (t.attrs.name ?? t.attrs.property) === key)?.attrs.content?.trim();
    const description = meta('description');
    if (!description) add('S-C2', path, null, 'No meta description in the HTML.');
    else if (description.length < 50 || description.length > 170) add('S-M2', path, null, `${description.length} characters.`, { evidence: description, review: true });
    const canonical = src.tags('link').find((t) => t.attrs.rel === 'canonical')?.attrs.href;
    if (!canonical) add('S-C3', path, null, 'No canonical link in the HTML.');
    else if (kind !== 'home' && new URL(canonical, base).pathname === '/') add('S-C3', path, null, 'The canonical points at the homepage.', { evidence: canonical });
    const og = ['og:title', 'og:description', 'og:image', 'og:url'].filter((k) => !meta(k) && !meta(`${k}:url`) && !meta(`${k}:secure_url`));
    if (og.length) add('S-H3', path, null, `Missing: ${og.join(', ')}.`);
    if (!meta('twitter:card')) add('S-L1', path, null, 'No twitter:card tag.');

    const h1 = src.tags('h1').filter((t) => !['v-if', 'v-else', 'x-if', 'hidden'].some((a) => a in t.attrs));
    if (h1.length > 1) add('S-H1', path, at(h1[1].offset), `${h1.length} <h1> tags in the HTML.`, { evidence: h1[1].raw });
    const skips = (t) => /^#\w/.test(t.attrs.href ?? '') && /skip|main|content/i.test(t.raw + src.markup.slice(t.end, t.end + 80));
    if (!src.tags('a').some(skips)) add('C5', path, null, 'No link on the page jumps to the main content.');

    const images = src.tags('img');
    const noAlt = images.filter((t) => !hasAttr(t.attrs, 'alt'));
    if (noAlt.length) add('S-H5', path, at(noAlt[0].offset), `${noAlt.length} of ${images.length} images have no alt attribute.`, { evidence: noAlt[0].raw });
    const noSize = images.filter((t) => !(hasAttr(t.attrs, 'width') && hasAttr(t.attrs, 'height')) && !/aspect-ratio/.test(t.attrs.style ?? '') && !/^data:/.test(t.attrs.src ?? ''));
    if (noSize.length) add('C6', path, at(noSize[0].offset), `${noSize.length} of ${images.length} images have no width and height.`, { evidence: noSize[0].raw });

    const origins = new Set();
    for (const t of src.tags('script').filter((s) => s.attrs.src)) {
      const host = hostOf(t.attrs.src);
      const extension = t.attrs.src.match(/cdn\.shopify\.com\/extensions\/[^/]+\/([a-z0-9-]+?)-\d+\//)?.[1];
      if (extension) noteApp(APPS.find((a) => a.embed.test(extension)) ?? { name: extension, type: 'other' }, path);
      const own = !host || isOwnHost(host, base) || FIRST_PARTY.test(host);
      if (!own) origins.add(host);
      const blocking = !('async' in t.attrs) && !('defer' in t.attrs) && (!t.attrs.type || /javascript/i.test(t.attrs.type));
      if (blocking && t.offset < headEnd) {
        const id = own ? 'C1' : 'APP-C1';
        if (!findings.some((f) => f.id === id && f.evidence.includes(t.attrs.src.slice(0, 60)))) {
          add(id, path, at(t.offset), `Nothing below this renders until ${host ?? 'the script'} has downloaded and run.`, { evidence: t.attrs.src });
        }
      }
    }
    if (origins.size > MAX_ORIGINS) add('APP-C4', path, null, `${origins.size} origins in the HTML alone: ${[...origins].join(', ')}. Scripts can load more later.`);
    for (const app of APPS) if (app.code.test(src.code)) noteApp(app, path);
    if (/googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]{5,}/.test(src.code) && /googletagmanager\.com\/gtag\/js/.test(src.code)) {
      add('APP-M2', path, null, 'Both a GTM container and gtag.js are in the HTML. Check whether events are counted twice.');
    }

    const nodes = [];
    for (const t of src.tags('script').filter((s) => /ld\+json/i.test(s.attrs.type ?? ''))) {
      const body = src.code.slice(t.end, src.code.indexOf('</script', t.end));
      if (!body.trim()) continue;
      try { nodes.push(...typesIn(JSON.parse(body))); } catch (error) {
        add('S-C6', path, at(t.offset), `Search engines ignore this whole block: ${error.message.slice(0, 90)}`, { evidence: body.trim() });
      }
    }
    if (kind === 'home' && !nodes.some((n) => isType(n, /Organization|Store$|LocalBusiness|Brand$/))) add('GEO-H1', path, null, 'No Organization data on the homepage.');
    if (kind === 'product') {
      const item = nodes.find((n) => isType(n, /^Product(Group)?$/) && (n.offers || n.hasVariant));
      if (!item) add('S-C5', path, null, 'No Product data with an offer in the HTML.');
      else {
        const missing = ['name', 'image'].filter((k) => !item[k] && ![].concat(item.hasVariant ?? []).some((v) => v[k]));
        if (missing.length) add('S-C5', path, null, `Product data has no ${missing.join(' or ')}.`);
      }
      const price = Number(product?.variants?.[0]?.price);
      const page = textOf(src.sent);
      const whole = Math.floor(price).toString();
      const seen = [whole, Math.floor(price).toLocaleString('en-US'), Math.floor(price).toLocaleString('de-DE'), Math.floor(price).toLocaleString('en-IN')];
      if (price > 0 && !seen.some((p) => page.includes(p))) add('R-H2', path, null, 'The price is not in the page text before JavaScript runs.', { review: true });
      const words = decode((product?.body_html ?? '').replace(/<[^>]+>/g, ' ')).split(' ');
      if (words.length > 20) {
        const sample = words.slice(4, 10).join(' ');
        if (!page.includes(sample)) add('R-H2', path, null, 'The product description is not in the page text before JavaScript runs.', { evidence: sample, review: true });
      }
    }
  }

  function noteApp(app, where) {
    if (!apps.has(app.name)) apps.set(app.name, { name: app.name, type: app.type, active: true, where: [] });
    const entry = apps.get(app.name);
    if (!entry.where.includes(where)) entry.where.push(where);
  }
  const live = [...apps.values()];
  for (const a of live.filter((x) => x.type === 'overlay')) add('APP-C6', a.where[0], null, `${a.name} overlay is running.`);
  const reviews = live.filter((a) => a.type === 'reviews');
  if (reviews.length > 1) add('APP-H2', reviews[0].where[0], null, `${reviews.map((r) => r.name).join(' and ')} are both running.`);

  if (robots.ok) {
    const groups = parseRobots(robots.text);
    const lines = robots.text.split('\n');
    const everyone = blockingRule(groups, '*', '/');
    if (everyone) add('S-C4', '/robots.txt', everyone.line, 'Tells every crawler to stay out of the whole store.', { evidence: lines[everyone.line - 1] });
    else {
      for (const [bot, where] of Object.entries(AI_SEARCH_BOTS)) {
        const rule = blockingRule(groups, bot, pages.find((p) => p.kind === 'product')?.path ?? '/products/x');
        if (rule) add('R-C1', '/robots.txt', rule.line, `Blocks ${bot}, which keeps the store out of ${where}.`, { evidence: lines[rule.line - 1] });
      }
    }
  } else notes.push(`robots.txt could not be read (${robots.error ?? `HTTP ${robots.status}`}).`);

  for (const [name, res] of [['shipping', shipping], ['returns', refund]]) {
    if (res.status === 404) add('R-C2', `/policies/${name === 'returns' ? 'refund' : name}-policy`, null, `No ${name} policy page here. If it lives at another address, ignore this.`, { review: true });
    else if (res.ok && textOf(res.text.match(/<main[\s\S]*<\/main>/i)?.[0] ?? res.text).split(' ').length < 60) {
      add('R-C2', new URL(res.url).pathname, null, `The ${name} policy page has almost no text in it.`, { review: true });
    }
  }
  notes.push(agents.ok ? '/agents.md is being served.' : `/agents.md returned ${agents.error ?? `HTTP ${agents.status}`}.`);

  return { base, findings, notes, apps: live, pages: pages.map((p) => p.path), speed: await measureSpeed(pages, base, psiKey) };
}

/** Real numbers from PageSpeed Insights: Chrome field data plus one Lighthouse run per page. */
async function measureSpeed(pages, base, key) {
  if (!key) return null;
  return Promise.all(pages.map(async ({ kind, path }) => {
    const q = new URLSearchParams({ url: base + path, strategy: 'mobile', category: 'performance', key });
    try {
      const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}`, { signal: AbortSignal.timeout(90_000) });
      const data = await res.json();
      if (!res.ok) return { kind, path, error: data.error?.message?.slice(0, 120) ?? `HTTP ${res.status}` };
      const field = data.loadingExperience?.origin_fallback ? null : data.loadingExperience?.metrics;
      const lab = data.lighthouseResult;
      return {
        kind,
        path,
        lab: { score: Math.round(lab.categories.performance.score * 100), lcpMs: Math.round(lab.audits['largest-contentful-paint'].numericValue), cls: Number(lab.audits['cumulative-layout-shift'].numericValue.toFixed(3)), tbtMs: Math.round(lab.audits['total-blocking-time'].numericValue) },
        field: field?.LARGEST_CONTENTFUL_PAINT_MS
          ? { lcpMs: field.LARGEST_CONTENTFUL_PAINT_MS.percentile, inpMs: field.INTERACTION_TO_NEXT_PAINT?.percentile ?? null, cls: (field.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile ?? 0) / 100 }
          : null,
      };
    } catch (error) {
      return { kind, path, error: error.name };
    }
  }));
}
