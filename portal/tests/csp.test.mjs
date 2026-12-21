// The portal's Content Security Policy stays strict, and no script is
// loaded from anywhere but this site. Run: node --test 'portal/tests/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const portal = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(portal, 'index.html'), 'utf8');
const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] || '';
const policy = Object.fromEntries(csp.split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([k, ...v]) => [k, v]));
const PROJECT = 'wxwrnjoyerudbhigjxts.supabase.co';

test('the page has a Content Security Policy', () => assert.ok(csp, 'no CSP meta tag in portal/index.html'));

test('scripts only from this site, never eval or inline', () => {
  assert.deepEqual(policy['script-src'], ["'self'"]);
  assert.deepEqual(policy['default-src'], ["'self'"]);
  for (const v of Object.values(policy).flat()) assert.ok(!["'unsafe-eval'", "'wasm-unsafe-eval'", '*', 'https:', 'http:'].includes(v), `the policy allows ${v}`);
});

test('data goes only to the portal\'s Supabase project', () => {
  assert.deepEqual(policy['connect-src'].filter((s) => s !== "'self'").sort(), [`https://${PROJECT}`, `wss://${PROJECT}`]);
});

test('no plug-ins, frames, foreign forms or base changes', () => {
  assert.deepEqual(policy['object-src'], ["'none'"]);
  assert.deepEqual(policy['frame-src'], ["'none'"]);
  assert.deepEqual(policy['base-uri'], ["'self'"]);
  assert.deepEqual(policy['form-action'], ["'self'"]);
});

const files = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? (f === 'vendor' || f === 'tests' ? [] : files(p)) : [p]; });

test('no portal code loads a script from another site', () => {
  for (const f of files(portal).filter((p) => /\.(m?js|html)$/.test(p))) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/(?:import\s*\(?\s*|from\s+|src\s*=\s*|loadScript\()\s*['"`](https?:\/\/[^'"`]+)/g)) assert.fail(`${f} loads ${m[1]}`);
    assert.ok(!/cdn\.jsdelivr|cdnjs\.cloudflare|cdn\.sheetjs|unpkg\.com/.test(src), `${f} mentions a CDN`);
  }
});

test('vendored files match the checksums in vendor/README.md', () => {
  const readme = readFileSync(join(portal, 'vendor', 'README.md'), 'utf8');
  const rows = [...readme.matchAll(/`([^`]+\.m?js)` \|[^|]*\|[^|]*\|[^|]*\| `([0-9a-f]{64})`/g)];
  assert.ok(rows.length >= 5);
  for (const [, name, sum] of rows) assert.equal(createHash('sha256').update(readFileSync(join(portal, 'vendor', name))).digest('hex'), sum, `${name} changed`);
});

test('every other portal page has exactly the same policy', () => {
  for (const f of readdirSync(portal).filter((n) => n.endsWith('.html') && n !== 'index.html')) {
    const other = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(readFileSync(join(portal, f), 'utf8'))?.[1];
    assert.equal(other, csp, `${f} has a different Content Security Policy`);
  }
});

test('the open funding gap page (/funding-gap/) has exactly the same policy', () => {
  const page = readFileSync(join(portal, '..', 'funding-gap', 'index.html'), 'utf8');
  assert.equal(/http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(page)?.[1], csp);
});

test('the staging build points every page that names the database at staging', () => {
  const root = join(portal, '..');
  const out = mkdtempSync(join(tmpdir(), 'g4m-staging-'));
  try {
    execFileSync(process.execPath, [join(root, 'scripts', 'vercel-build.mjs')], { cwd: root, env: { ...process.env, VERCEL_GIT_COMMIT_REF: 'staging', BUILD_OUT: out }, stdio: 'pipe' });
    const all = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? all(p) : [p]; });
    const files = all(out);
    assert.ok(files.some((f) => f.endsWith('portal/index.html')), 'the build copied the portal');
    for (const f of files.filter((p) => /\.(html|js)$/.test(p))) {
      assert.ok(!readFileSync(f, 'utf8').includes('wxwrnjoyerudbhigjxts'), `${f.slice(out.length + 1)} still names the production database on staging`);
    }
    assert.match(readFileSync(join(out, 'robots.txt'), 'utf8'), /Disallow: \//);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
