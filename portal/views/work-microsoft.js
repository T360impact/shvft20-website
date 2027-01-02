// Microsoft 365 in Athlete Lab: connecting your own account, choosing what is
// read, today's meetings, and bringing tasks in from To Do. The edge
// function work-microsoft talks to Microsoft; sign-in tokens never reach
// the browser. Everything here is about the person signed in.
import { db, html, raw, render, $, $$, act, must, toast, pill, openDrawer, sectionGroup, fmtDateTime } from '../lib.js';
import { ukToday } from '../work.js';

export async function ms(action, body = {}) {
  const { data, error } = await db.functions.invoke('work-microsoft', { body: { action, ...body } });
  if (!error) return data;
  let message = 'Microsoft 365 didn\'t answer. Please try again.';
  try { message = (await error.context.json()).error || message; } catch { /* keep the general message */ }
  throw new Error(message);
}
export const loadAccount = async (w) => must(await db.from('work_ms_accounts').select('*').eq('user_id', w.me).maybeSingle());

/** Off to Microsoft's sign-in page, then back to where they started. @param {{ mail?: boolean, calendar?: boolean, todo?: boolean, routines?: boolean }} wants @param {string} [from] */
export async function startMicrosoft(wants, from = '') {
  const { url } = await ms('start', { mail: !!wants.mail, calendar: !!wants.calendar, todo: !!wants.todo, routines: !!wants.routines });
  if (!String(url).startsWith('https://login.microsoftonline.com/')) throw new Error('That isn\'t Microsoft\'s sign-in page.');
  try { sessionStorage.setItem('work-ms-from', from); } catch { /* they come back to Review instead */ }
  location.assign(url);
}
/** The page they started from, once. */
export function cameFrom() {
  try { const f = sessionStorage.getItem('work-ms-from'); sessionStorage.removeItem('work-ms-from'); return ['#/work', '#/work/profile', '#/work/routines'].includes(f || '') ? f : null; } catch { return null; }
}

/** Finish a sign-in Microsoft has just sent back. Returns what to tell them, or null if there was none. */
export async function finishConnecting() {
  let back = null;
  try { back = JSON.parse(sessionStorage.getItem('work-ms') || 'null'); sessionStorage.removeItem('work-ms'); } catch { return null; }
  if (!back) return null;
  if (back.error || !back.code) return { ok: false, text: 'Microsoft 365 wasn\'t connected. If Microsoft said approval is needed, ask your Microsoft 365 administrator, then try again.' };
  try { await ms('finish', { code: back.code, state: back.state }); return { ok: true, text: 'Microsoft 365 is connected.' }; } catch (e) { return { ok: false, text: e.message }; }
}

const connectForm = (a) => html`<form class="form" id="wk-ms-form">
  <fieldset class="wk-choices"><legend>What to connect</legend>
    <label class="check"><input type="checkbox" name="mail" ${!a || a.mail ? 'checked' : ''}><span><strong>Email</strong><small>Suggests tasks from emails you flag, or folders you choose.</small></span></label>
    <label class="check"><input type="checkbox" name="calendar" ${!a || a.calendar ? 'checked' : ''}><span><strong>Calendar</strong><small>Shows today's meetings in My day. They are never stored here.</small></span></label>
    ${a?.routines ? '' : html`<label class="check"><input type="checkbox" name="routines" ${a ? '' : 'checked'}><span><strong>Routines in my calendar</strong><small>Puts your routines in Outlook and Teams, in a calendar of their own called Athlete Lab.</small></span></label>`}
    <label class="check"><input type="checkbox" name="todo"><span><strong>Microsoft To Do</strong><small>Lets you bring your open tasks in, once, from the Import page.</small></span></label></fieldset>
  <p class="small muted">You sign in on Microsoft's own page. Athlete Lab can't send emails or change your To Do lists. If you choose routines, Microsoft will say it can change your calendars. It only ever changes the Athlete Lab one.</p>
  <div class="btns"><button class="btn">${a ? 'Connect again' : 'Connect Microsoft 365'}</button></div></form>`;
