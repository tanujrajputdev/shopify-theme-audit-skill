// Two small themes built at test time. BROKEN has one known defect per scanner check, with the
// line it sits on. CLEAN does the same jobs correctly and adds decoys that must not be flagged.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export function writeTheme(files) {
  const root = mkdtempSync(join(tmpdir(), 'theme-audit-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, dirname(path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const info = (name) => JSON.stringify([{ name: 'theme_info', theme_name: name, theme_version: '1.0.0' }]);
// Assembled here so that no credential-shaped string is ever committed.
const TOKEN = ['shpat', 'a1b2c3d4'.repeat(4)].join('_');
// Random enough that it does not compress away.
const bigCss = Array.from({ length: 9000 }, (_, i) => `.c${(i * 7919) % 99991}{margin:${(i * 31) % 97}px ${(i * 17) % 89}px}`).join('\n');

export const BROKEN = {
  'config/settings_schema.json': info('Broken'),
  'config/settings_data.json': JSON.stringify({
    current: { blocks: { 1: { type: 'shopify://apps/loox/blocks/loox/1', disabled: false }, 2: { type: 'shopify://apps/klaviyo-email/blocks/x/2', disabled: true } } },
  }),
  'assets/theme.css': bigCss,
  'assets/theme.js': '// console.log("comment")\nconst a = 1;\nconsole.log(a);\n',
  'assets/api.js': `const token = "${TOKEN}";\n`,
  'templates/robots.txt.liquid': 'User-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: *\nDisallow: /sitemap.xml\n',
  'templates/index.json': '/* generated */\n{"sections":{"a":{"type":"hero"},"b":{"type":"grid"}},"order":["a","b"]}',
  'templates/product.json': '{"sections":{"m":{"type":"main-product"}},"order":["m"]}',
  'layout/theme.liquid': `<!doctype html>
<html>
<head>
  <title>My store</title>
  {% if current_page > 1 %}
    <link rel="canonical" href="{{ shop.url }}{{ collection.url }}">
  {% endif %}
  <link rel="alternate" hreflang="fr" href="/fr">
  {{ 'theme.css' | asset_url | stylesheet_tag }}
  <script src="{{ 'theme.js' | asset_url }}"></script>
  <script src="https://cdn.example.com/widget.js"></script>
  <script src="https://cdn.pagefly.io/a.js" async></script>
  {{ content_for_header }}
</head>
<body>
  {% section 'header' %}
  <main>{{ content_for_layout }}</main>
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>
  <script>/* GTM-ABC123 */</script>
  <script src="https://acsbapp.com/acsb.js" async></script>
</body>
</html>
`,
  'sections/header.liquid': '<h1><a href="/">{{ shop.name }}</a></h1>\n<nav class="breadcrumbs">Home</nav>\n',
  'sections/hero.liquid': `<div>
  {{ section.settings.image | image_url: width: 1600 | image_tag: loading: 'lazy' }}
</div>
<!--
<div>
  old banner
</div>
-->
`,
  'sections/grid.liquid': `{% for product in collection.products %}
  <img src="{{ product.featured_image | img_url: '300x' }}">
  {{ collection.metafields.custom.badge }}
{% endfor %}
{% include 'card' %}
<img class="lazyload" data-src="x.jpg" alt="" width="1" height="1">
<script src="{{ 'theme.js' | asset_url }}"></script>
`,
  'sections/main-product.liquid': `<div>{{ product.metafields.custom.size }}{{ product.metafields.custom.size }}</div>
{{ product.metafields.custom.size }}
{{ product.featured_media | image_url: width: 900 | image_tag }}
<div class="yotpo-widget"></div>
`,
  'sections/main-search.liquid': '<h2>{{ search.terms }}</h2>\n',
  'sections/main-article.liquid': '<div>{{ article.content }}</div>\n',
  'snippets/card.liquid': '<p>card</p>\n',
};

export const BROKEN_EXPECTED = [
  'SEC-C1 sections/main-search.liquid:1',
  'SEC-C2 assets/api.js:1',
  'C1 layout/theme.liquid:10',
  'APP-C1 layout/theme.liquid:11',
  'APP-C5 layout/theme.liquid:12',
  'APP-C6 layout/theme.liquid:20',
  'APP-M2 layout/theme.liquid:18',
  'C3 sections/grid.liquid:2',
  'C4 sections/grid.liquid:3',
  'C5 layout/theme.liquid:15',
  'C6 sections/grid.liquid:2',
  'H1 sections/grid.liquid:7',
  'H3 sections/hero.liquid:2',
  'H3 sections/main-product.liquid:3',
  'H4 layout/theme.liquid:9',
  'H8 sections/hero.liquid:2',
  'M1 sections/main-product.liquid:1',
  'M8 sections/grid.liquid:2',
  'M8 sections/grid.liquid:5',
  'M9 sections/grid.liquid:6',
  'L1 assets/theme.js:3',
  'L2 sections/hero.liquid:4',
  'APP-H2 sections/main-product.liquid:4',
  'R-C1 templates/robots.txt.liquid:2',
  'S-C1 layout/theme.liquid:4',
  'S-C2 layout/theme.liquid:3',
  'S-C4 templates/robots.txt.liquid:5',
  'S-C5 sections/main-product.liquid:1',
  'H6 layout/theme.liquid:6',
  'S-H1 sections/header.liquid:1',
  'S-H3 layout/theme.liquid:3',
  'S-H5 sections/grid.liquid:2',
  'S-M7 layout/theme.liquid:8',
  'S-L1 layout/theme.liquid:3',
  'M5 sections/header.liquid:2',
  'AEO-H4 sections/main-article.liquid:1',
  'GEO-H1 layout/theme.liquid:1',
];

export const CLEAN = {
  'config/settings_schema.json': info('Clean'),
  'assets/base.css': 'body{margin:0}',
  'assets/theme.js': '// console.log(1)\n/* console.log(2) */\nconsole.error("Could not load the cart");\n',
  'assets/vendor.min.js': 'console.log(1)',
  // Names a training bot only, and never mentions the search bots. That is allowed.
  'templates/robots.txt.liquid': '{% for group in robots.default_groups %}\n{{- group.user_agent }}\n{% endfor %}\nUser-agent: GPTBot\nDisallow: /\n',
  'templates/index.json': '{"sections":{"a":{"type":"hero"}},"order":["a"]}',
  'layout/theme.liquid': `<!doctype html>
<html>
<head>
  {% render 'meta-tags' %}
  {{ 'base.css' | asset_url | stylesheet_tag }}
  <script src="{{ 'theme.js' | asset_url }}" defer="defer"></script>
  <script type="module" src="{{ 'theme.js' | asset_url }}"></script>
  {% if request.design_mode %}<script src="{{ 'editor.js' | asset_url }}"></script>{% endif %}
  {% comment %} <script src="old.js"></script> {{ x | img_url }} {% endcomment %}
  {{ content_for_header }}
</head>
<body>
  {% render 'skip-link', target: 'main' %}
  {% section 'header' %}
  <main id="MainContent">{{ content_for_layout }}</main>
</body>
</html>
`,
  'snippets/meta-tags.liquid': `<title>{{ page_title }}</title>
<meta name="description" content="{{ page_description | escape }}">
<link rel="canonical" href="{{ canonical_url }}">
<meta property="og:title" content="{{ page_title }}"><meta property="og:url" content="{{ canonical_url }}">
<meta property="og:description" content="x"><meta property="og:image" content="x">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{"@type": "Organization"}</script>
`,
  'snippets/skip-link.liquid': '<a class="skip" href="#MainContent">Skip</a>\n',
  'sections/header.liquid': `{% if request.page_type == 'index' %}<h1>{{ shop.name }}</h1>{% endif %}
<nav class="breadcrumb" aria-label="Breadcrumb"></nav>
<script type="application/ld+json">{"@type":"BreadcrumbList"}</script>
{% schema %}{"name": "Header", "default": "<img src=x> {{ y | img_url }}"}{% endschema %}
`,
  'sections/hero.liquid': `{% # a narrow lazy thumbnail comes before the real first image %}
{{ section.settings.icon | image_url: width: 80 | image_tag: loading: 'lazy' }}
{%- liquid
  assign priority = 'auto'
  if section.index == 1
    assign priority = 'high'
  endif
-%}
{{ section.settings.image | image_url: width: 1600 | image_tag: fetchpriority: priority }}
<img src="{{ 'a.svg' | asset_url }}" alt="{% if a > b %}x{% endif %}" width="10" height="10">
<img src="b.jpg" alt="b" style="aspect-ratio: 1.5">
<noscript><img src="https://example.com/pixel.gif"></noscript>
<img :src="x" :alt="y" :width="w" :height="h">
<!-- a short note -->
`,
  'sections/predictive-search.liquid': `{% for product in predictive_search.resources.products %}
  <img src="x.jpg" alt="" width="50" height="50">
{% endfor %}
{{ 'search.none' | t: terms: search.terms }}
{{ search.terms | escape }}
`,
  'sections/main-product.liquid': `<div itemscope itemtype="https://schema.org/Product"></div>
{% for product in collection.products %}{{ product.metafields.reviews.rating.value }}{% endfor %}
{% for entry in metaobjects.quote.values limit: 3 %}{{ entry.text }}{% endfor %}
`,
  'sections/main-article.liquid': '<script type="application/ld+json">{{ article | structured_data }}</script>\n',
};
