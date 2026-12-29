---
name: shopify-theme-audit
description: Audit a Shopify theme or live Shopify store for speed, accessibility, security, app bloat, SEO and AI search visibility, then fix the problems and prove they are fixed. A bundled scanner finds issues with exact file and line numbers and gives a repeatable score. Use when the user asks to audit, review or speed up a Shopify theme or its Liquid, find out why a store is slow, check for deprecated Liquid, check structured data, robots.txt or AI crawler access, list the apps a store runs, compare a theme before and after changes, or asks whether ChatGPT, Claude, Perplexity or Google can cite the store.
---

# Shopify Theme Audit

Start with the scanner. It takes about a second, needs Node 18 or later, and never writes to the theme. `SKILL_DIR` is the folder this file is in.

```bash
node "SKILL_DIR/scripts/audit.mjs" path/to/theme            # theme files
node "SKILL_DIR/scripts/audit.mjs" --url store.com          # live store, no files needed
node "SKILL_DIR/scripts/audit.mjs" path/to/theme --url store.com
```

Then read `SKILL_DIR/CLAUDE.md` and follow it. It covers checking the results, the checks a script cannot do, the report, and fixing.

**Do not read the reference files up front.** Print only what you need:

```bash
node "SKILL_DIR/scripts/audit.mjs" explain C3 S-C5          # what it means and how to fix it
node "SKILL_DIR/scripts/audit.mjs" list                     # every check, and who does it
```

The theme is the user's current folder unless they say otherwise.