const privacy = html`<details class="learn wk-about"><summary>What is read and kept</summary><div>
  <p><strong>Email.</strong> Only emails you flag and folders you choose are read. Athlete Lab looks for sentences that ask for something, using fixed rules and no AI. It keeps that one sentence, the subject, who sent it and a link, and never the email. When you add or turn down a suggestion, those words are deleted from your suggestions; a task you add keeps the subject, the link and whatever is in its details. Suggestions you don't deal with are deleted after 45 days.</p>
  <p><strong>Who sees it.</strong> Suggestions are seen only by you, not your manager. A task you add from one follows the usual rules.</p>
  <p><strong>Routines in your calendar.</strong> Your next four weeks of routines go into a separate calendar called Athlete Lab, shown as free so people can still book you. Anyone you share that calendar with can see them. Private routines are left out unless you add them. Tick them off and change them in Athlete Lab: changes made in Outlook don't come back.</p>
  <p><strong>Teams.</strong> If the platform's owner turns on Teams activity, connecting also means Athlete Lab adds up how long Teams shows you as active or away in your working hours. You would be told first. See <a href="#/work/performance/activity">Teams activity</a>.</p>
  <p><strong>Leaving.</strong> Disconnecting deletes the sign-in and every email suggestion, and takes your routines out of Outlook. Tasks you already added stay, and Teams totals already recorded are deleted after 90 days.</p></div></details>`;

