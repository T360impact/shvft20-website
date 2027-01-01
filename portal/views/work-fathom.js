// Fathom in Athlete Lab: connecting your own account with your own key, choosing
// which meetings are read, and disconnecting. The key goes straight to the
// edge function work-fathom, which checks and encrypts it: it is never kept
// in the browser or shown again. Meetings are read by work-sync.
import { db, html, $, act, must, toast, pill, openDrawer, sectionGroup, fmtDateTime } from '../lib.js';

export const loadFathom = async (w) => must(await db.from('work_fathom_accounts').select('*').eq('user_id', w.me).maybeSingle());

async function connect(key, email) {
  const { error } = await db.functions.invoke('work-fathom', { body: { action: 'connect', key, email } });
  if (!error) return;
  let message = 'Fathom didn\'t answer. Please try again.';
  try { message = (await error.context.json()).error || message; } catch { /* keep the general message */ }
  throw new Error(message);
}

const connectForm = (a) => html`<form class="form" id="wk-fa-form" autocomplete="off">
  <ol class="wk-how"><li>In Fathom, open <a href="https://fathom.video/customize#api-access-header" target="_blank" rel="noopener noreferrer">User Settings, then API Access</a>.</li><li>Create a key and copy it.</li><li>Paste it here.</li></ol>
  <label class="f">Your Fathom key<input type="password" name="key" required minlength="10" maxlength="500" autocomplete="off" spellcheck="false"></label>
  <label class="f">The email address you use in Fathom<input type="email" name="email" required maxlength="320" autocomplete="email" value="${a?.email || ''}"></label>
  <p class="small muted">Treat the key like a password and never send it to anyone. It is encrypted here and can't be shown again. Athlete Lab only reads from Fathom.</p>
  <div class="btns"><button class="btn">${a ? 'Connect again' : 'Connect Fathom'}</button></div></form>`;
const privacy = html`<details class="learn wk-about"><summary>What is read and kept</summary><div>
  <p><strong>Meetings.</strong> To begin with, only meetings you recorded yourself. You can include meetings shared with you. Any meeting with one of your "leave out" words in its title is skipped, and its actions and transcript are never used.</p>
  <p><strong>Coaching calls are private.</strong> When "coach" or "coaching" is in the title, only your own actions come here. No words, names or link are kept, and the transcript is never read.</p>
  <p><strong>What is kept.</strong> Fathom writes the actions. Athlete Lab finds the words that were said at that moment, using fixed rules and no AI, and keeps those words, the action, who said it, the meeting's title and a link. The transcript is read and let go, never stored.</p>
  <p><strong>Who sees it.</strong> Suggestions are seen only by you, not your manager. If someone in the same meeting already has an action, it isn't suggested to you as well. Suggestions you don't deal with are deleted after 45 days.</p>
  <p><strong>Other people.</strong> Tell people when a meeting is being recorded, and that actions from it may become tasks.</p>
  <p><strong>Leaving.</strong> Disconnecting deletes the key and every meeting suggestion. Tasks you already added stay. Delete the key in Fathom too.</p></div></details>`;

/** The Fathom section of the Review page. */
export const fathomSection = (a) => {
  if (!a) return sectionGroup({ title: 'Fathom', meta: 'Not connected', body: html`<div class="wk-pad"><p>Suggests tasks from the actions agreed in your meetings.</p>${connectForm(null)}${privacy}</div>` });
  const ok = a.status === 'ok', off = html`<button type="button" class="btn secondary" id="wk-fa-off">Disconnect</button>`;
  return sectionGroup({ title: 'Fathom', meta: a.email, open: !ok, aside: ok ? pill('green', 'Connected', 'approved') : pill('red', 'Connect again', 'overdue'), body: html`<div class="wk-pad">
    ${ok ? html`<dl class="facts"><dt>Meetings</dt><dd>${a.shared ? 'Yours, and those shared with you' : 'Only ones you recorded'}</dd><dt>Left out</dt><dd>${a.leave_out.length ? `Titles with: ${a.leave_out.join(', ')}` : 'None'}</dd><dt>Last checked</dt><dd>${a.synced_at ? fmtDateTime(a.synced_at) : 'Within 30 minutes'}</dd></dl>
      <div class="btns"><button type="button" class="btn secondary" id="wk-fa-pick">Choose meetings</button>${off}</div>`
    : html`<p>Fathom no longer accepts your key, so nothing new is coming in. Create a new one to carry on.</p>${connectForm(a)}<div class="btns">${off}</div>`}${privacy}</div>` });
};
/** The same form in a drawer, for My day and the profile. @param {any} a @param {() => any} changed */
export function openFathom(a, changed) {
  const d = openDrawer('Connect Fathom', html`${connectForm(a)}${privacy}`);
  wireFathom(d, a, () => { d.close(); return changed(); });
}
/** @param {any} el @param {any} a @param {() => any} changed */
export function wireFathom(el, a, changed) {
  $('#wk-fa-form', el)?.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target;
    act(e.submitter, async () => { try { await connect(f.key.value.trim(), f.email.value.trim()); } finally { f.key.value = ''; }
      toast('Fathom is connected. Actions from the last week arrive within 30 minutes.'); await changed(); }); });
  $('#wk-fa-off', el)?.addEventListener('click', (e) => { if (confirm('Disconnect Fathom? Your meeting suggestions will be deleted. Tasks you added stay.')) act(e.currentTarget, async () => { must(await db.rpc('work_fathom_disconnect')); toast('Disconnected, and the key is deleted here. Delete it in Fathom too.'); await changed(); }); });
  $('#wk-fa-pick', el)?.addEventListener('click', () => {
    const d = openDrawer('Meetings to read', html`<form class="form" id="wk-fa-choose"><label class="check"><input type="checkbox" name="shared" ${a.shared ? 'checked' : ''}><span>Include meetings other people recorded and shared with me</span></label>
      <label class="f">Leave out meetings with these words in the title<textarea name="words" rows="6">${a.leave_out.join(', ')}</textarea><small class="muted">Separate them with commas. Keep one-to-ones, supervision and anything about a person's health, pay or conduct on this list.</small></label>
      <div class="btns"><button class="btn">Save</button></div></form>`);
    $('#wk-fa-choose', d).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => {
      must(await db.rpc('work_fathom_choose', { p_shared: e.target.shared.checked, p_leave_out: e.target.words.value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean) }));
      toast('Saved. It applies from the next check.'); d.close(); await changed(); }); });
  });
}
