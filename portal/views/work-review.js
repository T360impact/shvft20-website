// #/work/review: tasks suggested from your email and meetings, waiting for you
// to add, change or turn down, and your connections. Only you see your
// suggestions, and none of them is a task until you say so (the database
// makes the task: work_approve_suggestion, migration 20261231230000).
import { db, html, render, $, $$, formData, act, must, toast, pill, openDrawer, sectionGroup, emptyState, fmtDate } from '../lib.js';
import { sameAction, titleClear, isOpen, ukToday } from '../work.js';
import { taskFields, needsTitle, openTask } from './work-task.js';
import { loadAccount, accountSection, wireAccount, finishConnecting, cameFrom } from './work-microsoft.js';
import { loadFathom, fathomSection, wireFathom } from './work-fathom.js';

const PAGE = 10;
const loadNew = async () => must(await db.from('work_suggestions').select('*').eq('status', 'new').order('source_at', { ascending: false }).range(0, 199));
/** How many are waiting, for the tab. */
export async function countNew() { const { count } = await db.from('work_suggestions').select('id', { count: 'exact', head: true }).eq('status', 'new'); return count || 0; }

const start = (s) => ({ title: s.title, owner_id: s.owner_id, due_date: s.due_date, description: s.quote ? `From the ${s.source}: "${s.quote}"` : '' });
const BLANK = { email: 'You flagged this email, but no clear request was found in it. The title is only its subject, so say what needs doing.', meeting: 'Fathom noted this action, but the words themselves weren\'t found. Listen to that moment before adding it.', coaching: 'Your own action from a coaching call. Nothing else from the call comes here.' };

// What still has to be filled in before it can be added. An email's subject alone doesn't say what to do.
const missing = (s) => [(!titleClear(s.title) || (s.source === 'email' && !s.quote)) && 'what', !s.owner_id && 'who', !s.due_date && 'when'].filter(Boolean);
const ASK = { what: 'Say what needs doing', who: 'Choose who', when: 'Choose a date', 'who,when': 'Choose who and when' };

const group = (title, list, card) => (list.length ? sectionGroup({ title, meta: `${list.length} to check`, open: true, body: html`<ul class="wk-sugs">${list.slice(0, PAGE).map(card)}</ul>${list.length > PAGE ? html`<ul class="wk-sugs" hidden>${list.slice(PAGE).map(card)}</ul><button type="button" class="linkbtn small wk-more" data-more>Show ${list.length - PAGE} more</button>` : ''}` }) : '');

