# Contributing

## Report a wrong or missed finding

Open an issue with the few lines of Liquid that caused it and the check ID. That is the most useful thing you can send.

## Change the audit procedure

Edit `CLAUDE.md`. `SKILL.md` only says when to use the skill and how to start, so keep the procedure out of it.

## Add a check

1. **Add it to `checks.json`** with an ID, title, severity, area, effort and scope. Set `by` to `source` or `live` if the scanner can prove it, or `review` if it needs a person or Claude to judge.
2. **Explain it** in `audit-checklist.md`, `seo-aeo-geo-checklist.md` or `apps-audit.md`. Say what to look for, what it costs a shopper, and when *not* to flag it.
3. **Add the fix** to `before-after.md`, wrong then right. Use real Liquid. Never invent a store's prices, policies or ratings.
4. **For a scanner check, write the code** in `scripts/lib/source-checks.mjs` or `live-checks.mjs`.
5. **Add two cases to `tests/themes.mjs`:** the problem planted in `BROKEN`, and something that looks like it but is fine in `CLEAN`. The second one matters more. A false alarm costs a user more time than a missed finding.

If the check rests on a limit or a rule, link the page that states it. If the threshold is our own, say so.

Do not bring back a check from the `retired` list in `checks.json` without a source that answers the reason given there.

## Run the tests

```bash
node --test tests/*.test.mjs
```

One test runs every fix through Shopify's Theme Check. It is skipped if the Shopify CLI is not installed.

Then try your change on a real theme, such as [Dawn](https://github.com/Shopify/dawn), and read every new finding it reports.

## Send it

One check per pull request is best. Open an issue first for anything large.
