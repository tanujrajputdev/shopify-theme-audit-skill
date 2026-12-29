# SEO, AEO, and GEO Audit Checklist

This file extends the main audit with checks for traditional SEO (Google, Bing), Answer Engine Optimization (AEO — ChatGPT, Claude, Perplexity, Gemini answers), and Generative Engine Optimization (GEO — being cited by AI Overviews and LLM-powered search).

Use this alongside `audit-checklist.md`. Severity works the same way: Critical (−10), High (−5), Medium (−2), Low (−1). Checks marked **By: scanner** are found by `scripts/audit.mjs` and scored. Everything else needs your judgement and is reported without a score.

---

## Why this matters for Shopify in 2026

Search has split into three layers:

1. **Classic SEO** — Google, Bing, DuckDuckGo. Still drives the majority of ecommerce traffic.
2. **AEO** — ChatGPT, Claude, Perplexity, Gemini direct answers. A growing share of product research now happens here. The user never sees a results page.
3. **GEO** — AI Overviews on Google, Bing Copilot, and LLM-powered shopping assistants. The store either gets cited or it does not exist to the buyer.

**Above all three sits retrieval.** An answer engine can only cite a page it retrieved, and it can only retrieve a page that sits in an index it queries and is reachable by the bot that fetches it. Schema, headings, and quotable copy are *tie-breakers among candidates that were already retrieved* — they do nothing for a page that was never a candidate in the first place.

Audit in that order: retrieval eligibility (`R-` checks) first, then page-level quotability (`AEO-` / `GEO-`). Perfect structured data behind a blocked crawler is invisible in practice.

---

## What changed in August 2026 — read this before running an AEO audit

Two measured changes to ChatGPT Search landed in one week, and they move where the leverage sits.

