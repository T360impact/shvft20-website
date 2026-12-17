// Pages used without signing in must not load lib.js: lib.js starts the
// staff sign-in. The client's pre-call form (precall.html) and the shared
// call and summary pages, which the open website page uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const portal = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Every portal file the given module loads, directly or through others. */
function loads(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  const src = readFileSync(join(portal, file), 'utf8');
  for (const [, spec] of src.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"](\.[^'"]+)['"]/gm)) {
    loads(normalize(join(dirname(file), spec)), seen);
  }
  return seen;
}

test('the pre-call form never loads lib.js or the staff sign-in', () => {
  const files = [...loads('precall.js')];
  assert.ok(files.includes('fga-form.js'), 'the walk should reach fga-form.js');
  assert.ok(!files.includes('lib.js'), `precall.js loads lib.js: ${files.join(', ')}`);
  for (const f of files.filter((f) => !f.startsWith('vendor/'))) {
    assert.ok(!readFileSync(join(portal, f), 'utf8').includes('shvft-portal-auth'), `${f} uses the staff sign-in store`);
  }
});

test('the call and summary pages load no sign-in, so the open website page can use them', () => {
  for (const page of ['fga-call-page.js', 'fga-summary-page.js']) {
    const files = [...loads(page)];
    assert.ok(!files.includes('lib.js'), `${page} loads lib.js: ${files.join(', ')}`);
    assert.ok(!files.some((f) => f.startsWith('vendor/')), `${page} loads a database client`);
  }
});

test('the open funding gap page never loads lib.js or the staff sign-in', () => {
  const files = [...loads('fga-open.js')];
  assert.ok(files.includes('fga-call-page.js') && files.includes('fga-summary-page.js'));
  assert.ok(!files.includes('lib.js'), `fga-open.js loads lib.js: ${files.join(', ')}`);
  for (const f of files.filter((f) => !f.startsWith('vendor/'))) {
    assert.ok(!readFileSync(join(portal, f), 'utf8').includes('shvft-portal-auth'), `${f} uses the staff sign-in store`);
  }
});

test('lib.js still hands out the page helpers it always did', async () => {
  const src = readFileSync(join(portal, 'lib.js'), 'utf8');
  for (const name of ['raw', 'html', 'render', '$', '$$', 'fmtDate', 'fmtMonth', 'fmtDateTime', 'fmtMoney', 'fmtNum', 'today', 'errorText', 'toast', 'act', 'must', 'downloadCsv']) {
    assert.match(src, new RegExp(`export \\{[^}]*(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])`), name);
  }
});
