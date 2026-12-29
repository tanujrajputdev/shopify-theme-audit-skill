# Fix library

One entry per check ID, wrong code first and right code second. Print an entry with `node scripts/audit.mjs explain <ID>`.

The tests run every right-hand Liquid block through Shopify's Theme Check. They cannot know a store's setting names, so match `settings.*` and `metafields.custom.*` to the real theme before you use a block. Adapt variable names, keep the structure, and never invent a filter.

---

## SEC-C1: Search terms printed without escaping

Liquid does not escape output. A link such as `/search?q=<script>…` puts that text straight into the page.

### WRONG
```liquid
<h1>Results for {{ search.terms }}</h1>
```

### RIGHT
```liquid
<h1>Results for {{ search.terms | escape }}</h1>
```

---

## SEC-C2: Private API credential stored in the theme

Theme files in `assets/` are public, and staff, collaborators and apps can read the rest. Deleting the line is not enough, because the value has already been exposed.

1. **[merchant action]** Revoke the credential where it was issued.
2. Remove it from the theme, and from git history if the theme is in a repository.
3. Move the call that needed it to an app or an app proxy. A theme cannot keep a secret.

---

## C1: Parser-blocking script in `<head>`

### WRONG
```liquid
<script src="{{ 'theme.js' | asset_url }}"></script>
{{ 'vendor.js' | asset_url | script_tag }}
```

### RIGHT
```liquid
<script src="{{ 'vendor.js' | asset_url }}" defer></script>
<script src="{{ 'theme.js' | asset_url }}" defer></script>
```

`script_tag` always prints a blocking tag, so replace it with a real `<script defer>`. Deferred scripts keep their order.

**Before you ship it:** search for inline scripts that use the library straight away, such as `$(document)` or `new Swiper()`. They run before a deferred file and will break. Move them into a deferred file, or wrap them in a `DOMContentLoaded` listener.

---

## C3: Images in a loop without lazy loading

### WRONG
```liquid
{% for product in collection.products %}
  <img src="{{ product.featured_media | image_url: width: 600 }}" width="600" height="600" alt="">
{% endfor %}
```

### RIGHT
```liquid
{% for product in collection.products %}
  {%- liquid
    assign loading = 'lazy'
    if section.index <= 2 and forloop.index <= 4
      assign loading = 'eager'
    endif
    assign alt = product.featured_media.alt | default: product.title
  -%}
  {{ product.featured_media | image_url: width: 600 | image_tag: loading: loading, alt: alt, widths: '200, 300, 450, 600', sizes: '(min-width: 990px) 25vw, 50vw' }}
{% endfor %}
```

The first row stays eager because it is on screen at load. `image_tag` adds width and height by itself.

---

## C4: Avoidable metafield or metaobject reads inside a loop

Shopify's guidance: read a value once if it does not change between passes, stay at product level instead of variant level, and put a limit on metaobject loops ([source](https://shopify.dev/docs/storefronts/themes/best-practices/performance/move-metafield-access-outside-loops)).

### WRONG
```liquid
{% for product in collection.products %}
  {{ collection.metafields.custom.badge_label.value }}
  {% for variant in product.variants %}
    {{ variant.metafields.custom.lead_time.value }}
  {% endfor %}
{% endfor %}
{% for quote in metaobjects.testimonial.values %}{{ quote.author.value }}{% endfor %}
```

### RIGHT
```liquid
{%- assign badge_label = collection.metafields.custom.badge_label.value -%}
{% for product in collection.products %}
  {%- assign variant = product.selected_or_first_available_variant -%}
  {{ badge_label }}
  {{ variant.metafields.custom.lead_time.value }}
{% endfor %}
{% for quote in metaobjects.testimonial.values limit: 6 %}
  {{ quote.author.value }}
{% endfor %}
```

**Do not flag** one product-level metafield per card, such as `product.metafields.reviews.rating`. It changes on every pass, so it cannot move out of the loop. Shopify's own Dawn does this.

---

## C5: Missing skip-to-content link

### WRONG
```liquid
{% comment %} layout/theme.liquid {% endcomment %}
<body>
  {% section 'header' %}
  <main>{{ content_for_layout }}</main>
</body>
```