/** @param {any} el @param {any} w @param {any[]} tasks @param {() => void} recount */
export default async function review(el, w, tasks, recount) {
  const back = await finishConnecting();
  if (back) {
    toast(back.text, back.ok ? undefined : 'error');
    const from = cameFrom();
    if (back.ok && from) return location.replace(from);
  }
  const paint = async () => {
    const [list, account, fathom] = await Promise.all([loadNew(), loadAccount(w), loadFathom(w)]);
    if (!el.isConnected) return;
    // The same thing asked twice, or already a task: say so, and let them decide.
    const like = (s) => tasks.find((t) => isOpen(t) && sameAction(t.title, s.title)) || null;
    const twin = (s) => list.find((x) => x !== s && sameAction(x.title, s.title));
    const card = (s) => { const need = missing(s), t = like(s), same = t ? null : twin(s); return html`<li class="wk-sug" data-s="${s.id}">
      <h3>${s.title}</h3>${s.quote ? html`<blockquote>${s.quote}</blockquote>` : html`<p class="small muted">${BLANK[s.source === 'meeting' && s.source_title === 'Coaching call' ? 'coaching' : s.source]}</p>`}
      <p class="small muted">${[s.source_from && `${s.source === 'meeting' ? 'Said by' : 'From'} ${s.source_from}`, s.source_title, s.source_at && fmtDate(ukToday(new Date(s.source_at)))].filter(Boolean).join(' · ')}${s.source_link ? html` · <a href="${s.source_link}" target="_blank" rel="noopener noreferrer">${s.source === 'meeting' ? 'Hear it in Fathom' : 'Open the email'}</a>` : ''}</p>
      <p class="wk-tags">${need.includes('what') ? pill('amber', 'Title not clear') : ''}${s.owner_id ? pill('blue', s.owner_id === w.me ? 'For you' : `For ${w.titled(s.owner_id)}`) : pill('amber', 'Not clear who\'s responsible')}${s.due_date ? pill(s.due_date < ukToday() ? 'red' : 'blue', `Due ${fmtDate(s.due_date)}`) : pill('amber', 'No due date given')}</p>
      ${t ? html`<p class="small warn-text">This looks like a task you already have: <button type="button" class="linkbtn small" data-task="${t.id}">#${t.ref} ${t.title}</button></p>` : same ? html`<p class="small warn-text">This looks like another suggestion here, from ${same.source === 'meeting' ? 'a meeting' : 'an email'}: ${same.title}</p>` : ''}
      <div class="btns">${!need.length ? html`<button type="button" class="btn small" data-add="${s.id}">Add task</button>` : ''}<button type="button" class="btn ${need.length ? '' : 'secondary'} small" data-edit="${s.id}">${!need.length ? 'Change first' : ASK[need.join()] || 'Fill in what\'s missing'}</button><button type="button" class="btn secondary small" data-no="${s.id}">Not a task</button></div></li>`; };
    render(el, html`<div class="page-head"><div><h1>Suggested</h1><p>${list.length ? `${list.length} suggested task${list.length === 1 ? '' : 's'}. Nothing is added until you say so.` : 'Tasks suggested from your email and meetings wait here for you to check.'}</p></div></div>
      <div class="wk-groups">${list.length ? [['From your meetings', 'meeting'], ['From your email', 'email']].map(([title, k]) => group(title, list.filter((s) => s.source === k), card))
        : (account?.mail && account.status === 'ok') || fathom?.status === 'ok' ? html`<section class="panel">${emptyState('approved', !(account?.mail && account.status === 'ok') ? 'Nothing to check. Actions from your meetings arrive within 30 minutes of Fathom finishing them.' : account.flagged ? 'Nothing to check. Flag an email in Outlook and it will show here within 15 minutes.' : 'Nothing to check. Emails in the folders you chose are looked at every 15 minutes.')}</section>` : ''}
        ${accountSection(account)}${fathomSection(fathom)}</div>`);
    const redo = () => { recount(); return paint(); };
    wireAccount(el, account, redo); wireFathom(el, fathom, redo);
    const find = (b, k) => list.find((s) => s.id === b.dataset[k]);
    const done = async () => { recount(); await paint(); };
    const approve = async (s, p) => { const { ref } = must(await db.rpc('work_approve_suggestion', { p_id: s.id, p })); tasks.push({ id: s.id, ref, title: p.title, status: 'todo' }); toast(`Added #${ref}${p.owner_id === w.me ? '' : ` for ${w.name(p.owner_id)}`}.`); };
    $$('[data-more]', el).forEach((b) => b.addEventListener('click', () => { b.previousElementSibling.hidden = false; b.remove(); }));
    $$('[data-task]', el).forEach((b) => b.addEventListener('click', () => openTask(w, b.dataset.task, () => {})));
    $$('[data-add]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => { const s = find(b, 'add'); await approve(s, start(s)); await done(); })));
    $$('[data-no]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => { must(await db.rpc('work_reject_suggestion', { p_id: b.dataset.no })); toast('Removed. It won\'t be suggested again.'); await done(); })));
    $$('[data-edit]', el).forEach((b) => b.addEventListener('click', () => { const s = find(b, 'edit');
      const d = openDrawer('Add this task', html`${s.quote ? html`<blockquote class="wk-quote">${s.quote}</blockquote>` : ''}<form class="form" id="wk-sf">${taskFields(w, start(s))}<div class="btns"><button class="btn">Add task</button></div></form>`);
      const f = $('#wk-sf', d);
      needsTitle(f);
      // Never assumed: they pick the person themselves.
      if (!s.owner_id) { f.owner_id.insertAdjacentHTML('afterbegin', '<option value="">Choose…</option>'); f.owner_id.value = ''; f.owner_id.required = true; }
      f.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { await approve(s, formData(f)); d.close(); await done(); }); }); }));
  };
  await paint();
}