The figures below were measured by Promptwatch, not published by OpenAI, and were reported by [Search Engine Journal](https://www.searchenginejournal.com/why-reddits-chatgpt-citation-drop-isnt-fully-explained/586479/) and [Semrush](https://www.semrush.com/blog/reddits-citations-in-chatgpt-fall/).

### 1. ChatGPT started using the `site:` operator at scale (August 8, 2026)

Fanout queries — the background searches ChatGPT runs while composing an answer — scoped to a single domain via `site:` jumped from **0.37% to 16.8%** of all fanout queries in a single day, roughly a 46× increase. At the same time, fanouts per response nearly doubled, from **~1.08 to ~1.83**. The site:-scoped searches are *additive*, layered on top of the generic ones rather than replacing them.

Mechanically: ChatGPT increasingly decides *which domain* is likely to hold the answer, then searches inside that domain for it. Retrieval now has a two-stage shape — entity selection, then on-domain lookup.

For a Shopify store that shifts the target in three concrete ways:

- **Entity recognition precedes page optimization.** If the model never thinks to run `site:yourstore.com`, no amount of schema on the page matters.
- **The answer must live on your own domain and be findable there.** A `site:yourstore.com return policy` fanout that finds nothing is a silent loss — no error, no fallback, just no citation.
- **Domain coverage breadth now outranks single-page polish.** A missing sizing page, materials page, or shipping page is a directly exploitable gap in a way it was not when retrieval was open-web only.

### 2. Reddit's ChatGPT citation share collapsed (August 14, 2026)

Reddit held a steady **3.83%** share of ChatGPT Search citations from July 18 through August 7, then averaged **0.52%** across August 14–17 — an **86.4%** relative drop.

**Treat the cause as unresolved.** It is tempting to pin this on the August 8 `site:` change, and that link is widely repeated, but the evidence does not support it cleanly:

- The decline came in two phases — a modest dip around August 8, then the sharp collapse on August 14, six days later. The `site:` change does not account for the second, larger drop.
- Promptwatch, the source of the measurement, states it cannot yet rule out a data-collection issue on its own end.
- OpenAI has not commented.
- There is precedent for a measurement artifact: a similar Reddit citation collapse in September 2025 was plausibly attributed to Google removing the `num=100` parameter — a change in the *measurement tooling's* visibility, not in the answer engine's behavior.
- Google's AI Overviews and AI Mode show a slower, far shallower Reddit decline, so whatever happened is OpenAI-specific rather than an industry-wide devaluation of forum content.

**Do not audit against "Reddit is dead."** That claim may not survive revision, and a checklist built on it would be wrong twice. Audit against the durable lesson underneath it, which holds either way:

> A store whose AI visibility depends on third-party UGC it does not control is exposed to overnight, unannounced, unexplained platform changes.

The hedge is first-party content on an owned domain — which is also precisely what the `site:` fanout change rewards. Both August events point the same direction even though only one of them has a confirmed mechanism. That convergence is why the `R-` checks below are worth running regardless of how the Reddit story resolves.

---

## SEO — CRITICAL SEVERITY (−10 each)

### S-C1: Missing or duplicate `<title>` tag
**Where to look:** `layout/theme.liquid` `<head>`
**What to find:** A single `<title>` element using the `page_title` global, with `shop.name` as fallback
**Flag if:** No `<title>` exists, multiple `<title>` tags present, or hardcoded title that does not vary per page

### S-C2: Missing meta description
**Where to look:** `layout/theme.liquid` `<head>`
**What to find:** `<meta name="description" content="...">` using `page_description` with sensible fallbacks
**Flag if:** No meta description tag, or content is empty on most pages

### S-C3: Missing or hardcoded canonical
**By:** scanner. **Correct:** `<link rel="canonical" href="{{ canonical_url }}">`, unchanged on every page.
**Flag if:** there is no canonical, or its address is typed in.

### H6 (High): Paginated pages canonicalise to page 1
**By:** scanner. `canonical_url` keeps `?page=2`, and that is what Google asks for: "give each page its own canonical URL" ([source](https://developers.google.com/search/docs/specialty/ecommerce/pagination-and-incremental-page-loading)). Flag themes that point pages 2 and up at page 1.
**Versions before 2.5 had this backwards.** A store that applied the old fix should undo it.

### S-C4: No XML sitemap reference
**Where to look:** `layout/theme.liquid`
**What to find:** Shopify auto-generates `/sitemap.xml`. Confirm robots.txt is not blocking it (check via `robots.txt.liquid` if customized).
**Flag if:** A custom `templates/robots.txt.liquid` exists and blocks `Sitemap: ` directive or disallows `/sitemap.xml`

### S-C5: Product pages missing `Product` data
**By:** scanner. JSON-LD, microdata and `{{ product | structured_data }}` all count.

### S-C6: Structured data is not valid JSON
**By:** scanner, with `--url`. One stray comma or quote and search engines ignore the whole block.

---

## SEO — HIGH SEVERITY (−5 each)

### S-H1: Multiple `<h1>` tags on a single page
**Where to look:** `sections/main-product.liquid`, `sections/main-collection-banner.liquid`, `sections/header.liquid`
**What to find:** More than one `<h1>` rendered on a page
**Flag if:** Header logo is wrapped in `<h1>` while page also has a content `<h1>`
**Why it matters:** Confuses search engines about the page's primary topic. Header logos should be `<div>` or `<p>` with brand styling, not `<h1>`.

### S-H2: No heading hierarchy
**Where to look:** Section files
**What to find:** Headings that skip levels (h1 → h4) or use heading tags for visual styling
**Flag if:** Any page has `<h3>` or `<h4>` without a parent `<h2>`, or `<h2>` without an `<h1>`

### S-H3: Open Graph tags missing or incomplete
**Where to look:** `layout/theme.liquid` `<head>`, often delegated to `snippets/social-meta-tags.liquid`
**What to find:** `og:title`, `og:description`, `og:image`, `og:url`, `og:type`
**Flag if:** Any of these are missing on product or collection pages

### S-L1 (Low): No `twitter:card` tag
**By:** scanner. X uses the Open Graph title, description and image, so `twitter:card` is the only extra tag that matters.

### S-H5: Image alt text missing or generic
**Where to look:** All `<img>` tags
**What to find:** Descriptive alt text that includes product name or context, not "image" or "photo"
**Flag if:** Alt text is empty on content images, equals the file name, or is generic ("product image")
**Why it matters:** Alt text feeds Google Images AND is read by LLMs to understand the page

### S-M7 (Medium): Hand-written hreflang duplicates Shopify's own
**By:** scanner. Shopify prints hreflang for every market and language through `content_for_header` ([source](https://shopify.dev/docs/storefronts/themes/markets/multiple-currencies-languages)). Theme-made tags duplicate it, and often disagree with it.
**Do not flag** a theme for having no hreflang. Versions before 2.5 did, and their suggested code built wrong addresses.

---

## SEO — MEDIUM SEVERITY (−2 each)

### S-M1: Title tag length out of range
**By:** scanner, with `--url`. Listed for review, not scored. Flags titles under 15 or over 65 characters. Those limits are this audit's own; Google cuts titles by width, not by character count.

### S-M2: Meta description length out of range
**By:** scanner, with `--url`. Listed for review, not scored. Flags descriptions under 50 or over 170 characters. Those limits are this audit's own.

### S-M3: URL handles include stop words or are over-long
**Where to look:** Product and collection handles
**Flag if:** Handles include "and", "the", "of" repeatedly, or are over 60 characters

### S-M4: Internal linking weak from product pages
**Where to look:** `sections/main-product.liquid`, related products area
**Flag if:** Product pages have no links to collections, related products, or category breadcrumbs

### S-M5: Robots meta tag missing on noindex-worthy pages
**Where to look:** `layout/theme.liquid`, `templates/search.liquid`, `templates/customers/*.liquid`
**Flag if:** Customer account pages, internal search results, or cart page are indexable

### S-M6: Header logo using `<img>` without semantic markup
**Flag if:** Logo `<img>` is not inside a link to `/` with proper alt text equal to `shop.name`

---

## RETRIEVAL — ELIGIBILITY TO BE CITED AT ALL

Run this tier first. Every AEO and GEO check below is a tie-breaker among pages that were already retrieved; these checks decide whether the page is a candidate.

Some items here are **store-level, not theme-level**. Flag them anyway, and label them `[merchant action]` in the report so the merchant knows it is not a code fix. An audit that stays silent about a blocking store-level problem because it is out of theme scope is not doing its job.

### R-C1 (Critical): AI search crawler blocked in robots.txt
**By:** scanner. It works out the rules the way a crawler does, so trust it over a text search.
**Flag if:** `OAI-SearchBot`, `Claude-SearchBot` or `PerplexityBot` cannot fetch a product page.
**Do not flag:** a file that never names these bots. They then follow the `*` group, and Shopify's default allows product pages. Versions before 2.5 treated "not mentioned" as "blocked", which was a false Critical.

Each provider runs separate crawlers, and blocking one does not block the others:

| Bot | Operator | Job | Blocking it costs |
|---|---|---|---|
| `OAI-SearchBot` | OpenAI | ChatGPT search | **ChatGPT citations** |
| `Claude-SearchBot` | Anthropic | Claude search | **Claude citations** |
| `PerplexityBot` | Perplexity | Perplexity search | **Perplexity citations** |
| `ChatGPT-User`, `Claude-User` | OpenAI, Anthropic | Fetch a page when a user asks | Live lookups |
| `GPTBot`, `ClaudeBot`, `CCBot` | OpenAI, Anthropic, Common Crawl | Training data | Training use **only** |
| `Google-Extended` | Google | Gemini training and grounding outside Search | **Nothing in Google Search** |

- **Name the bot and what it controls.** "Blocked from AI crawlers" is not a finding.
- Blocking `GPTBot` does not remove a store from ChatGPT's answers. The same goes for `ClaudeBot` and Claude.
- `Google-Extended` does not control AI Overviews. Google handles that in Search Console ([source](https://developers.google.com/crawling/docs/google-extended)). Versions before 2.5 said otherwise.
- Allowing search bots and blocking training bots is a sound choice. Do not flag it. The reverse is almost always a mistake.
- Anthropic says `Claude-User` obeys robots.txt. It may not apply to `ChatGPT-User` or `Perplexity-User`, so do not promise a merchant it will.

### R-C2 (Critical): Domain cannot answer its own site:-scoped questions
**Where to look:** `templates/`, `pages/`, store navigation — the set of pages that exist at all
**What to find:** A dedicated, crawlable, text-based page for each question a buyer asks before purchase
**How to check:** Enumerate the fanouts a model would plausibly run against this store and confirm a page exists to satisfy each:

| Likely fanout | Page that must exist |
|---|---|
| `site:store.com shipping` | Shipping policy with times, regions, costs as text |
| `site:store.com returns` | Returns/refunds policy with the window stated numerically |
| `site:store.com size guide` | Sizing page with measurements in a table, not an image |
| `site:store.com materials` | Materials/care page, or per-product metafield rendered as text |
| `site:store.com warranty` | Warranty terms |
| `site:store.com about` | Brand/about page with substantive prose |
| `site:store.com <product> review` | On-domain reviews rendered in HTML |

**Flag if:** Any of these has no page, is a PDF, is an image, is inside an accordion that only renders on click, or exists only as an app-injected widget
**Why it matters:** This is the check the August 8 change created. Before, a gap here meant the model fell back to the open web — possibly to a forum thread about you. Now the scoped search simply returns nothing and the citation goes to a competitor whose domain could answer.
**Severity guidance:** Missing shipping, returns, or sizing → Critical. Missing warranty, materials, or about → High.

### R-C3 (Critical): AI visibility depends on off-domain UGC
**Where to look:** Where the store's trust and detail content actually lives
**What to find:** Reviews, comparisons, sizing advice, and use-case content present as first-party HTML on the store's own domain
**Flag if:** The substantive buying information about this product exists mainly on Reddit, YouTube, TikTok, marketplace listings, or a review app's hosted subdomain rather than the store's domain
**Specifically flag:** Review apps that render only into a JS widget or an iframe on a third-party domain — the content is not on your domain for a site:-scoped search to find, and it is not in the HTML for a non-JS-executing crawler to read
**Why it matters:** August 2026 demonstrated that a platform can revalue an entire content source overnight, without announcement or explanation, and that even the analysts measuring it cannot always say why. Any AI-visibility strategy resting on a surface the merchant does not own carries that risk permanently. First-party content on an owned domain is the only position that is not revocable by someone else's config change.
**Fix direction:** Bring the substance on-domain — reviews rendered server-side into HTML, comparison content as real pages, sizing and materials as text. Off-domain presence is fine as *reinforcement*; it is dangerous as the *foundation*.

### R-H1 (High): Store not verifiably present in the Bing index `[merchant action]`
**What to find:** The store's key templates indexed in Bing (verify via Bing Webmaster Tools, or spot-check `site:` queries on Bing)
**Flag if:** Product and policy pages are absent from Bing while present in Google
**Why it matters:** ChatGPT Search retrieval runs on a blended stack — Bing's index plus OpenAI's own `OAI-SearchBot` crawl. Bing coverage is not the whole story, but a page missing from Bing loses one of the two main paths into a ChatGPT answer, and Bing indexation is the half a merchant can directly influence. Google rankings do not substitute.
**Note:** This is a store-level action (submit sitemap to Bing Webmaster Tools), not a theme fix. Report it as `[merchant action]`.

### R-H2 (High): Answer content requires JavaScript to appear
**Where to look:** Any content that satisfies an `R-C2` row — policies, specs, sizing, reviews
**Flag if:** The content is injected client-side, lives in an accordion whose panel is empty until clicked, or is loaded from a third-party script
**Why it matters:** Retrieval crawlers largely do not execute JavaScript. Content that a human sees and a crawler does not is content that cannot be cited. Since August 8 it also blocks *scoped* retrieval, not only general crawling.
**How to verify:** View source (not inspector) and search for the text. If it is absent from the raw HTML, it is invisible to retrieval.

---

## AEO — ANSWER ENGINE OPTIMIZATION

AEO optimizes the page for being quoted verbatim by ChatGPT, Claude, Perplexity, and Gemini when users ask product research questions. The mechanic is different from SEO: the model needs short, factual, well-attributed statements it can pull as a citation.

### AEO-C2 (Critical): No clear, factual product summary block
**Where to look:** `sections/main-product.liquid`, top of product description
**What to find:** A short factual block (1–3 sentences) stating what the product is, who it is for, and the primary benefit — without marketing fluff
**Flag if:** Product description opens with promotional language ("Introducing the most...", "Get ready to...") rather than a definition LLMs can quote
**Why it matters:** LLMs prefer dictionary-style opening sentences. A product page that opens "The Aurora Backpack is a 22-liter waterproof commuter bag designed for cyclists." is far more quotable than "Discover the bag of your dreams."

### AEO-H1 (High): Missing structured product specifications
**Where to look:** Product templates, metafield-rendering snippets
**What to find:** A specifications section using `<dl><dt><dd>` semantic markup, OR a clear table, OR metafields surfaced as `additionalProperty` in Product schema
**Flag if:** Product specs (dimensions, materials, weight, capacity) are buried in prose paragraphs

### AEO-H4 (High): Articles have no Article structured data
**By:** scanner. `{{ article | structured_data }}` covers author, dates and publisher in one line.

### AEO-M1 (Medium): No `dateModified` on content pages
**Where to look:** Blog and article templates
**Flag if:** Article schema includes `datePublished` but not `dateModified` — freshness signals matter for both Google and AI citation choice

### AEO-M2 (Medium): Reviews not exposed as `Review` schema
**Where to look:** Product page, reviews section
**Flag if:** Reviews are rendered visually but only `aggregateRating` (not individual `Review` entries) is in schema
**Why it matters:** Individual reviews are quotable by LLMs as social proof

### AEO-M3 (Medium): Product page lacks comparison content
**Where to look:** Product description, "compare" snippet
**Flag if:** No comparison to alternatives, no "best for" framing, no use-case differentiation
**Why it matters:** When a buyer asks Claude or ChatGPT "should I get X or Y", pages with explicit comparison content get cited

### AEO-L1 (Low): No table of contents on long articles
**Flag if:** Articles over 1500 words have no jump links or TOC — both reduces AI parseability and hurts user experience

---

## GEO — GENERATIVE ENGINE OPTIMIZATION

GEO is about being included when an LLM-powered surface (Google AI Overviews, Bing Copilot, ChatGPT search, Perplexity) generates a shopping answer. The page needs to be crawlable, parseable, and trustable by the model's retriever.

### GEO-H1 (High): No Organization structured data
**By:** scanner. Name, address, logo and `sameAs` links to the brand's social profiles, on the homepage. It tells search engines which brand this is.

### M5 (Medium): Breadcrumbs without BreadcrumbList data
**By:** scanner. Flag only when breadcrumbs are visible but not marked up.

### GEO-H4 (High): Brand description thin or only in image form
**Where to look:** Homepage, `/pages/about`
**Flag if:** The "about" page is mostly imagery with little crawlable text describing what the brand sells, where it ships, founding story, materials
**Why it matters:** When an LLM is asked "tell me about [brand]", it needs text to quote. Image-only "about" pages produce empty or hallucinated answers.

### GEO-M1 (Medium): No shipping or returns details in Product data
**By:** you. **[merchant action]** Set both in Google Merchant Center or Search Console.
**Never write policy values into a theme yourself.** Free shipping or a 30-day window in structured data is a public claim, and only the merchant knows if it is true.

### GEO-M2 (Medium): No mention of materials, origin, or specifics in machine-readable form
**Flag if:** Product copy says "ethically made" but no `countryOfOrigin`, `material`, or sustainability fields are in schema or metafields

### GEO-M3 (Medium): Product image URLs do not include descriptive context
**Flag if:** Image filenames are `IMG_0234.jpg` rather than `aurora-22l-waterproof-backpack-navy.jpg`
**Why it matters:** Image URLs and alt text are how multimodal models understand product visuals

### GEO-L2 (Low): No structured contact information in footer
**Flag if:** Footer omits machine-readable address, phone, or contact link

---

## RETIRED CHECKS: do not flag these

| Check | Why it went |
|---|---|
| FAQ schema (`AEO-C1`) | Google removed FAQ rich results on 7 May 2026 and says its AI features need no special markup ([source](https://developers.google.com/search/updates)). A clear, visible FAQ is still worth having. |
| HowTo schema (`AEO-H2`) | Google retired HowTo rich results in September 2023. |
| Speakable (`AEO-L2`) | Limited to news publishers. |
| Missing hreflang (`S-H6`) | Shopify adds it. See `S-M7`. |
| `rel=next/prev` (`S-H7`) | Google does not use it. |
| `llms.txt` (`GEO-L3`) | Shopify serves `/llms.txt` and `/agents.md` on every store ([source](https://shopify.dev/docs/storefronts/themes/architecture/templates/agents-md-liquid)), and Google Search ignores both. If a theme has its own `agents.md.liquid`, check that it is still accurate, because it replaces Shopify's maintained version. |
| `GEO-C1`, `GEO-H2`, `GEO-H3`, `GEO-L1` | Duplicates of `R-C1`, `M5`, `R-H2` and `AEO-H4`. Each defect was being scored twice. |

---

## POSITIVE FINDINGS — Add to "What This Theme Does Well"

Note when any of the following is correctly implemented:
- Title and meta description templating that varies per page
- `canonical_url` used unchanged, so each paginated page is its own canonical
- Product schema using `{{ product | structured_data }}` or hand-rolled equivalent
- Organization schema with `sameAs` social profiles populated
- BreadcrumbList schema matching visible breadcrumb UI
- Open Graph and Twitter Card tags on every template
- AI search crawlers can reach product pages (`OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`)
- **A dedicated on-domain page exists for shipping, returns, sizing, and materials (satisfies site:-scoped fanouts)**
- **Reviews and specs rendered server-side into HTML rather than injected by a third-party widget**
- `dateModified` on article schema and visible "last updated" in UI
- Product description opens with a clear, definition-style factual sentence
- Specifications rendered as semantic `<dl>` and PropertyValue in schema
- Heading hierarchy is clean and single-H1 per page