/** The Microsoft 365 section of the Review page. */
export const accountSection = (a) => {
  if (!a) return sectionGroup({ title: 'Microsoft 365', meta: 'Not connected', open: true, body: html`<div class="wk-pad">${connectForm(null)}${privacy}</div>` });
  const on = [a.mail && 'email', a.calendar && 'calendar', a.routines && 'routines'].filter(Boolean);
  const reads = [a.flagged && 'Emails you flag', ...a.folders.map((f) => f.name)].filter(Boolean);
  return sectionGroup({ title: 'Microsoft 365', meta: a.email, open: a.status !== 'ok', aside: a.status === 'ok' ? pill('green', 'Connected', 'approved') : pill('red', 'Connect again', 'overdue'), body: html`<div class="wk-pad">
    ${a.status === 'ok' ? html`<dl class="facts"><dt>Connected</dt><dd>${on.length ? on.join(', ').replace(/, ([^,]*)$/, ' and $1').replace(/^./, (c) => c.toUpperCase()) : 'Sign-in only'}</dd>
        ${a.mail ? html`<dt>Suggestions from</dt><dd>${reads.length ? reads.join(', ') : 'Nothing chosen yet'}</dd><dt>Last checked</dt><dd>${a.synced_at ? fmtDateTime(a.synced_at) : 'Within 15 minutes'}</dd>` : ''}${a.routines ? html`<dt>Routines</dt><dd>${a.routines_synced_at ? `In your Athlete Lab calendar, last updated ${fmtDateTime(a.routines_synced_at)}` : 'On their way to your calendar, within 5 minutes'}</dd>` : ''}</dl>
      ${a.routines ? html`<label class="check"><input type="checkbox" id="wk-ms-private" ${a.routines_private ? 'checked' : ''}><span>Put my private routines in my calendar too</span></label>` : ''}
      <div class="btns">${a.mail ? html`<button type="button" class="btn secondary" id="wk-ms-folders">Choose emails</button>` : ''}${a.routines ? html`<button type="button" class="btn secondary" id="wk-ms-noroutines">Take routines out</button>` : ''}<button type="button" class="btn secondary" id="wk-ms-off">Disconnect</button></div>
      <details class="p-det"><summary><strong class="pl-main">Change what's connected</strong></summary>${connectForm(a)}</details>`
    : html`<p>Microsoft has ended the connection, so nothing new is coming in. Connect again to carry on.</p>${connectForm(a)}<div class="btns"><button type="button" class="btn secondary" id="wk-ms-off">Disconnect</button></div>`}${privacy}</div>` });
};
/** @param {any} el @param {any} a @param {() => any} changed */
export function wireAccount(el, a, changed) {
  $('#wk-ms-form', el)?.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target;
    if (!f.mail.checked && !f.calendar.checked && !f.todo.checked && !f.routines?.checked) return toast('Choose at least one thing to connect.', 'error');
    act(e.submitter, () => startMicrosoft({ mail: f.mail.checked, calendar: f.calendar.checked, todo: f.todo.checked, routines: !!f.routines?.checked })); });
  $('#wk-ms-private', el)?.addEventListener('change', (e) => act(null, async () => { const on = e.target.checked; try { must(await db.rpc('work_ms_routines_private', { p_on: on })); } catch (x) { e.target.checked = !on; throw x; } toast(on ? 'Your private routines will be in your calendar within 5 minutes.' : 'Your private routines will leave your calendar within 5 minutes.'); }));
  $('#wk-ms-noroutines', el)?.addEventListener('click', (e) => { if (confirm('Take your routines out of Outlook? They stay in Athlete Lab.')) act(e.currentTarget, async () => { await ms('routines_off'); toast('Your routines are out of your calendar.'); await changed(); }); });
  $('#wk-ms-off', el)?.addEventListener('click', (e) => { if (confirm('Disconnect Microsoft 365? Your email suggestions will be deleted, and your routines taken out of Outlook. Tasks you added stay.')) act(e.currentTarget, async () => {
    // The routines have to come out while there is still a sign-in to do it with.
    let left = a.routines && a.status !== 'ok'; if (a.routines && !left) { try { await ms('routines_off'); } catch { left = true; } }
    must(await db.rpc('work_ms_disconnect')); today = null; toast(left ? 'Disconnected, but your routines couldn\'t be taken out of Outlook. Delete the Athlete Lab calendar there yourself.' : 'Disconnected. The portal has deleted its sign-in. Your Microsoft 365 administrator can also remove the permission in Microsoft.'); await changed(); }); });
  $('#wk-ms-folders', el)?.addEventListener('click', (e) => act(e.currentTarget, async () => chooseFolders(a, (await ms('folders')).folders, changed)));
}
function chooseFolders(a, folders, changed) {
  const on = new Set(a.folders.map((f) => f.id)), list = [...folders].sort((x, y) => Number(on.has(y.id)) - Number(on.has(x.id)));
  const row = (f) => html`<li><label class="check"><input type="checkbox" name="folder" value="${f.id}" ${on.has(f.id) ? 'checked' : ''}><span>${f.name}</span></label></li>`;
  const d = openDrawer('Emails to read', html`<form class="form" id="wk-ms-pick"><label class="check"><input type="checkbox" name="flagged" ${a.flagged ? 'checked' : ''}><span>Emails I flag, in any folder</span></label>
    <div><h3>Folders</h3><p class="small muted">Every email arriving in these is checked for requests. Choose up to 10. A folder of your own, such as Actions, works better than the whole inbox.</p>
      <ul class="wk-folders">${list.slice(0, 12).map(row)}</ul>${list.length > 12 ? html`<details class="p-det"><summary><strong class="pl-main">${list.length - 12} more folders</strong></summary><ul class="wk-folders">${list.slice(12).map(row)}</ul></details>` : ''}</div>
    <div class="btns"><button class="btn">Save</button></div></form>`);
  $('#wk-ms-pick', d).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => {
    const ids = $$('[name=folder]:checked', d).map((i) => i.value);
    if (ids.length > 10) throw new Error('Choose up to 10 folders.');
    must(await db.rpc('work_ms_choose', { p_flagged: e.target.flagged.checked, p_folders: ids.map((id) => { const f = folders.find((x) => x.id === id); return { id, name: f.name }; }) }));
    toast('Saved. New suggestions arrive within 15 minutes.'); d.close(); await changed(); }); });
}

// --------------------------------------------------------- today's meetings

const clock = (iso) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }).format(new Date(iso));
// Kept for five minutes in this tab, so ticking a task doesn't ask Microsoft again.
/** @type {{ day: string, at: number, who: string, list: any[] } | null} */
let today = null;
/** Fills in the meetings group in My day once the page is showing. */
export async function showMeetings(box, w) {
  const day = ukToday();
  if (!today || today.day !== day || today.who !== w.me || Date.now() - today.at > 3e5) {
    const a = await loadAccount(w);
    if (!a?.calendar || a.status !== 'ok') return;
    try { today = { day, at: Date.now(), who: w.me, list: (await ms('meetings', { day })).meetings }; }
    catch (e) { if (box.isConnected) { box.hidden = false; render(box, html`<p class="small muted">Your meetings didn't load. ${e.message}</p>`); } return; }
  }
  if (!box.isConnected || !today) return;
  const now = new Date().toISOString(), over = (m) => !m.all_day && m.end < now, left = today.list.filter((m) => !over(m));
  box.hidden = false;
  render(box, sectionGroup({ title: 'Meetings', meta: today.list.length ? `${left.length} of ${today.list.length} to go` : 'None today', open: left.length > 0, body: today.list.length ? html`<ul class="wk-list">${today.list.map((m) => html`<li class="wk-row ${over(m) ? 'is-closed' : ''}">
    <span class="wk-time">${m.all_day ? 'All day' : html`${clock(m.start)}<small>${clock(m.end)}</small>`}</span><span class="wk-open is-static"><span class="wk-title">${m.title}</span>${m.free ? html`<span class="small muted">Shown as free</span>` : ''}</span>
    <span class="wk-tags">${m.join && !over(m) ? html`<a class="btn secondary small" href="${m.join}" target="_blank" rel="noopener noreferrer">Join</a>` : ''}${m.link ? html`<a class="linkbtn small" href="${m.link}" target="_blank" rel="noopener noreferrer" ${raw('aria-label="Open in Outlook"')}>Outlook</a>` : ''}</span></li>`)}</ul>` : html`<p class="muted small wk-pad">Nothing in your calendar today.</p>` }));
}

