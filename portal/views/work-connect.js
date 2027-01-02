// Asking each person to connect Microsoft 365 and Fathom: a panel at the top
// of the front page until both are done or put off, and a section on their own
// profile. Nobody else can connect for them: each account says yes itself.
// What is read and kept is set out in full on the Review page.
import { html, render, $, $$, act, pill, sectionGroup } from '../lib.js';
import { loadAccount, startMicrosoft } from './work-microsoft.js';
import { loadFathom, openFathom } from './work-fathom.js';

const WEEK = 7 * 864e5;
const later = (w, k) => `work-later-${k}-${w.me}`;
const putOff = (w, k) => { try { return Date.now() - Number(localStorage.getItem(later(w, k)) || 0) < WEEK; } catch { return false; } };

const SERVICES = [
  { key: 'ms', name: 'Microsoft 365', load: loadAccount, why: 'Suggests tasks from emails you flag and shows today\'s meetings in My day. Puts your routines in your Outlook calendar. You sign in on Microsoft\'s own page.' },
  { key: 'fa', name: 'Fathom', load: loadFathom, why: 'Suggests tasks from the actions agreed in meetings you recorded. You copy a key from Fathom and paste it in once.' }];

const load = (w) => Promise.all(SERVICES.map(async (s) => { const a = await s.load(w); return { ...s, account: a, ok: a?.status === 'ok' }; }));
const row = (s, skip) => html`<li class="wk-row wk-link"><span class="wk-open is-static"><span class="wk-title">${s.name}</span><span class="small muted">${s.ok ? s.account.email : s.account ? 'The connection has ended, so nothing new is coming in.' : s.why}</span></span>
  <span class="wk-tags">${s.ok ? pill('green', 'Connected', 'approved') : html`<button type="button" class="btn small" data-link="${s.key}" aria-label="${s.account ? 'Connect again' : 'Connect'}: ${s.name}">${s.account ? 'Connect again' : 'Connect'}</button>${skip ? html`<button type="button" class="linkbtn small" data-later="${s.key}" aria-label="Not now: ${s.name}">Not now</button>` : ''}`}</span></li>`;
const note = html`<p class="small muted wk-pad">Athlete Lab reads from these accounts, and the only thing it changes is its own calendar in Outlook. Only you see the tasks it suggests. <a href="#/work/review">See what is read and kept</a></p>`;

function wire(box, w, list, from, again) {
  $$('[data-link]', box).forEach((b) => b.addEventListener('click', () => { const s = list.find((x) => x.key === b.dataset.link);
    if (s.key === 'fa') return openFathom(s.account, again);
    // Email, calendar and routines, or what they chose last time. The Review page has the full choice.
    act(b, () => startMicrosoft({ mail: s.account ? s.account.mail : true, calendar: s.account ? s.account.calendar : true, routines: s.account ? s.account.routines : true }, from)); }));
  $$('[data-later]', box).forEach((b) => b.addEventListener('click', () => { try { localStorage.setItem(later(w, b.dataset.later), String(Date.now())); } catch { /* it will just ask again */ } again(); }));
}

/** On the front page: only what still needs connecting. A "Not now" lasts a week on this device. */
export async function askToConnect(box, w) {
  const all = await load(w), list = all.filter((s) => !s.ok && !putOff(w, s.key));
  if (!box.isConnected) return;
  box.hidden = !list.length;
  render(box, list.length ? html`<section class="wk-cd wk-ask"><header><h2>Connect your accounts</h2></header><ul class="wk-list">${list.map((s) => row(s, true))}</ul>${note}</section>` : '');
  wire(box, w, list, '#/work', () => askToConnect(box, w));
}

/** On your own profile: both, always. */
export async function accountsOn(box, w) {
  const list = await load(w);
  if (!box.isConnected) return;
  const on = list.filter((s) => s.ok).length;
  render(box, sectionGroup({ title: 'Connected accounts', meta: `${on} of ${list.length} connected`, open: on < list.length, body: html`<ul class="wk-list">${list.map((s) => row(s, false))}</ul>${note}` }));
  wire($('.tgroup', box) || box, w, list, '#/work/profile', () => accountsOn(box, w));
}
