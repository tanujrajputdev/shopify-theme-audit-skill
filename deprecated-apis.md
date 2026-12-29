# Deprecated Shopify Liquid

Checked on 29 December 2026 against Shopify's own machine-readable reference, [theme-liquid-docs](https://github.com/Shopify/theme-liquid-docs). If something is not listed here, check there before you call it deprecated.

Deprecated means "replace when you are working nearby". It does not mean "broken". Shopify gives no removal dates for these.

## Filters

| Deprecated | Use |
|---|---|
| `img_url`, `product_img_url`, `collection_img_url`, `article_img_url` | `image_url` |
| `img_tag` | `image_tag` |
| `hex_to_rgba` | `color_to_rgb` or `color_modify` |
| `currency_selector` | The localization form |

## Tags

| Deprecated | Use |
|---|---|
| `{% include %}` | `{% render %}`, passing in each variable the snippet needs |

## Objects and properties

| Deprecated | Use |
|---|---|
| `line_item.price`, `line_item.line_price` | `line_item.final_price`, `line_item.final_line_price` |
| `line_item.total_discount` | `line_item.line_level_total_discount` |
| `cart.discounts` | `cart.discount_applications` |
| `line_item.discounts` | `line_item.discount_allocations` |
| `variant.option1`, `option2`, `option3` | `variant.options` |
| `shop.enabled_locales` | `shop.published_locales` |
| `shop.locale` | `request.locale` |
| `shop.metaobjects` | `metaobjects` |

The scanner checks filters and tags. Look for the properties by hand when you review cart and product code.

## Often called deprecated, but not

- **`linklists`** is the correct object for menus. `link_lists` does not exist. Versions before 2.5 had these the wrong way round.
- **`all_products['handle']`** works, up to 20 different handles per page.
- **`{% section 'header' %}`** in a layout is still valid. Section groups (`{% sections 'header-group' %}`) let merchants add sections there, which is a better reason to move.

## Which architecture is it?

| Signs | Architecture |
|---|---|
| `templates/*.json` | Online Store 2.0 |
| `templates/*.json` and a `blocks/` folder | Online Store 2.0 with theme blocks |
| `.liquid` templates that use `{% block %}` tags | The newer Liquid format, as in Shopify's Skeleton theme |
| `.liquid` templates only, no `{% block %}` tags | Legacy 1.0 |

Do not call a theme legacy just because its templates are `.liquid` files.
