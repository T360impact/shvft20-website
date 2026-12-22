import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { isOld } from '../version.js';

test('a tab is old only when both versions are known and differ', () => {
  assert.equal(isOld('a', 'b'), true);
  assert.equal(isOld('a', 'a'), false);
  assert.equal(isOld('', 'b'), false);
  assert.equal(isOld('a', undefined), false);
});

test('the build stamps the page and version.json with the same version', () => {
  const out = mkdtempSync(join(tmpdir(), 'portal-build-'));
  try {
    const build = (ref) => {
      execFileSync(process.execPath, ['scripts/vercel-build.mjs'], { env: { ...process.env, BUILD_OUT: out, VERCEL_GIT_COMMIT_REF: ref } });
      const { version } = JSON.parse(readFileSync(join(out, 'portal/version.json'), 'utf8'));
      assert.match(version, /^[0-9a-f]{16}$/);
      assert.ok(readFileSync(join(out, 'portal/index.html'), 'utf8').includes(`<meta name="portal-version" content="${version}">`));
      return version;
    };
    assert.equal(build('production'), build('production'), 'the same code is the same version');
    build('staging');
  } finally { rmSync(out, { recursive: true, force: true }); }
});
