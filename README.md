# Shopify Theme Audit Skill for Claude Code

> Find what is wrong with a Shopify theme or a live store, fix it, and prove it is fixed. A bundled scanner gives exact files, line numbers and a score you can repeat. Claude checks the results, judges what a script cannot, and writes the fixes for your theme.

[![Version](https://img.shields.io/badge/version-2.5.0-blue.svg)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Works with Claude Code](https://img.shields.io/badge/Works%20with-Claude%20Code-orange)](https://claude.ai/code)
[![Shopify](https://img.shields.io/badge/Shopify-Online%20Store%202.0-96BF48)](https://shopify.dev)

---

> **🛠️ Want this done for you by the person who built the skill?**
> Quick Audit ₹4,999 (3 days) · Audit + Fix Sprint ₹74,999 (top 10 fixes shipped to a branch in 14 days) · Quarterly Retainer ₹29,999/mo.
> **→ [Book here](https://auditskill.tanujrajput.com/#service-tiers)** · branded PDF + Loom walkthrough · refund if I can't surface 10 actionable findings.

---

## Try it

Install it for every project on your machine:

```bash
git clone https://github.com/tanujrajputdev/shopify-theme-audit-skill.git ~/.claude/skills/shopify-theme-audit
```

Open your theme folder in Claude Code and ask:

```
Audit this theme and tell me what to fix first.
```

No theme files? Give it an address instead:

```
Audit mystore.com
```

You need Claude Code and Node 18 or later. There is nothing else to install. If you have the Shopify CLI, the audit also runs Shopify's own Theme Check.

**Upgrading from 2.4.1 or earlier?** Some of the old advice was wrong. See [what to undo](CHANGELOG.md#undo-these-if-you-applied-them).

---

## What you get

This is the top of a real report, on [Timber](https://github.com/Shopify/Timber), a theme Shopify has archived:

```
Score: 41/100, grade D (technical 43, search 98)

Fix first
1  C1      Parser-blocking script in <head>               critical   2 places    5 min
2  C5      No working skip-to-content link                critical   1 place     5 min
3  APP-C1  Third-party script blocks parsing in <head>    critical   1 place    15 min
4  C3      Images in a loop without lazy loading          critical   2 places   15 min
5  C6      Images without width and height                critical   6 places   15 min
...
layout/theme.liquid:38   Nothing below this renders until the script has downloaded and run.
```

Full scanner reports: [Timber, 41/100](examples/sample-audit-report.md) and [Dawn 16.2.0, 97/100](examples/sample-audit-clean-dawn.md).

---

## How it works

1. **The scanner finds what can be proven.** It reads every Liquid, JSON, CSS and JavaScript file in the theme and takes about a second. With `--url` it reads the home page, one product page and one collection page as a crawler would, without running JavaScript.
2. **Claude checks it.** It opens each serious finding, drops false alarms and tells you which ones it dropped.
3. **Claude judges the rest.** Things like keyboard focus in a cart drawer, or whether a product page states facts, need reading. These are reported separately and never change the score.
4. **Claude fixes it, if you ask.** It works on a branch or a copy, using your theme's own variable names.
5. **A second scan proves it.** It lists what was fixed, what is left and anything new.

The score comes only from step 1, so the same theme and the same version always give the same number.

---

## What it checks

There are 83 checks. The scanner does 40, and Claude does 43 by reading.

| Area | Examples | Details |
|---|---|---|
| **Speed** | Scripts that block the page, images that load too early or too late, heavy CSS, metafield reads inside loops | [audit-checklist.md](audit-checklist.md) |
| **Accessibility** | Missing skip link, missing alt text, drawers without a focus trap | [audit-checklist.md](audit-checklist.md) |
| **Security** | Search terms printed without escaping, private API keys left in a theme | [audit-checklist.md](audit-checklist.md) |
| **Apps** | Leftovers from removed apps, duplicate review or analytics apps, page builders, accessibility overlays | [apps-audit.md](apps-audit.md) |
| **SEO** | Titles, descriptions, canonicals, product data, breadcrumbs | [seo-aeo-geo-checklist.md](seo-aeo-geo-checklist.md) |
| **AI search** | Whether ChatGPT, Claude and Perplexity crawlers can reach your products, and whether answers exist without JavaScript | [seo-aeo-geo-checklist.md](seo-aeo-geo-checklist.md) |

To see every check, or how to fix one:

```bash
node ~/.claude/skills/shopify-theme-audit/scripts/audit.mjs list
```

```bash
node ~/.claude/skills/shopify-theme-audit/scripts/audit.mjs explain C3 S-C5
```

---

## Things to ask

| You want | Ask |
|---|---|
| The short version | `What are the quick wins in this theme?` |
| Fixes applied | `Audit this theme, then fix the critical issues on a new branch.` |
| Proof | `Scan again and compare with the first audit.` |
| App clean-up | `Which apps are slowing this store down, and which are leftovers?` |
| AI search only | `Can ChatGPT and Claude cite mystore.com?` |
| One file | `Audit sections/main-product.liquid only.` |

---

## Use the scanner without Claude

It is one Node script with no dependencies. It never writes to your theme.

```bash
node scripts/audit.mjs path/to/theme --json before.json --md report.md
```

After your changes, compare:

```bash
node scripts/audit.mjs path/to/theme --baseline before.json
```

| Option | What it does |
|---|---|
| `--url store.com` | Audits the published store. Works with or without a theme folder |
| `--json <file>` | Saves full results, to compare against later |
| `--md <file>` | Saves the report |
| `--baseline <file>` | Shows what was fixed, what is left and what is new |
| `--fail-on <level>` | Exits with an error at `critical`, `high`, `medium` or `low`. With `--baseline`, only new findings count |
| `--limit <n>` | Places to show per check |
| `--no-theme-check` | Skips Shopify's linter |

**Measured speed.** Set `PSI_API_KEY` to a [PageSpeed Insights key](https://developers.google.com/speed/docs/insights/v5/get-started) and `--url` adds real numbers from Google. Without a key, the report says speed was not measured. It never estimates.

### Stop problems from coming back

Add this to your theme's repo as `.github/workflows/theme-audit.yml`. It fails a pull request when the theme has a high or critical finding:

```yaml
name: Theme audit
on: pull_request
permissions:
  contents: read
jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: git clone --depth 1 https://github.com/tanujrajputdev/shopify-theme-audit-skill.git "$RUNNER_TEMP/audit"
      - run: node "$RUNNER_TEMP/audit/scripts/audit.mjs" . --no-theme-check --fail-on high
```

If your theme already has findings, save them once with `--json audit-baseline.json`, commit that file, and add `--baseline audit-baseline.json` to the last line. Then only new problems fail the build.

### Ignore a false alarm

Put a `.theme-audit.json` file in the theme folder. Every entry needs a reason, and the report counts what was ignored.

```json
{ "ignore": [{ "id": "C6", "file": "sections/hero.liquid", "reason": "CSS reserves the space with aspect-ratio" }] }
```

---

## What it will not do

- **Promise rankings or AI citations.** It can tell you whether a crawler can reach a page. Nobody can promise the page gets quoted.
- **Invent speed gains.** Speed is quoted only when it was measured.
- **Replace a browser test.** The scanner reads code. It cannot see a broken slider or poor colour contrast.
- **Understand every theme.** Liquid can be written in many ways, so some problems will be missed and some findings will be wrong. Claude checks the serious ones for that reason.
- **Publish anything.** It does not push or publish a theme unless you ask for that.

---

## Privacy

Theme scans run on your machine. Claude reads the files it needs, as with any Claude Code task. `--url` requests public pages from the store. With `PSI_API_KEY` set, those page addresses go to Google. If the scanner finds a private key, it reports the file, the line and the type, and never prints the key.

---

## Other ways to install

**For one theme only.** Run this in the theme's root folder. If the theme is a git repo, commit the new folder or add it to `.gitignore`.

```bash
git clone https://github.com/tanujrajputdev/shopify-theme-audit-skill.git .claude/skills/shopify-theme-audit
```

**To update a cloned install:**

```bash
git -C ~/.claude/skills/shopify-theme-audit pull
```

**If you copied the files into your theme** (the old "Option B"), delete those copies and install as above. Copied files do not update, and the old ones contain the mistakes listed in the changelog. Check `CLAUDE.md` before you delete it, in case you added your own notes.

---

## Files

| File | What it is |
|---|---|
| `SKILL.md` | Tells Claude Code when to use the skill and how to start |
| `CLAUDE.md` | The audit procedure |
| `scripts/audit.mjs` | The scanner |
| `checks.json` | Every check, its severity, and who does it. Also the checks that were retired, and why |
| `before-after.md` | Fixes, wrong then right, by check ID |
| `audit-checklist.md`, `seo-aeo-geo-checklist.md`, `apps-audit.md` | What each check means, and when not to flag it |
| `liquid-patterns.md`, `deprecated-apis.md` | Liquid reference |
| `scoring.md` | How the score works |
| `tests/` | Themes with planted problems, and themes with decoys |

---

## Contributing

Wrong finding? A missed one? Open an issue with the Liquid that caused it. See [CONTRIBUTING.md](CONTRIBUTING.md) for adding a check.

---

## Who built this

I'm **Tanuj Rajput**, a senior Shopify developer and product engineer in New Delhi. Since 2021 I've shipped for 62+ brands in 7 countries.

I build Shopify stores, migrations, custom apps and dashboards for commerce brands, and MVPs, web apps and Chrome extensions for founders. You work with me directly, so the person you brief is the person who writes the code.

- Website: [tanujrajput.com](https://tanujrajput.com)
- Case studies: [tanujrajput.com/work](https://tanujrajput.com/work)
- Shopify Partner: [verified listing](https://www.shopify.com/partners/directory/partner/tanuj-dev)
- My other products: [ClearAudit](https://clearaudit.space), [Chronicle](https://chronicle.tanujrajput.com), [Enough](https://enough.tanujrajput.com), [Alter](https://alter.tanujrajput.com) and [preprompt](https://preprompt.org), which I co-founded
- Find me on: [X](https://x.com/tanujbuilds), [LinkedIn](https://www.linkedin.com/in/tanuj-rajput/), [Instagram](https://instagram.com/tanuj.builds) and [DEV](https://dev.to/tanuj_rajput)

**Have a project?** [Get in touch](https://tanujrajput.com/contact).

---

## License

MIT — use it, modify it, sell audits with it. Attribution appreciated but not required.

---

*If this saved you time on a theme audit, a star helps others find it.*
