// Says when the portal has been updated since this tab was opened. The build
// (scripts/vercel-build.mjs) stamps each release into index.html and writes
// the same value to version.json. A tab left open keeps its old pages, so it
// compares the two now and then and offers a refresh. It never refreshes by
// itself: someone may be halfway through a form.
import { html, render, $ } from './dom.js';

const EVERY = 5 * 60000; // while the tab is in view
const AT_MOST = 60000; // however often someone comes back or changes page
const LATER = 60 * 60000; // after "Later"

// Only when both are known: a copy run without the build has no version.
/** @param {string | null | undefined} mine @param {unknown} live */
export const isOld = (mine, live) => Boolean(mine && typeof live === 'string' && live && live !== mine);

export function watchVersion() {
  const mine = document.querySelector('meta[name="portal-version"]')?.getAttribute('content');
  if (!mine) return;
  let next = Date.now() + AT_MOST;
  const check = async () => {
    if (document.hidden || Date.now() < next || $('#new-version')) return;
    next = Date.now() + AT_MOST;
    try {
      const res = await fetch('/portal/version.json', { cache: 'no-store' });
      if (res.ok && isOld(mine, (await res.json()).version)) show();
    } catch { /* offline, or mid-release: try again next time */ }
  };
  const show = () => {
    if ($('#new-version')) return;
    const box = document.createElement('div');
    box.id = 'new-version';
    box.className = 'new-version';
    box.setAttribute('role', 'status');
    document.body.append(box);
    render(box, html`<p><strong>There's a new version of the portal.</strong><span class="small">Save anything you're working on, then refresh.</span></p>
      <div class="btns"><button type="button" class="btn small" data-refresh>Refresh</button><button type="button" class="btn secondary small" data-later>Later</button></div>`);
    box.querySelector('[data-refresh]')?.addEventListener('click', () => location.reload());
    box.querySelector('[data-later]')?.addEventListener('click', () => { box.remove(); next = Date.now() + LATER; });
  };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  window.addEventListener('hashchange', check);
  setInterval(check, EVERY);
}
