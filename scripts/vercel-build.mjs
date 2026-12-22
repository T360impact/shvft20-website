// Vercel's build step (vercel.json): copies the site into dist/, leaving out
// tooling and tests. Vercel builds two branches, which the workflows update:
//   staging     after every check passes on main (deploy.yml) → project grow4mation-staging
//   production  when someone runs Promote to production (promote.yml) → project grow4mation
// On the staging branch the portal and funding gap tool use the staging
// Supabase project, and search engines are turned away.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const OUT = process.env.BUILD_OUT || join(ROOT, 'dist');
const SKIP = new Set(['.git', '.github', '.claude', '.git-rewrite', '.vercel', 'node_modules', 'old-domain-redirect', 'dist', 'scripts',
  'portal/tests', 'package.json', 'package-lock.json', 'eslint.config.js', 'jsconfig.json', 'README.md', 'CNAME', 'vercel.json', '.vercelignore']);
const STAGING = process.env.VERCEL_GIT_COMMIT_REF === 'staging';

rmSync(OUT, { recursive: true, force: true });
for (const name of readdirSync(ROOT)) {
  if (SKIP.has(name)) continue;
  cpSync(join(ROOT, name), join(OUT, name), { recursive: true, filter: (src) => !SKIP.has(relative(ROOT, src)) });
}

if (STAGING) {
  writeFileSync(join(OUT, 'portal/config.js'), `// STAGING. Written by scripts/vercel-build.mjs: the staging Supabase project.
export const SUPABASE_URL = 'https://xsefiubsnfrtxlcbbtki.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_YEBBC-jA8eOTQIT1g3l0dg_fCWhZm7D';
export const ENVIRONMENT = 'staging';
`);
  writeFileSync(join(OUT, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  /** @param {string} dir @returns {string[]} */
  const html = (dir) => readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? html(p) : n.endsWith('.html') ? [p] : [];
  });
  for (const file of html(OUT)) {
    let s = readFileSync(file, 'utf8');
    // The Content Security Policy names the Supabase project: staging's instead.
    s = s.replaceAll('wxwrnjoyerudbhigjxts', 'xsefiubsnfrtxlcbbtki');
    if (!s.includes('name="robots"')) s = s.replace('<head>', '<head><meta name="robots" content="noindex, nofollow">');
    writeFileSync(file, s);
  }
}

// The portal's version: a fingerprint of its files, so it only changes when the
// portal does. An open tab compares its own with version.json (portal/version.js).
/** @param {string} dir @returns {string[]} */
const files = (dir) => readdirSync(dir).sort().flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
const hash = createHash('sha256');
for (const f of files(join(OUT, 'portal'))) hash.update(relative(OUT, f)).update('\0').update(readFileSync(f)).update('\0');
const version = hash.digest('hex').slice(0, 16);
const page = join(OUT, 'portal/index.html');
const stamped = readFileSync(page, 'utf8').replace('<meta name="portal-version" content="">', `<meta name="portal-version" content="${version}">`);
if (!stamped.includes(version)) throw new Error('build: portal/index.html has no portal-version to fill in');
writeFileSync(page, stamped);
writeFileSync(join(OUT, 'portal/version.json'), `${JSON.stringify({ version })}\n`);

if (!existsSync(join(OUT, 'index.html'))) throw new Error('build: dist/index.html is missing');
console.log(`Built dist/ for ${STAGING ? 'staging' : 'production'}.`);