### RIGHT
```liquid
<body>
  <a href="#MainContent" class="skip-to-content-link">
    {{ 'accessibility.skip_to_text' | t }}
  </a>
  {% section 'header' %}
  <main id="MainContent" tabindex="-1">
    {{ content_for_layout }}
  </main>
</body>
```

If the theme has no `accessibility.skip_to_text` translation, add one to `locales/en.default.json` or type the words in directly.

```css
/* assets/base.css */
.skip-to-content-link {
  position: absolute;
  left: 0;
  top: 0;
  padding: 0.75rem 1rem;
  background: #000;
  color: #fff;
  transform: translateY(-100%);
  z-index: 9999;
}
.skip-to-content-link:focus { transform: translateY(0); }
```

---

## C6: Image missing width or height (CLS)

### WRONG
```liquid
<img src="{{ 'logo.png' | asset_url }}" alt="{{ shop.name }}">
```

### RIGHT
```liquid
<img src="{{ 'logo.png' | asset_url }}"
     alt="{{ shop.name }}"
     width="180"
     height="60">
```

For responsive images, always set the **intrinsic** dimensions — the browser reads the ratio:

```liquid
{%- assign hero = section.settings.image -%}
<img src="{{ hero | image_url: width: 1200 }}"
     width="{{ hero.width }}"
     height="{{ hero.height }}"
     style="aspect-ratio: {{ hero.aspect_ratio }};"
     alt="{{ hero.alt | escape }}">
```

`{{ hero | image_url: width: 1200 | image_tag }}` writes both attributes for you, so prefer it for any image that comes from Shopify.

---

## C7: Oversized `json` metafield (2026-04 128KB cap)