// -------------------------------------------------------------- To Do

/** Choose To Do lists, then hand their open tasks over to be checked like a spreadsheet. @param {(sheet: { name: string, rows: string[][] }) => void} use */
export function chooseLists(lists, use) {
  const has = lists.filter((l) => l.tasks.length);
  if (!has.length) return toast('There are no open tasks in your To Do lists.', 'error');
  const d = openDrawer('Which lists?', html`<form class="form" id="wk-td"><p class="muted">Only open tasks come across. You check them all before anything is saved, and nothing changes in To Do.</p>
    <ul class="wk-folders">${has.map((l, i) => html`<li><label class="check"><input type="checkbox" name="list" value="${i}" ${l.shared ? '' : 'checked'}><span>${l.name} <span class="muted small">${l.tasks.length}${l.shared ? ', shared' : ''}</span></span></label></li>`)}</ul>
    <div class="btns"><button class="btn">Check these tasks</button></div></form>`);
  $('#wk-td', d).addEventListener('submit', (e) => { e.preventDefault();
    const rows = $$('[name=list]:checked', d).flatMap((i) => has[Number(i.value)].tasks.map((t) => [t.title, t.notes, t.due || '', t.started ? 'In progress' : 'To do', t.high ? 'High' : '']));
    if (!rows.length) return toast('Choose at least one list.', 'error');
    d.close(); use({ name: 'Microsoft To Do', rows: [['Task', 'Notes', 'Due date', 'Status', 'Priority'], ...rows] }); });
}
