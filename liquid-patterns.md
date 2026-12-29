# Liquid patterns

General patterns that are not tied to one check. Fixes for a specific check ID are in `before-after.md`.

---

## METAFIELD-01: Reading a metafield that may be empty

Liquid prints nothing for a missing metafield. It does not raise an error. The problem is the label left behind with no value.

**INCORRECT: prints "Material:" on products without one**
```liquid
<p>Material: {{ product.metafields.custom.material.value }}</p>
```

**CORRECT**
```liquid
{%- assign material = product.metafields.custom.material.value -%}
{%- if material != blank -%}
  <p>Material: {{ material }}</p>
{%- endif -%}
```

---

## METAFIELD-02: Accessing JSON metafield values

**INCORRECT — treating JSON metafield as plain string**
```liquid
{{ product.metafields.custom.size_chart.value }}
```

**CORRECT — parse JSON and iterate**
```liquid
{% assign size_chart = product.metafields.custom.size_chart.value %}
{% if size_chart != blank %}
  <table>
    {% for row in size_chart %}
      <tr>
        <td>{{ row.size }}</td>
        <td>{{ row.chest }}</td>
        <td>{{ row.waist }}</td>
      </tr>
    {% endfor %}
  </table>
{% endif %}
```

---

## METAFIELD-03: Accessing list metafields

**INCORRECT — accessing list metafield as single value**
```liquid
{{ product.metafields.custom.features.value }}
```

**CORRECT — list metafields return an array**
```liquid
{% assign features = product.metafields.custom.features.value %}
{% if features != blank %}
  <ul>
    {% for feature in features %}
      <li>{{ feature }}</li>
    {% endfor %}
  </ul>
{% endif %}
```

---

## SECTION-01: Section schema best practices

**INCORRECT — missing type and name, settings have no defaults**
```json
{
  "settings": [
    {
      "id": "heading",
      "type": "text"
    }
  ]
}
```

**CORRECT — full schema with name, type, label, defaults, and info**
```json
{
  "name": "Featured Collection",
  "class": "section-featured-collection",
  "settings": [
    {
      "type": "text",
      "id": "heading",
      "label": "Heading",
      "default": "Featured products",
      "info": "Displayed above the product grid"
    },
    {
      "type": "collection",
      "id": "collection",
      "label": "Collection"
    },
    {
      "type": "range",
      "id": "products_to_show",
      "label": "Number of products",
      "min": 2,
      "max": 12,
      "step": 2,
      "default": 4
    }
  ],
  "presets": [
    {
      "name": "Featured Collection"
    }
  ]
}
```

---

## SCRIPT-02: Passing Liquid values to JavaScript

**INCORRECT: a quote in the title breaks the script**
```liquid
<script>
  var productTitle = "{{ product.title }}";
</script>
```

**CORRECT: in a script, `json` adds the quotes and escapes the value**
```liquid
<script>
  const productTitle = {{ product.title | json }};
</script>
```

**CORRECT: in an attribute, use `escape`. Do not use `json`, because its quotes end the attribute early**
```liquid
<div data-product-id="{{ product.id }}" data-product-title="{{ product.title | escape }}"></div>
```

---

## ACCESSIBILITY-02: Icon buttons without visible text

**INCORRECT — icon button with no accessible label**
```liquid
<button class="cart-icon-button">
  {% render 'icon-cart' %}
</button>
```

**CORRECT — icon button with aria-label**
```liquid
<button
  class="cart-icon-button"
  aria-label="{{ 'sections.header.cart' | t }}"
  aria-expanded="false"
  aria-controls="cart-drawer">
  {% render 'icon-cart' %}
  <span class="visually-hidden">{{ 'sections.header.cart' | t }}</span>
</button>
```

---

## MONEY-01: Formatting money

**CORRECT: for people**
```liquid
{{ product.price | money }}
{{ product.price | money_with_currency }}
```

**CORRECT: for code and structured data, print a plain number.** `money_without_currency` follows the store's format, so it can print `1,299.00` or `1.299,00`.
```liquid
{{ product.price | divided_by: 100.0 }}
```
