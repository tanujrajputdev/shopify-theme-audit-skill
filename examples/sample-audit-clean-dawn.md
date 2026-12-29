# Shopify theme audit

**Theme:** Dawn 16.2.0 (Online Store 2.0, 90 Liquid files)  
**Date:** 2026-12-29  
**Scored from:** theme files  
**Score:** 97/100, grade A (technical 97, search 100)

## Fix first

| # | Check | Severity | Places | Effort |
|---|---|---|---|---|
| 1 | L1: console.log left in theme JavaScript | low | 1 | 5 min |
| 2 | M1: Same metafield read three or more times in one file | medium | 3 | 15 min |

## Medium

### M1: Same metafield read three or more times in one file (−2)

- **sections/featured-product.liquid:421** product.metafields.reviews.rating is read 8 times in this file. Assign it once. `{%- if product.metafields.reviews.rating.value != blank -%}`
- **sections/main-product.liquid:500** product.metafields.reviews.rating is read 8 times in this file. Assign it once. `{%- if product.metafields.reviews.rating.value != blank -%}`
- **snippets/card-product.liquid:175** card_product.metafields.reviews.rating is read 8 times in this file. Assign it once. `{%- if show_rating and card_product.metafields.reviews.rating.value != blank -%}`

## Low

### L1: console.log left in theme JavaScript (−1)

- **assets/product-info.js:133** Debug output in production. `console.log('Fetch aborted by user');`

## Shopify's own linter (not scored)

Theme Check: 0 errors, 9 warnings.
