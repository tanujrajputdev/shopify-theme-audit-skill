# Shopify theme audit

**Theme:** Unknown theme (Legacy (1.0): Liquid templates only, 37 Liquid files)  
**Date:** 2026-12-29  
**Scored from:** theme files  
**Score:** 41/100, grade D (technical 43, search 98)

## Fix first

| # | Check | Severity | Places | Effort |
|---|---|---|---|---|
| 1 | C1: Parser-blocking script in &lt;head> | critical | 2 | 5 min |
| 2 | C5: No working skip-to-content link | critical | 1 | 5 min |
| 3 | APP-C1: Third-party script blocks parsing in &lt;head> | critical | 1 | 15 min |
| 4 | C3: Images in a loop without lazy loading | critical | 2 | 15 min |
| 5 | C6: Images without width and height | critical | 6 | 15 min |
| 6 | H1: Parser-blocking script in a section or snippet | high | 1 | 5 min |
| 7 | M8: Deprecated Liquid filters or the include tag | medium | 57 | 1 hour |
| 8 | M5: Breadcrumbs without BreadcrumbList data | medium | 1 | 15 min |

## Critical

### C1: Parser-blocking script in &lt;head> (−10)

- **layout/theme.liquid:38** Nothing below this renders until the script has downloaded and run. `{{ 'modernizr.min.js' | asset_url | script_tag }}`
- **layout/theme.liquid:44** Nothing below this renders until the script has downloaded and run. `{{ 'shopify_common.js' | shopify_asset_url | script_tag }}`

### C3: Images in a loop without lazy loading (−10)

- **templates/collection.list.liquid:94** Every image in this loop downloads on page load, seen or not. `<img src="{{ product.featured_image.src | img_url: 'medium' }}" alt="{{ product.featured_image.alt | escape }}" class="grid__image">`
- **templates/product.liquid:40** Every image in this loop downloads on page load, seen or not. `<img src="{{ image.src | img_url: 'compact' }}" alt="{{ image.alt | escape }}">`

### C5: No working skip-to-content link (−10)

- **layout/theme.liquid:52** Keyboard users must tab through the whole menu on every page. `<body id="{{ page_title | handle }}" class="{% if customer %}customer-logged-in {% endif %}template-{{ template | replace: '.', ' ' | truncatewords: 1, '' | han`

### C6: Images without width and height (−10)

- **layout/theme.liquid:166** The browser cannot reserve space, so content jumps when the image arrives. `<img src="{{ 'logo.png' | asset_url }}" alt="{{ shop.name }}" itemprop="logo">`
- **templates/cart.liquid:30** The browser cannot reserve space, so content jumps when the image arrives. `<img src="{{ item | img_url: 'medium' }}" alt="{{ item.title | escape }}">`
- **templates/collection.list.liquid:94** The browser cannot reserve space, so content jumps when the image arrives. `<img src="{{ product.featured_image.src | img_url: 'medium' }}" alt="{{ product.featured_image.alt | escape }}" class="grid__image">`
- **templates/product.liquid:28** The browser cannot reserve space, so content jumps when the image arrives. `<img src="{{ featured_image | img_url: 'large' }}" alt="{{ featured_image.alt | escape }}" id="ProductPhotoImg">`
- **templates/product.liquid:40** The browser cannot reserve space, so content jumps when the image arrives. `<img src="{{ image.src | img_url: 'compact' }}" alt="{{ image.alt | escape }}">`
- …and 1 more. The JSON output lists them all.

### APP-C1: Third-party script blocks parsing in &lt;head> (−10)

- **layout/theme.liquid:37** Nothing below this renders until ajax.googleapis.com has downloaded and run. `{{ '//ajax.googleapis.com/ajax/libs/jquery/1.12.4/jquery.min.js' | script_tag }}`

## High

### H1: Parser-blocking script in a section or snippet (−5)

- **templates/product.liquid:160** The browser stops reading the page here until the script has run. `{{ 'option_selection.js' | shopify_asset_url | script_tag }}`

## Medium

### M8: Deprecated Liquid filters or the include tag (−2)

- **layout/theme.liquid:25** Replace include with render, and pass in the variables the snippet needs. `{% include 'social-meta-tags' %}`
- **layout/theme.liquid:35** Replace include with render, and pass in the variables the snippet needs. `{% include 'oldIE-js' %}`
- **layout/theme.liquid:67** Replace include with render, and pass in the variables the snippet needs. `{% include 'search-bar' %}`
- **layout/theme.liquid:217** Replace include with render, and pass in the variables the snippet needs. `{% include 'search-bar' %}`
- **layout/theme.liquid:416** Replace include with render, and pass in the variables the snippet needs. `{% include 'ajax-cart-template' %}`
- …and 52 more. The JSON output lists them all.

### M5: Breadcrumbs without BreadcrumbList data (−2)

- **snippets/breadcrumb.liquid:6** Breadcrumbs are visible but not marked up. `<nav class="breadcrumb" role="navigation" aria-label="breadcrumbs">`

## Shopify's own linter (not scored)

Theme Check: 14 errors, 49 warnings, plus 75 already covered above.

- **assets/timber.scss.liquid:1976** LiquidHTMLSyntaxError: Attempting to end parsing before HtmlElement 'a' was closed
- **layout/theme.liquid:12** MissingAsset: 'assets/favicon.png' does not exist
- **layout/theme.liquid:166** MissingAsset: 'assets/logo.png' does not exist
- **templates/gift_card.liquid:16** MissingAsset: 'assets/favicon.png' does not exist
- **templates/gift_card.liquid:43** MissingAsset: 'assets/logo.png' does not exist
- **config/settings_schema.json:2** ValidJSON: Missing property "theme_support_email".
- **config/settings_schema.json:2** ValidJSON: Missing property "theme_name".
- **config/settings_schema.json:2** ValidJSON: Missing property "theme_author".
- **config/settings_schema.json:2** ValidJSON: Missing property "theme_version".
- **config/settings_schema.json:2** ValidJSON: Missing property "theme_documentation_url".
