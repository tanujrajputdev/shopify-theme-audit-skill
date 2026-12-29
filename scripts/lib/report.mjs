// Turns raw findings into a score, a diff against an earlier run, and a Markdown report.
const EFFORT = { '5m': 1, '15m': 2, '1h': 4, 'half-day': 8 };
const EFFORT_TEXT = { '5m': '5 min', '15m': '15 min', '1h': '1 hour', 'half-day': 'half a day' };
const SEVERITIES = ['critical', 'high', 'medium', 'low'];

export const grade = (s) => (s >= 90 ? 'A' : s >= 75 ? 'B' : s >= 60 ? 'C' : s >= 40 ? 'D' : 'F');
export const fingerprint = (f) => `${f.id}|${f.file}|${f.evidence}`;

export function buildResult({ registry, findings, ignore = [], ...context }) {
  const byId = new Map(registry.checks.map((c) => [c.id, c]));
  const skipped = (f) => ignore.find((r) => r.id === f.id && (!r.file || r.file === f.file));
  const kept = findings.filter((f) => !skipped(f));
  const group = (list) =>
    registry.checks
      .map((c) => ({ ...c, points: registry.points[c.severity], findings: list.filter((f) => f.id === c.id) }))
      .filter((c) => c.findings.length)
      .map(({ by, ...c }) => ({ ...c, count: c.findings.length }));
  for (const f of findings) if (!byId.has(f.id)) throw new Error(`Finding uses unknown check ${f.id}`);

  // One deduction per failed check, however many places it appears in. Same input, same score.
  const failed = group(kept.filter((f) => !f.review));
  const lost = (area) => failed.filter((c) => !area || c.area === area).reduce((n, c) => n + c.points, 0);
  const score = {
    overall: Math.max(0, 100 - lost()),
    technical: Math.max(0, 100 - lost('technical')),
    search: Math.max(0, 100 - lost('search')),
  };
  return {
    tool: 'shopify-theme-audit',
    version: registry.version,
    ...context,
    score: { ...score, grade: grade(score.overall) },
    checks: failed,
    review: group(kept.filter((f) => f.review)),
    ignored: findings.length - kept.length,
  };
}

export function fixOrder(result) {
  const value = (c) => (c.points * (c.scope === 'site' ? 2 : 1)) / EFFORT[c.effort];
  return [...result.checks].sort((a, b) => value(b) - value(a) || b.points - a.points);
}

export function compare(before, after) {
  const flat = (r) => r.checks.flatMap((c) => c.findings);
  const count = (list) => list.reduce((m, f) => m.set(fingerprint(f), (m.get(fingerprint(f)) ?? 0) + 1), new Map());
  const minus = (list, other) => {
    const left = count(other);
    return list.filter((f) => {
      const n = left.get(fingerprint(f)) ?? 0;
      if (n) left.set(fingerprint(f), n - 1);
      return !n;
    });
  };
  return {
    from: before.score.overall,
    to: after.score.overall,
    fixed: minus(flat(before), flat(after)),
    added: minus(flat(after), flat(before)),
    comparable: before.version === after.version && before.basis === after.basis,
  };
}

const where = (f) => (f.line ? `${f.file}:${f.line}` : f.file);
const code = (s) => (s ? ` \`${s.replace(/`/g, "'")}\`` : '');

