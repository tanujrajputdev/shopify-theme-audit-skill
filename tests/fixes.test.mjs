// The skill hands these fixes to people, so check the fixes themselves: every right-hand Liquid
// block goes through this scanner and, when the Shopify CLI is installed, Shopify's Theme Check.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runSourceChecks } from '../scripts/lib/source-checks.mjs';
import { Theme } from '../scripts/lib/theme.mjs';
import { writeTheme } from './themes.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export function rightBlocks() {
  const blocks = {};
  for (const file of ['before-after.md', 'liquid-patterns.md']) {
    let section = '';
    let wrong = false;
    let body = null;
    for (const line of readFileSync(join(ROOT, file), 'utf8').split('\n')) {
      if (body) {
        if (line === '```') {
          if (!wrong) blocks[`${section}-${Object.keys(blocks).length}`] = `${body.slice(1).join('\n')}\n`;
          body = null;
        } else body.push(line);
      } else if (/^## /.test(line)) { section = line.slice(3).split(/[:,]/)[0].toLowerCase(); wrong = false; }
      else if (/^### /.test(line)) wrong = /WRONG/.test(line);
      else if (/^\*\*(INCORRECT|CORRECT)/.test(line)) wrong = line.startsWith('**INCORRECT');
      else if (line === '```liquid') body = [line];
    }
  }
  return blocks;
}

const blocks = rightBlocks();
const place = (name, text) => (/<body>/.test(text) ? `layout/${name}.liquid` : /^r-c1/.test(name) ? 'templates/robots.txt.liquid' : `sections/${name}.liquid`);
const theme = {
  'layout/theme.liquid': '<!doctype html><html><head>{{ content_for_header }}</head><body>{{ content_for_layout }}</body></html>\n',
  'config/settings_schema.json': '[]',
  'locales/en.default.json': '{}',
  ...Object.fromEntries(Object.entries(blocks).map(([name, text]) => [place(name, text), text])),
};

test('no fix contains a problem this skill reports', () => {
  assert.ok(Object.keys(blocks).length > 35, 'the fix blocks were not found');
  const root = writeTheme(theme);
  try {
    const siteWide = /^(S-C|S-H3|S-L1|C5|GEO|AEO|H3)/; // about a whole theme, not one block
    const found = runSourceChecks(new Theme(root)).findings.filter((f) => !siteWide.test(f.id));
    assert.deepEqual(found.map((f) => `${f.id} ${f.file}:${f.line} ${f.evidence}`), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("every fix passes Shopify's Theme Check", async (t) => {
  const root = writeTheme(theme);
  try {
    const { error, stdout } = await new Promise((done) =>
      execFile('shopify', ['theme', 'check', '--path', root, '--output', 'json', '--no-color'], { maxBuffer: 1e8 }, (error, stdout) => done({ error, stdout })));
    if (error?.code === 'ENOENT') return t.skip('Shopify CLI not installed');
    // A lone block cannot satisfy these: they need the rest of a real theme around it.
    const needsTheme = /^(MissingTemplate|MissingAsset|TranslationKeyExists|RemoteAsset|UnusedAssign|OrphanedSnippet|RequiredLayoutThemeObject|MatchingTranslations|VariableName)$/;
    const problems = JSON.parse(stdout.slice(stdout.indexOf('['))).flatMap((r) => r.offenses.filter((o) => !needsTheme.test(o.check)).map((o) => `${basename(r.path)}:${o.start_row + 1} ${o.check}: ${o.message}`));
    assert.deepEqual(problems, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
