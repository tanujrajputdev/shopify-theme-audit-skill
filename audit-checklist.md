# Technical checklist

What each check means, when to flag it, and when not to. Fixes are in `before-after.md`. Search checks are in `seo-aeo-geo-checklist.md` and app checks in `apps-audit.md`.

**By** says who does the work: **scanner** checks are found by `scripts/audit.mjs` and scored. **You** checks need judgement. Do them by hand, report them separately, and never add them to the score.

---

## Critical (−10 each)

### SEC-C1: Search terms printed without escaping
**By:** scanner. Liquid does not escape output, so `{{ search.terms }}` lets a crafted link inject markup into the store's own page.
**Do not flag:** output passed through `escape`, `json` or `url_encode`, or passed to `t`, which escapes values unless the key ends in `_html`.

### SEC-C2: Private API credential stored in the theme
**By:** scanner. Looks for Shopify, Stripe, Klaviyo, SendGrid, Slack and AWS secrets. The value is never printed in full. **Do not repeat it in the report.**
**Do not flag:** public keys that are meant for the browser, such as `pk_live_` from Stripe or a Klaviyo company ID.

### C1: Parser-blocking script in `<head>`
**By:** scanner. A `<script src>` without `defer`, `async` or `type="module"`, or anything printed by `script_tag`. It delays first paint. It does not change time to first byte.
**Do not flag:** inline scripts, `application/ld+json`, or code that only runs in the theme editor.

### C3: Images in a loop without lazy loading
**By:** scanner. An `<img>` in a loop with no `loading` attribute.
**Do not flag:** `image_tag`, which picks a sensible value itself, or drawers and predictive search, which load on demand.

### C4: Avoidable metafield or metaobject reads inside a loop
**By:** scanner. Three cases, from Shopify's guidance: a value that is the same on every pass, a read for every variant, and a metaobject loop with no limit.
**Do not flag:** one product-level metafield per card. It cannot be moved out of the loop, and Dawn does it too.

### C5: No working skip-to-content link
**By:** scanner. Either there is no link, or it points at an `id` that does not exist. WCAG 2.4.1, level A.

### C6: Images without width and height
**By:** scanner. An `<img>` missing either attribute, with no `aspect-ratio` set inline.
**Check by hand:** whether the stylesheet already reserves the space with `aspect-ratio`. If it does, say so and add an ignore rule.

### C7: JSON metafield exceeding the 2026-04 128KB cap
**By:** you, and only with Admin API access. Theme files do not show how big a metafield is.

**Where to look:** Any template or snippet reading `.metafields.<namespace>.<key>` on a `json`-type metafield — commonly size charts, spec tables, variant maps, bundle configs, and app-owned config blobs
**What to find:** JSON metafields whose stored value approaches or exceeds **128KB**