export function toMarkdown(result, { limit = 5, diff = null } = {}) {
  const out = [];
  const { score, theme } = result;
  out.push('# Shopify theme audit', '');
  if (theme) out.push(`**Theme:** ${theme.name}${theme.version ? ` ${theme.version}` : ''} (${theme.architecture}, ${theme.files} Liquid files)  `);
  if (result.store) out.push(`**Store:** ${result.store}  `);
  out.push(`**Date:** ${result.date}  `, `**Scored from:** ${result.basis}  `);
  out.push(`**Score:** ${score.overall}/100, grade ${score.grade} (technical ${score.technical}, search ${score.search})`, '');

  if (diff) {
    const delta = diff.to - diff.from;
    out.push('## Since the last audit', '', `Score ${diff.from} → ${diff.to} (${delta >= 0 ? '+' : ''}${delta}). ${diff.fixed.length} fixed, ${diff.added.length} new.`, '');
    if (!diff.comparable) out.push('The two runs used different versions or inputs, so the scores are not directly comparable.', '');
    for (const f of diff.fixed.slice(0, 15)) out.push(`- Fixed: ${f.id} in ${where(f)}`);
    for (const f of diff.added.slice(0, 15)) out.push(`- New: ${f.id} in ${where(f)}`);
    if (diff.fixed.length + diff.added.length) out.push('');
  }

  const order = fixOrder(result).slice(0, 10);
  if (order.length) {
    out.push('## Fix first', '', '| # | Check | Severity | Places | Effort |', '|---|---|---|---|---|');
    order.forEach((c, i) => out.push(`| ${i + 1} | ${c.id}: ${c.title.replace(/</g, '&lt;')} | ${c.severity} | ${c.count} | ${EFFORT_TEXT[c.effort]} |`));
    out.push('');
  }

  const list = (c, withPoints) => {
    out.push(`### ${c.id}: ${c.title.replace(/</g, '&lt;')}${withPoints ? ` (−${c.points})` : ''}`, '');
    for (const f of c.findings.slice(0, limit)) out.push(`- **${where(f)}** ${f.note}${code(f.evidence)}`);
    if (c.count > limit) out.push(`- …and ${c.count - limit} more. The JSON output lists them all.`);
    out.push('');
  };
  for (const s of SEVERITIES) {
    const checks = result.checks.filter((c) => c.severity === s);
    if (!checks.length) continue;
    out.push(`## ${s[0].toUpperCase()}${s.slice(1)}`, '');
    checks.forEach((c) => list(c, true));
  }
  if (!result.checks.length) out.push('No confirmed problems.', '');
  if (result.review.length) {
    out.push('## Look at these by hand (not scored)', '');
    result.review.forEach((c) => list(c, false));
  }

  if (result.speed) {
    out.push('## Measured speed (mobile)', '', '| Page | Lighthouse | Lab LCP | Lab CLS | Lab TBT | Real-user LCP | Real-user INP | Real-user CLS |', '|---|---|---|---|---|---|---|---|');
    for (const p of result.speed) {
      if (p.error) out.push(`| ${p.path} | failed: ${p.error} | | | | | | |`);
      else out.push(`| ${p.path} | ${p.lab.score} | ${p.lab.lcpMs}ms | ${p.lab.cls} | ${p.lab.tbtMs}ms | ${p.field ? `${p.field.lcpMs}ms` : 'no data'} | ${p.field?.inpMs ? `${p.field.inpMs}ms` : 'no data'} | ${p.field ? p.field.cls : 'no data'} |`);
    }
    out.push('');
  }
  if (result.apps.length) {
    out.push('## Apps found', '', '| App | Type | State | Where |', '|---|---|---|---|');
    for (const a of result.apps) out.push(`| ${a.name} | ${a.type} | ${a.active ? 'active' : 'turned off'} | ${a.where.slice(0, 3).join(', ')} |`);
    out.push('');
  }
  if (result.themeCheck) {
    const t = result.themeCheck;
    out.push("## Shopify's own linter (not scored)", '');
    out.push(t.ran ? `Theme Check: ${t.errors} errors, ${t.warnings} warnings${t.overlap ? `, plus ${t.overlap} already covered above` : ''}.` : `Theme Check did not run: ${t.reason}`, '');
    for (const o of t.top ?? []) out.push(`- **${o.file}:${o.line}** ${o.check}: ${o.message}`);
    if (t.top?.length) out.push('');
  }
  if (result.notes.length) out.push('## Notes', '', ...result.notes.map((n) => `- ${n}`), '');
  if (result.ignored) out.push(`${result.ignored} finding(s) hidden by .theme-audit.json.`, '');
  return out.join('\n');
}
