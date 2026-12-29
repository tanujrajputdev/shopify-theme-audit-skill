// Runs Shopify's own linter and reads its JSON, which changed shape in Shopify CLI 5.
import { execFile } from 'node:child_process';
import { relative, resolve } from 'node:path';

/** CLI 4 prints [{path, offenses: [...]}]. CLI 5 prints {valid, issues: [...]}. Both become one flat list.
 *  CLI 4 counts rows from 0 and CLI 5 counts them from 1. */
export function parseThemeCheck(stdout, root) {
  const start = stdout.search(/[[{]/);
  if (start < 0) throw new Error('no JSON in the Theme Check output');
  const data = JSON.parse(stdout.slice(start));
  const file = (path) => relative(root, resolve(root, path));
  if (Array.isArray(data)) {
    return data.flatMap((r) => r.offenses.map((o) => ({ file: file(r.path), line: o.start_row + 1, check: o.check, severity: o.severity, message: o.message })));
  }
  if (!Array.isArray(data.issues)) throw new Error('unknown Theme Check output');
  return data.issues.map((o) => ({ file: file(o.filePath), line: o.startRow, check: o.check, severity: o.severity, message: o.message }));
}

/** Resolves to a list of offenses, or null when the Shopify CLI is not installed. */
export function themeCheck(root, command = 'shopify') {
  return new Promise((done, fail) => {
    execFile(command, ['theme', 'check', '--path', root, '--output', 'json', '--no-color'], { maxBuffer: 1e8, timeout: 180_000 }, (error, stdout) => {
      if (error?.code === 'ENOENT') return done(null);
      try { done(parseThemeCheck(stdout, root)); } catch (problem) { fail(problem); }
    });
  });
}