**The citable limit:**
> "When using API version 2026-04 or later, JSON type metafield writes will be limited to 128KB."
> — [JSON metafield values limited to 128KB](https://shopify.dev/changelog/reduced-metafield-value-sizes), published **19 February 2026**, flagged **Breaking API Change / Action required**

Confirmed on the [Metafield limits](https://shopify.dev/docs/apps/build/metafields/metafield-limits) reference:

| Metafield type | Size limit |
|---|---|
| `json` | **128KB** |
| most other types | 64KB (65,536 bytes) |
| `id` | 2KB |
| `url` | 2KB |
| lists | max 128 items (metaobject references: 1024) |

**Three details that decide whether this is Critical or merely a warning:**

1. **Grandfathering.** Apps using JSON fields **before 1 April 2026** are grandfathered at the old **2MB** limit. Existing oversized values remain **readable by all API versions, including future ones.** So a store can be sitting on a 900KB metafield that still renders fine today — and breaks the first time anything tries to *write* it on 2026-04+.
2. **The cap was revised.** Shopify initially announced **16KB**, then raised it to 128KB after developer feedback. If a theme or app was hardened against the 16KB figure, that work was against a number that no longer applies.
3. **Shopify Functions cut off far lower.** Function input queries **do not return metafield values larger than 10,000 bytes** — the value is still stored and the Admin API still returns it, but *the function receives `null`*. A discount or delivery function reading a large JSON metafield fails silently, with no error anywhere.

**Flag if:**
- **Critical** — a `json` metafield is over 128KB **and** anything writes to it (an app sync, a CSV import, an admin save). The next write fails.
- **Critical** — a Shopify Function reads a metafield over 10,000 bytes. It is already receiving `null`.
- **High** — a `json` metafield is over 128KB, currently read-only and grandfathered. Not broken yet; one migration away from breaking.
- **Medium** — a `json` metafield is over ~64KB and growing with catalogue size.

**Why it matters beyond the API error —** Shopify's stated reason for the cap is storefront performance:
> "Large JSON metafield negatively impact storefront performance—particularly when multiple large values are loaded together, which can result in tens of megabytes of data being fetched for a single page."

A collection page rendering 24 products that each carry a 128KB JSON metafield pulls **~3MB of metafield data** before a single image loads.

**How to check the actual size:**
```graphql
# GraphQL Admin API — inspect stored size before assuming it is fine
{
  products(first: 50) {
    edges {
      node {
        handle
        metafield(namespace: "custom", key: "spec_table") {
          type
          value
        }
      }
    }
  }
}
```
Measure `value` in **bytes, not characters** — multi-byte UTF-8 (curly quotes, accents, emoji) makes byte length exceed string length.

**Fix — stop loading the whole blob to render part of it:**
```liquid
{% comment %} WRONG — parses the entire JSON metafield on every product card {% endcomment %}
{%- assign specs = product.metafields.custom.spec_table.value -%}
{{ specs.rows[0].label }}
```
```liquid
{% comment %}
  RIGHT — split one oversized blob into targeted metafields, or move to a
  metaobject and reference only the entry needed.
{% endcomment %}
{%- assign summary = product.metafields.custom.spec_summary.value -%}
{%- if summary != blank -%}
  <dl class="spec-summary">
    {%- for row in summary -%}
      <dt>{{ row.label }}</dt><dd>{{ row.value }}</dd>
    {%- endfor -%}
  </dl>
{%- endif -%}

{% comment %} Full detail loads only on the product page, not on cards {% endcomment %}
{%- if template contains 'product' -%}
  {%- assign detail = product.metafields.custom.spec_detail.value -%}
  ...
{%- endif -%}
```

**Migration options, in order of preference:**
1. **Split by access pattern** — a small metafield for what cards need, a larger one for the detail page. Usually removes the problem outright.
2. **Move to metaobjects** — structured entries referenced individually rather than one serialized blob. Lists of metaobject references allow up to 1024 items.
3. **Request an exception** — Shopify grants >128KB case by case for genuine use cases. This is a last resort, not a first move.

**Do not flag** small `json` metafields, and do not flag a large one purely on type. Check the measured byte size. A `json` metafield is the right tool for structured data — the cap is about size, not about the type.

---

## High (−5 each)

### H1: Parser-blocking script in a section or snippet
**By:** scanner. Same rule as `C1`, outside `<head>`. Scripts after the main content in the layout are left out, because nothing below them is waiting.

### H3: First image on the page has no priority hint
**By:** scanner. Reads the first section in `templates/index.json` and `product.json`, then looks for `fetchpriority` or a preload anywhere it renders.

### H4: Heavy CSS loaded on every page
**By:** scanner. Adds up the compressed size of the stylesheets the layout always loads. Flags over 50KB. **That limit is this audit's own.** For scale, Dawn's `base.css` is about 14KB compressed.

### H5: Drawer or modal without a focus trap
**By:** you. Open the cart drawer, menu and quick view, then press Tab. Focus must stay inside, Escape must close it, and focus must return to the button. In code, look for `trapFocus`, `showModal()` or `inert`.

### H7: App block loads heavy, undeferred JavaScript
**By:** you, from the network panel.

### H8: First image on the page is lazy-loaded
**By:** scanner. The first full-size image in the first section has a fixed `loading="lazy"`. Images requested narrower than 300px are treated as thumbnails.

---

## Medium (−2 each)

### M1: Same metafield read three or more times in one file
**By:** scanner. Assign it once and reuse the variable.

### M3: Hardcoded colours in inline styles
**By:** you. Flag only where a merchant would expect a theme setting.

### M6: Search with no results is a dead end
**By:** you. The empty state should offer products, collections or another search.

### M7: Password page does not match the brand
**By:** you. Skip it for stores that are already open.

### M8: Deprecated Liquid filters or the include tag
**By:** scanner. `img_url`, `img_tag`, `product_img_url`, `collection_img_url`, `article_img_url`, `hex_to_rgba`, `currency_selector` and `{% include %}`.
**Get this right:** `img_url` still works, and the CDN still serves AVIF and WebP for it. Never tell a merchant their images are stuck on JPEG, or that the filter is about to be switched off. Shopify gives no removal date.

### M9: JavaScript lazy-loading library hides images
**By:** scanner. The real address sits in `data-src`, so the browser cannot find the image until JavaScript runs.

---

## Low (−1 each)

### L1: `console.log` left in theme JavaScript
**By:** scanner. Skips minified and vendor files.

### L2: Commented-out HTML sent to every visitor
**By:** scanner. HTML comments of four or more lines that contain tags. Liquid comments never reach the browser, so they do not count.

### L4: Brand colours repeated as hex instead of CSS variables
**By:** you.

### L5: Bare 404 page
**By:** you. It should offer search and a way back to shopping.

### L6: Footer missing basic trust elements
**By:** you. Payment icons, policies and contact details.
