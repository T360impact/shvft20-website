// Connecting Microsoft 365 and Fathom. Microsoft 365 comes first: Athlete Lab
// opens once calendar and routines are connected (connectFirst). Fathom is a
// panel on the front page until it's done or put off. Both are on their own
// profile too. Nobody else can connect for them: each account says yes itself.
// What is read and kept is set out in full on the Review page.
import { html, render, $, $$, act, toast, pill, sectionGroup } from '../lib.js';
import { msNeeds, ukToday } from '../work.js';
import { loadAccount, startMicrosoft, finishConnecting, cameFrom, privacy } from './work-microsoft.js';
import { loadFathom, openFathom } from './work-fathom.js';

const WEEK = 7 * 864e5;
const later = (w, k) => `work-later-${k}-${w.me}`;
const putOff = (w, k) => { try { return Date.now() - Number(localStorage.getItem(later(w, k)) || 0) < WEEK; } catch { return false; } };

const SERVICES = [
  { key: 'ms', name: 'Microsoft 365', load: loadAccount, why: 'Suggests tasks from emails you flag and shows today\'s meetings in My day. Puts your routines in your Outlook calendar. You sign in on Microsoft\'s own page.' },
  { key: 'fa', name: 'Fathom', load: loadFathom, why: 'Suggests tasks from the actions agreed in meetings you recorded. You copy a key from Fathom and paste it in once.' }];

const load = (w) => Promise.all(SERVICES.map(async (s) => { const a = await s.load(w); return { ...s, account: a, ok: s.key === 'ms' ? !msNeeds(a) : a?.status === 'ok' }; }));
const row = (s, skip) => html`<li class="wk-row wk-link"><span class="wk-open is-static"><span class="wk-title">${s.name}</span><span class="small muted">${s.ok ? s.account.email : s.account?.status === 'ok' ? 'Your calendar and routines still need connecting.' : s.account ? 'The connection has ended, so nothing new is coming in.' : s.why}</span></span>
  <span class="wk-tags">${s.ok ? pill('green', 'Connected', 'approved') : html`<button type="button" class="btn small" data-link="${s.key}" aria-label="${s.account ? 'Connect again' : 'Connect'}: ${s.name}">${s.account ? 'Connect again' : 'Connect'}</button>${skip && s.key !== 'ms' ? html`<button type="button" class="linkbtn small" data-later="${s.key}" aria-label="Not now: ${s.name}">Not now</button>` : ''}`}</span></li>`;
const note = html`<p class="small muted wk-pad">Athlete Lab reads from these accounts, and the only thing it changes is its own calendar in Outlook. Only you see the tasks it suggests. <a href="#/work/review">See what is read and kept</a></p>`;

function wire(box, w, list, from, again) {
  $$('[data-link]', box).forEach((b) => b.addEventListener('click', () => { const s = list.find((x) => x.key === b.dataset.link);
    if (s.key === 'fa') return openFathom(s.account, again);
    // Calendar and routines always, and email as they chose last time.
    act(b, () => startMicrosoft({ mail: s.account ? s.account.mail : true, calendar: true, routines: true }, from)); }));
  $$('[data-later]', box).forEach((b) => b.addEventListener('click', () => { try { localStorage.setItem(later(w, b.dataset.later), String(Date.now())); } catch { /* it will just ask again */ } again(); }));
}

// If Microsoft can't be reached or says no, nobody is locked out of their work:
// once they have tried, they can carry on until the end of the day.
const tried = (w) => `work-ms-tried-${w.me}`, carry = (w) => `work-ms-carry-${w.me}`;
const read = (store, k) => { try { return store().getItem(k); } catch { return null; } };
const keep = (store, k) => { try { store().setItem(k, ukToday()); } catch { /* it will just ask again */ } };
/** For a browser that won't keep anything. */ let carried = '';
const tab = () => sessionStorage, device = () => localStorage;
const WORDS = {
  new: ['Connect Microsoft 365 to start', 'Athlete Lab works with your Outlook and Teams, so this comes first. You sign in once, on Microsoft\'s own page.', 'Connect Microsoft 365'],
  ended: ['Connect Microsoft 365 again', 'Microsoft has ended the connection. This can happen after you change your password. Sign in again to carry on. Your tasks are all still here.', 'Connect again'],
  more: ['Finish connecting Microsoft 365', 'Your calendar and routines still need connecting. Sign in once more to add them.', 'Finish connecting'] };

/** Before any page opens: finish a sign-in Microsoft has just sent back, then ask anyone not
 *  connected to do it. True when it has taken over the page. @param {any} el @param {any} w @param {() => any} open */
export async function connectFirst(el, w, open) {
  const back = await finishConnecting();
  if (back?.ok) {
    toast(back.text);
    const from = cameFrom();
    if (from && from !== location.hash) { location.replace(from); return true; }
  }
  /** @type {any} */ let a = null;
  // If the portal itself can't say, let them in.
  try { a = await loadAccount(w); } catch { if (back && !back.ok) toast(back.text, 'error'); return false; }
  const need = msNeeds(a);
  if (!need || [carried, read(device, carry(w))].includes(ukToday())) { if (back && !back.ok) toast(back.text, 'error'); return false; }
  const from = back ? cameFrom() || '#/work' : location.hash, [title, say, go] = WORDS[need];
  const paint = (wrong) => {
    render(el, html`<div class="wk-suite wk-first"><section class="wk-cd"><header><h1>${title}</h1></header><p>${say}</p>
      ${wrong ? html`<p class="wk-first-no" role="alert">${wrong}</p>` : ''}
      <form class="form" id="wk-first"><ul class="wk-first-list">
        <li><strong>Calendar</strong><span>Shows today's meetings in My day. They are never stored here.</span></li>
        <li><strong>Routines</strong><span>Puts your routines in Outlook and Teams, in a calendar of their own called Athlete Lab.</span></li></ul>
        <fieldset class="wk-choices"><legend>Your choice</legend><label class="check"><input type="checkbox" name="mail" ${!a || a.mail ? 'checked' : ''}><span><strong>Email</strong><small>Suggests tasks from emails you flag. Only you see them. Untick this if you'd rather not.</small></span></label></fieldset>
        <p class="small muted">Microsoft will say Athlete Lab can change your calendars. It only ever changes the Athlete Lab one. It can't send emails.</p>
        <div class="btns"><button class="btn">${go}</button></div></form>
      ${read(tab, tried(w)) ? html`<p class="small muted wk-first-skip">Is Microsoft not working? <button type="button" class="linkbtn small" id="wk-first-on">Carry on for today</button> and we'll ask again tomorrow.</p>` : ''}
      ${privacy}</section></div>`);
    $('#wk-first', el).addEventListener('submit', (e) => { e.preventDefault(); const mail = e.target.mail.checked;
      act(e.submitter, async () => { keep(tab, tried(w)); try { await startMicrosoft({ mail, calendar: true, routines: true }, from); } catch (x) { a = { ...a, mail }; if (el.isConnected) paint(x.message); } }); });
    $('#wk-first-on', el)?.addEventListener('click', () => { carried = ukToday(); keep(device, carry(w)); open(); });
  };
  paint(back && !back.ok ? back.text : '');
  return true;
}

/** On the front page: only what still needs connecting. A "Not now" lasts a week on this device. */
export async function askToConnect(box, w) {
  const all = await load(w), list = all.filter((s) => !s.ok && (s.key === 'ms' || !putOff(w, s.key)));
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