Limit: **128KB** for `json` metafields on API 2026-04+ ([changelog](https://shopify.dev/changelog/reduced-metafield-value-sizes)). Values written before 1 April 2026 are grandfathered at 2MB and still *read* fine — they fail on the next *write*. Shopify Functions receive `null` for any metafield over **10,000 bytes**.

### WRONG
```liquid
{% comment %} One blob holding every spec, parsed on every product card {% endcomment %}
{%- assign specs = product.metafields.custom.spec_table.value -%}
<span>{{ specs.rows[0].value }}</span>
```

### RIGHT
```liquid
{% comment %}
  snippets/product-card.liquid
  Small metafield for the card. The heavy one never loads here.
{% endcomment %}
{%- assign summary = product.metafields.custom.spec_summary.value -%}
{%- if summary != blank -%}
  <span class="card-spec">{{ summary.headline }}</span>
{%- endif -%}
```

```liquid
{% comment %}
  sections/main-product.liquid
  Full detail only on the PDP, and only the fields rendered.
{% endcomment %}
{%- assign detail = product.metafields.custom.spec_detail.value -%}
{%- if detail != blank -%}
  <dl class="product-specs">
    {%- for row in detail.rows -%}
      <dt>{{ row.label }}</dt>
      <dd>{{ row.value }}</dd>
    {%- endfor -%}
  </dl>
{%- endif -%}
```

Prefer metaobjects when the data is genuinely relational — a list of metaobject references holds up to 1024 items and loads only the entries referenced.

---

## H1: Parser-blocking script in a section or snippet

### WRONG
```liquid
<script src="{{ 'slideshow.js' | asset_url }}"></script>
```

### RIGHT
```liquid
<script src="{{ 'slideshow.js' | asset_url }}" defer></script>
```

The warning under `C1` about inline scripts applies here too.

---

## H3, H8: First image on the page is lazy-loaded or has no priority

One fix covers both. Leave `loading` out: `image_tag` already loads sections 1 to 3 eagerly and later ones lazily ([source](https://shopify.dev/docs/storefronts/themes/best-practices/performance/never-lazy-load-lcp-image)). Add only the priority.

### WRONG
```liquid
{{ section.settings.image | image_url: width: 2400 | image_tag: loading: 'lazy' }}
```

### RIGHT
```liquid
{%- liquid
  assign fetch_priority = 'auto'
  if section.index == 1
    assign fetch_priority = 'high'
  endif
-%}
{{ section.settings.image | image_url: width: 2400 | image_tag: fetchpriority: fetch_priority, widths: '750, 1100, 1500, 2400', sizes: '100vw' }}
```

Use this instead of a separate `<link rel="preload">` in the layout. The layout cannot see which image a section uses, and Shopify advises keeping preloads to one or two late-discovered files.

---

## H4: Heavy CSS loaded on every page

Load a section's stylesheet from that section, so only pages that use it pay for it.

### WRONG
```liquid
{{ 'theme-everything.css' | asset_url | stylesheet_tag }}
```

### RIGHT
```liquid
{{ 'section-lookbook.css' | asset_url | stylesheet_tag }}
<div class="lookbook">{{ section.settings.heading | escape }}</div>
```

Put that first line in the section file, and keep only shared base styles in the layout. The scanner's 50KB compressed limit is this audit's own number, not Shopify's.

---

## H5: Drawer or modal without a focus trap

A native `<dialog>` opened with `showModal()` keeps focus inside, closes on Escape and returns focus afterwards. No trap code needed.

### WRONG
```html
<div class="cart-drawer is-open">…</div>
```

### RIGHT
```html
<dialog id="cart-drawer" aria-labelledby="cart-title">
  <h2 id="cart-title">Your cart</h2>
  <form method="dialog"><button>Close</button></form>
</dialog>
<button type="button" onclick="document.getElementById('cart-drawer').showModal()">Open cart</button>
```

---

## H6: Paginated pages canonicalise to page 1

**Versions before 2.5 recommended the wrong code here.** If you applied that fix, undo it. Google: "Don't use the first page of a paginated sequence as the canonical page. Instead, give each page its own canonical URL" ([source](https://developers.google.com/search/docs/specialty/ecommerce/pagination-and-incremental-page-loading)).

### WRONG
```liquid
{% if current_page > 1 %}
  <link rel="canonical" href="{{ shop.url }}{{ collection.url }}">
{% endif %}
```

### RIGHT
```liquid
<link rel="canonical" href="{{ canonical_url }}">
```

`canonical_url` already drops `?variant=` and keeps `?page=`.

---

## M1: Same metafield read three or more times in one file

### WRONG
```liquid
{% if product.metafields.custom.badge.value != blank %}
  <span class="badge">{{ product.metafields.custom.badge.value }}</span>
  <meta itemprop="badge" content="{{ product.metafields.custom.badge.value }}">
{% endif %}
```

### RIGHT
```liquid
{% assign badge = product.metafields.custom.badge.value %}
{% if badge != blank %}
  <span class="badge">{{ badge }}</span>
  <meta itemprop="badge" content="{{ badge }}">
{% endif %}
```

---

## M3: Hardcoded colours in inline styles

### WRONG
```liquid
<div style="background-color: #FF6B35; color: #ffffff; padding: 24px;">
```

### RIGHT
```liquid
{% comment %} sections/promo.liquid {% endcomment %}
<div class="promo-block"
     style="--promo-bg: {{ section.settings.bg_color }}; --promo-fg: {{ section.settings.text_color }};">
  …
</div>

{% schema %}
{
  "name": "Promo",
  "settings": [
    { "type": "color", "id": "bg_color", "label": "Background", "default": "#FF6B35" },
    { "type": "color", "id": "text_color", "label": "Text", "default": "#FFFFFF" }
  ]
}
{% endschema %}
```

```css
.promo-block {
  background: var(--promo-bg);
  color: var(--promo-fg);
  padding: 1.5rem;
}
```

---

## M5: Breadcrumbs without BreadcrumbList data

### WRONG
```liquid
<nav class="breadcrumbs"><a href="/">Home</a> / {{ product.title }}</nav>
```

### RIGHT
```liquid
<nav class="breadcrumbs" aria-label="Breadcrumb">
  <ol>
    <li><a href="{{ routes.root_url }}">Home</a></li>
    {% if collection %}
      <li><a href="{{ collection.url }}">{{ collection.title }}</a></li>
    {% endif %}
    <li aria-current="page">{{ product.title }}</li>
  </ol>
</nav>

<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    { "@type": "ListItem", "position": 1, "name": "Home", "item": {{ shop.url | json }} }
    {%- if collection -%},
    { "@type": "ListItem", "position": 2, "name": {{ collection.title | json }}, "item": {{ shop.url | append: collection.url | json }} }
    {%- endif -%},
    { "@type": "ListItem", "position": {% if collection %}3{% else %}2{% endif %}, "name": {{ product.title | json }}, "item": {{ shop.url | append: product.url | json }} }
  ]
}
</script>
```

---

## M8: Deprecated Liquid filters or the include tag

### WRONG
```liquid
<img src="{{ product.featured_image | img_url: '600x' }}" alt="{{ product.title }}">
{% include 'product-card' %}
```

### RIGHT
```liquid
{{ product.featured_media | image_url: width: 600 | image_tag: widths: '300, 450, 600', sizes: '(min-width: 750px) 50vw, 100vw' }}
{% render 'product-card', card_product: product %}
```

| Old | New |
|---|---|
| `img_url: '600x'` | `image_url: width: 600` |
| `img_url: 'x400'` | `image_url: height: 400` |
| `img_url: '600x600', crop: 'center'` | `image_url: width: 600, height: 600, crop: 'center'` |
| `img_url: 'master'` | `image_url: width: 5760` |

**`include` to `render` is not a find and replace.** `render` cannot see the parent file's variables, so list every variable the snippet uses and pass it in. Variables the snippet assigns no longer reach the parent either.

---

## M9: JavaScript lazy-loading library hides images

### WRONG
```html
<img class="lazyload" data-src="photo.jpg" alt="Oak desk">
```

### RIGHT
```liquid
{{ section.settings.image | image_url: width: 1200 | image_tag: widths: '400, 800, 1200', sizes: '100vw' }}
```

Change every `data-src` and `data-srcset` first. Only then delete lazysizes or its equivalent, or the remaining images will never load.

---

## L1: `console.log` left in theme JavaScript

Delete the line. If it reports a real failure, use `console.error` with a message that says what failed.

---

## L2: Commented-out HTML sent to every visitor

Delete the block; git or the theme's version history keeps the old code. Liquid comments are fine, because Shopify strips them before the page is sent.

---

## S-C1: Title tag missing or duplicated

### WRONG
```liquid
<title>{{ shop.name }}</title>
```

### RIGHT
```liquid
<title>
  {%- if page_title -%}
    {{ page_title }}{% if current_tags %} – tagged "{{ current_tags | join: ', ' }}"{% endif %}{% if current_page > 1 %} – Page {{ current_page }}{% endif %}
    {%- unless page_title contains shop.name %} – {{ shop.name }}{% endunless -%}
  {%- else -%}
    {{ shop.name }}
  {%- endif -%}
</title>
```

---

## S-C2: Meta description missing

### WRONG
```liquid
{% comment %} no meta description emitted {% endcomment %}
```

### RIGHT
```liquid
{%- if page_description -%}
  <meta name="description" content="{{ page_description | escape }}">
{%- elsif template contains 'product' -%}
  <meta name="description" content="{{ product.description | strip_html | truncate: 155 | escape }}">
{%- elsif template contains 'collection' -%}
  <meta name="description" content="{{ collection.description | default: collection.title | strip_html | truncate: 155 | escape }}">
{%- else -%}
  <meta name="description" content="{{ shop.description | default: shop.name | escape }}">
{%- endif -%}
```

---

## S-C3: Missing or hardcoded canonical

### WRONG
```html
<link rel="canonical" href="https://example.com">
```

### RIGHT
```liquid
<link rel="canonical" href="{{ canonical_url }}">
```

---

## S-C4: robots.txt blocks the whole store or its sitemap

Delete the blocking lines from `templates/robots.txt.liquid`. If nothing else in the file is custom, delete the file: Shopify then serves its own maintained version.

---

## S-C5: No Product structured data

### WRONG
```html
<h1>Oak desk</h1> <span>$1,299.00</span>
```

### RIGHT
```liquid
<script type="application/ld+json">
  {{ product | structured_data }}
</script>
```

Use Shopify's filter rather than hand-written JSON. It covers variants, currency and stock. The hand-written version in earlier releases printed prices as `"1,299.00"`, which is not a valid number.

---

## S-C6: Structured data is not valid JSON

One bad comma or quote makes search engines drop the whole block. Two causes cover most cases:

- **Unescaped text.** Pass every value through `json` and add no quotes of your own.
- **A trailing comma** when an optional value is blank.

### WRONG
```html
{ "name": "Mug 12" tall", "sameAs": ["https://instagram.com/x",] }
```

### RIGHT
```liquid
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "WebPage",
  "name": {{ page_title | json }}
  {%- if page_description != blank -%},
  "description": {{ page_description | json }}
  {%- endif -%}
}
</script>
```

---

## S-H1: More than one `<h1>` on a page

### WRONG
```liquid
<h1 class="logo"><a href="{{ routes.root_url }}">{{ shop.name }}</a></h1>
```

### RIGHT
```liquid
{%- if request.page_type == 'index' -%}
  <h1 class="logo"><a href="{{ routes.root_url }}">{{ shop.name }}</a></h1>
{%- else -%}
  <div class="logo"><a href="{{ routes.root_url }}">{{ shop.name }}</a></div>
{%- endif -%}
```

---

## S-H3, S-L1: Open Graph and twitter:card tags missing

### WRONG
```liquid
{% comment %} no OG tags — social shares show a broken card {% endcomment %}
```

### RIGHT
```liquid
<meta property="og:site_name" content="{{ shop.name }}">
<meta property="og:url" content="{{ canonical_url }}">
<meta property="og:title" content="{{ page_title | default: shop.name | escape }}">
<meta property="og:type" content="{% if template contains 'product' %}product{% elsif template contains 'article' %}article{% else %}website{% endif %}">
<meta property="og:description" content="{{ page_description | default: shop.description | escape }}">

{%- if template contains 'product' and product.featured_image -%}
  <meta property="og:image" content="https:{{ product.featured_image | image_url: width: 1200 }}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="{{ 1200 | divided_by: product.featured_image.aspect_ratio | round }}">
{%- elsif settings.share_image -%}
  <meta property="og:image" content="https:{{ settings.share_image | image_url: width: 1200 }}">
{%- endif -%}

<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{{ page_title | default: shop.name | escape }}">
<meta name="twitter:description" content="{{ page_description | default: shop.description | escape }}">
```

---

## S-H5: Images with no alt attribute

### WRONG
```liquid
<img src="{{ image | image_url: width: 800 }}" width="800" height="600">
```

### RIGHT
```liquid
{%- liquid
  assign photo = section.settings.image
  assign alt = photo.alt | default: section.settings.heading
-%}
{{ photo | image_url: width: 800 | image_tag: alt: alt }}

{% comment %} Decorative only: an empty alt tells screen readers to skip it. {% endcomment %}
{{ section.settings.texture | image_url: width: 800 | image_tag: alt: '' }}
```

---

## S-M7: Hand-written hreflang duplicates Shopify's own

Delete the theme's `<link rel="alternate" hreflang="…">` lines. `content_for_header` prints the correct set for every market and language ([source](https://shopify.dev/docs/storefronts/themes/markets/multiple-currencies-languages)). **Earlier versions of this skill told you to add them. If you did, remove them.**

---

## AEO-C2: PDP opens with marketing fluff, not a factual definition

### WRONG
```html
<h1>Experience the comfort you deserve.</h1>
<p>You're going to love how this feels every single morning…</p>
```

### RIGHT
```liquid
<h1>{{ product.title }}</h1>
<p class="product-summary">
  {%- comment -%}
    First sentence: what it is + key fact, factual tone.
    AI engines quote the first 1–2 sentences when answering "what is X".
  {%- endcomment -%}
  {{ product.metafields.custom.factual_summary.value | default: product.description | strip_html | truncate: 240 }}
</p>
```

Or hardcode in a metaobject and reference it:

```liquid
<p class="product-summary">
  The {{ product.title }} is a {{ product.type | downcase }} made of
  {{ product.metafields.custom.material.value }}, designed for
  {{ product.metafields.custom.use_case.value }}.
</p>
```

---

## AEO-H1: Specifications buried in prose

Print each specification as its own labelled value. Print a row only when the store has the data.

### WRONG
```html
<p>Made of organic cotton, 220 GSM, machine washable at 30°C.</p>
```

### RIGHT
```liquid
{%- liquid
  assign material = product.metafields.custom.material.value
  assign weight = product.metafields.custom.weight_grams.value
  assign care = product.metafields.custom.care_instructions.value
-%}
<dl class="product-specs">
  {%- if material != blank -%}<dt>Material</dt><dd>{{ material }}</dd>{%- endif -%}
  {%- if weight != blank -%}<dt>Weight</dt><dd>{{ weight }} g</dd>{%- endif -%}
  {%- if care != blank -%}<dt>Care</dt><dd>{{ care }}</dd>{%- endif -%}
</dl>
```

---

## AEO-H4: Articles have no Article structured data

### WRONG
```liquid
<h1>{{ article.title }}</h1>
<p>By {{ article.author }}</p>
```

### RIGHT
```liquid
<script type="application/ld+json">
  {{ article | structured_data }}
</script>
```

---

## R-C2: Answer content exists only as an image or PDF

A `site:`-scoped fanout retrieves **text**. A size chart shipped as a JPG is invisible to it.

### WRONG
```liquid
{% comment %} sections/size-guide.liquid {% endcomment %}
<h2>Size Guide</h2>
<img src="{{ 'size-chart.jpg' | asset_url }}" alt="Size chart">
<a href="{{ 'sizing.pdf' | asset_url }}">Download sizing PDF</a>
```

### RIGHT
```liquid
{% comment %} sections/size-guide.liquid — real text, server-rendered {% endcomment %}
{%- assign sizes = product.metafields.custom.size_chart.value -%}
<h2>Size guide</h2>
{%- if sizes != blank -%}
  <table class="size-guide">
    <caption>{{ product.title }} measurements in centimetres</caption>
    <thead>
      <tr>
        <th scope="col">Size</th>
        <th scope="col">Chest</th>
        <th scope="col">Waist</th>
        <th scope="col">Length</th>
      </tr>
    </thead>
    <tbody>
      {%- for row in sizes -%}
        <tr>
          <th scope="row">{{ row.size }}</th>
          <td>{{ row.chest }} cm</td>
          <td>{{ row.waist }} cm</td>
          <td>{{ row.length }} cm</td>
        </tr>
      {%- endfor -%}
    </tbody>
  </table>
  <p>Between sizes? {{ shop.name }} recommends sizing up for a relaxed fit.</p>
{%- endif -%}
```

Keep the image as a visual aid if you like — but the measurements must also exist as text in the HTML. Apply the same rule to shipping, returns, materials, and warranty pages.

---

## R-C3, R-H2: Key content is off-domain or needs JavaScript

Content a third-party widget renders client-side is not in the HTML, so retrieval crawlers cannot read it and a `site:`-scoped search cannot find it. It is also off-domain content the merchant does not control.

### WRONG
```liquid
{% comment %} sections/main-product.liquid {% endcomment %}
<div id="reviews-widget" data-product="{{ product.id }}"></div>
<script src="https://cdn.reviews-app.example/widget.js" async></script>
```

### RIGHT
```liquid
{% comment %} Many review apps can copy reviews into a metafield. The name below varies by app. {% endcomment %}
{%- assign reviews = product.metafields.reviews.list.value -%}
{%- if reviews != blank -%}
  <section class="product-reviews" id="reviews">
    <h2>Customer reviews</h2>
    {%- for review in reviews limit: 10 -%}
      <article class="review">
        <h3>{{ review.title | escape }}</h3>
        <p>Rated {{ review.rating }} out of 5 by {{ review.author | escape }}</p>
        <p>{{ review.body | escape }}</p>
      </article>
    {%- endfor -%}
  </section>
{%- endif -%}
```

**How to verify the fix:** open view-source (not the inspector — the inspector shows the post-JavaScript DOM) and search for the review text. If it is not in the raw HTML, it is not retrievable.

**Note on app-hosted reviews:** many review apps can sync reviews into Shopify metafields, which is what makes the block above possible. If the app cannot, that is a genuine reason to reconsider the app — the reviews are trust content the merchant is renting rather than owning.

---

## R-C1: AI search crawler blocked in robots.txt

`OAI-SearchBot`, `Claude-SearchBot` and `PerplexityBot` decide whether a store can be cited. `GPTBot`, `ClaudeBot` and `CCBot` only collect training data. Blocking the second group does not remove a store from AI answers.

A bot that robots.txt does not name follows the `*` rules, and Shopify's default `*` rules allow product, collection and policy pages. **So a file that simply never mentions these bots is fine.** Do not flag it.

### WRONG
```
User-agent: OAI-SearchBot
Disallow: /
```

### RIGHT
Delete the blocking lines. If that leaves nothing custom, delete `templates/robots.txt.liquid` and let Shopify serve its own.

To stay in AI search but out of AI training, use this:

```liquid
{% for group in robots.default_groups %}
{{- group.user_agent }}
{%- for rule in group.rules %}
{{ rule }}
{%- endfor %}
{%- if group.sitemap != blank %}
{{ group.sitemap }}
{%- endif %}

{% endfor %}
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: CCBot
Disallow: /
```

**Never give a search bot its own `Allow: /` group.** A crawler obeys only the most specific group that names it, so that bot would then ignore Shopify's rules for `/checkout`, `/cart` and `/admin`. Versions 2.0 to 2.4 recommended exactly that.

`Google-Extended` is not a search control. Google says it "doesn't impact a site's inclusion in Google Search", and that AI Overviews are managed in Search Console instead ([source](https://developers.google.com/crawling/docs/google-extended)).

---

## GEO-H1: No Organization structured data

### WRONG
```html
<a href="https://instagram.com/brand">Instagram</a>
```

### RIGHT
```liquid
{%- if request.page_type == 'index' -%}
{%- capture links -%}
{{ settings.social_instagram_link }}|{{ settings.social_tiktok_link }}|{{ settings.social_facebook_link }}|{{ settings.social_youtube_link }}|{{ settings.social_twitter_link }}
{%- endcapture -%}
{%- assign profiles = links | split: '|' -%}
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Organization",
  "name": {{ shop.name | json }},
  "url": {{ shop.url | json }}
  {%- if settings.logo != blank -%},
  "logo": {{ settings.logo | image_url: width: 600 | prepend: 'https:' | json }}
  {%- endif -%}
  {%- if shop.description != blank -%},
  "description": {{ shop.description | json }}
  {%- endif -%},
  "sameAs": [
    {%- assign comma = '' -%}
    {%- for profile in profiles -%}
      {%- if profile != blank -%}{{ comma }}{{ profile | json }}{%- assign comma = ',' -%}{%- endif -%}
    {%- endfor -%}
  ]
}
</script>
{%- endif -%}
```

---

## GEO-M1: No shipping or returns details in Product data

**[merchant action]** Set shipping and returns in Google Merchant Center or Search Console. Google applies them to every product, with no theme code.

Do not paste policy values into the theme. The block in earlier versions declared free shipping and 30-day free returns for whichever store used it. If you applied it, check that every value is true or remove it.

---

## APP-C1: Third-party script blocks parsing in `<head>`

Add `async`, unless the vendor says the script must run first (consent tools and some A/B tests do). If an app embed adds the script, change it in the app's settings, because editing the theme will not remove it.

### WRONG
```html
<script src="https://widget.example.com/app.js"></script>
```

### RIGHT
```html
<script src="https://widget.example.com/app.js" async></script>
```

---

## APP-C5: Page builder loading globally

Limit: an app **must not reduce storefront Lighthouse performance by more than 10 points** to be listed in the Shopify App Store ([performance docs](https://shopify.dev/docs/apps/build/performance)). Weighted Home 17% / Product 40% / Collection 43%.

### WRONG
```liquid
{% comment %} layout/theme.liquid — builder script on every template {% endcomment %}
<script src="https://cdn.pagefly.io/pagefly-runtime.js"></script>
<link rel="stylesheet" href="https://cdn.pagefly.io/pagefly.css">
```

### RIGHT
```liquid
{% comment %}
  layout/theme.liquid
  Load the builder only on templates it actually renders.
{% endcomment %}
{%- assign builder_templates = 'page.landing,page.promo,page.lookbook' | split: ',' -%}
{%- assign current = template.name -%}
{%- if template.suffix != blank -%}
  {%- assign current = template.name | append: '.' | append: template.suffix -%}
{%- endif -%}

{%- if builder_templates contains current -%}
  <link rel="preconnect" href="https://cdn.pagefly.io" crossorigin>
  <link rel="stylesheet" href="https://cdn.pagefly.io/pagefly.css">
  <script src="https://cdn.pagefly.io/pagefly-runtime.js" defer></script>
{%- endif -%}
```

Product and collection carry 83% of Shopify's weighting. If the builder must stay somewhere, keep it off those two first.

---

## APP-C6: Accessibility overlay

The FTC [ordered accessiBe to pay $1,000,000](https://www.ftc.gov/news-events/news/press-releases/2025/04/ftc-approves-final-order-requiring-accessibe-pay-1-million) and barred it from claiming its automated product makes sites WCAG-compliant. WebAIM found **67% of screen reader users rate overlays "not effective"** (72% among respondents with a disability).

### WRONG
```liquid
{% comment %} layout/theme.liquid — a widget standing in for remediation {% endcomment %}
<script>
  window.interdeal = { sitekey: "abc123", Position: "right" };
</script>
<script src="https://cdn.userway.org/widget.js" data-account="XXXXXX"></script>
<script src="https://acsbapp.com/apps/app/dist/js/app.js" defer></script>
```

### RIGHT
```liquid
{% comment %}
  layout/theme.liquid — overlay removed. Fix the markup instead.
  These are the structural fixes the overlay was covering for:
{% endcomment %}
<a class="skip-to-content" href="#MainContent">
  {{ 'accessibility.skip_to_text' | t }}
</a>

<main id="MainContent" role="main" tabindex="-1">
  {{ content_for_layout }}
</main>
```

```css
/* assets/theme.css — visible focus, real contrast, honoured motion preference */
.skip-to-content {
  position: absolute;
  left: -9999px;
}
.skip-to-content:focus {
  left: 1rem;
  top: 1rem;
  z-index: 9999;
  padding: 0.75rem 1rem;
  background: #fff;
  color: #111;
}

*:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

Pair this with `C5` (skip link), `H5` (focus trap), `S-H5` (alt text), and the heading-hierarchy checks. Those are the actual remediation.

---

## APP-H7: Custom web pixel doing too much

**No Shopify-published payload cap exists for web pixels.** Do not cite one. The applicable published limits are the Built for Shopify performance ceilings: **LCP ≤ 2.5s, CLS ≤ 0.1, INP ≤ 200ms**, and no more than a 10-point Lighthouse reduction.

### WRONG
```javascript
// Custom pixel: subscribes to everything, filters client-side, hand-rolls retries
analytics.subscribe('all_events', (event) => {
  const RETRY = 3;
  let attempt = 0;
  const send = () => {
    fetch('https://example.com/collect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event)
    }).catch(() => {
      if (attempt++ < RETRY) setTimeout(send, 1000 * attempt);
    });
  };
  send();
});
```

### RIGHT
```javascript
// Subscribe only to the events the destination consumes, send the fields it needs.
const ENDPOINT = 'https://example.com/collect';

const send = (payload) => {
  navigator.sendBeacon(ENDPOINT, JSON.stringify(payload));
};

analytics.subscribe('product_viewed', (event) => {
  send({
    name: event.name,
    id: event.id,
    productId: event.data.productVariant.product.id,
    price: event.data.productVariant.price.amount
  });
});

analytics.subscribe('checkout_completed', (event) => {
  send({
    name: event.name,
    id: event.id,
    orderId: event.data.checkout.order.id,
    total: event.data.checkout.totalPrice.amount,
    currency: event.data.checkout.totalPrice.currencyCode
  });
});
```

`sendBeacon` survives page unload and needs no retry loop — which is what most oversized custom pixels are actually reimplementing.
