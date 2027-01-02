// Athlete Lab: Grow4mation's own tasks. Staff only.
//   #/work            the front page: hello, today, our values (work-home.js)
//   #/work/day        My day
//   #/work/list       every task you can see, with filters
//   #/work/board      by status, drag or tap to move
//   #/work/calendar   tasks by due date, and your own routines
//   #/work/team       each person you manage
//   #/work/routines   repeating work, and how it's going
//   #/work/performance  figures, the weekly summary, reviews and one-to-ones
//   #/work/profile    goals, reviews, areas to improve and leave (work-profile.js)
//   #/work/people     the profiles of the people you lead
//   #/work/leave      time off: requests and the team calendar
//   #/work/review     suggestions from email and meetings, Microsoft 365 and Fathom
//   #/work/import     from Excel, CSV or To Do
//   #/work/settings   people and projects
//   #/work/t/<id>     My day with one task open (links in emails)
// Who sees which task is decided by the database (migration 20261231120000).
import { db, html, raw, render, $, $$, act, must, toast, icon, pill, openDrawer, sectionGroup, emptyState, fmtDate } from '../lib.js';
import { STATUS, PRIORITY, isOpen, ukToday, addDays, addMonths, byDue, groupByDue, workload, monthGrid, isLate, itemState, ITEM_STATE } from '../work.js';
import { openTask, newTask, needsTitle, setStatus, canEdit, statusOf, priorityOf, dueOf } from './work-task.js';
import importPage from './work-import.js';
import review, { countNew } from './work-review.js';
import { showMeetings } from './work-microsoft.js';
import { connectFirst } from './work-connect.js';
import { menuFor } from '../work-menu.js';
import labHome from './work-home.js';
import settings from './work-settings.js';
import performance from './work-performance.js';
import profile, { people } from './work-profile.js';
import leave from './work-leave.js';
import routinesPage, { loadDay, dayGroup, dayClick, loadJobs, openRoutine } from './work-routines.js';

const PAGE = 20;
const FINISHED_DAYS = 60;
const TASK = 'id, ref, title, owner_id, assigned_by, project_id, priority, due_date, status, blocked_reason, private, source, created_at, completed_at, updated_at';

// Every row, a thousand at a time (the most the database returns in one go).
async function all(query) {
  const out = [];
  for (let i = 0; ; i += 1000) { const rows = must(await query().range(i, i + 999)); out.push(...rows); if (rows.length < 1000) return out; }
}
export async function loadTasks() {
  const since = new Date(Date.now() - FINISHED_DAYS * 864e5).toISOString();
  const [open, closed] = await Promise.all([
    all(() => db.from('work_tasks').select(TASK).in('status', ['todo', 'in_progress', 'blocked']).order('ref')),
    all(() => db.from('work_tasks').select(TASK).in('status', ['done', 'cancelled']).gte('updated_at', since).order('ref'))]);
  return [...open, ...closed];
}

/** Who you are in Athlete Lab, everyone's names and your projects, with lookups. */
export async function loadWork() {
  const [w, leads, quote, held] = await Promise.all([db.rpc('work_me').then(must), db.rpc('work_led').then(must), db.rpc('work_quote_today'), db.from('work_people').select('user_id, job_title').range(0, 999)]);
  const jobs = Object.fromEntries((held.data || []).map((p) => [p.user_id, p.job_title])); // and without these
  w.leads = leads || [];
  w.quote = quote.data; // the pages work without one
  w.person = (id) => w.people.find((p) => p.id === id);
  w.name = (id) => w.person(id)?.name || 'Someone who has left';
  /** Their name with their job title, wherever it matters who is responsible. */
  w.titled = (id) => [w.name(id), jobs[id]].filter(Boolean).join(', ');
  w.project = (id) => w.projects.find((p) => p.id === id);
  w.manages = w.people.some((p) => p.mine && p.active);
  w.lead = w.role === 'admin' || w.role === 'manager';
  return w;
}

/** A task as one row: tick, title, who and project, then what matters. */
export const taskRow = (w, t, { who = true } = {}) => html`<li class="wk-row ${isOpen(t) ? '' : 'is-closed'}">
  ${canEdit(w, t) && t.status !== 'cancelled' ? html`<button type="button" class="wk-tick ${t.status === 'done' ? 'on' : ''}" data-tick="${t.id}" aria-pressed="${String(t.status === 'done')}" aria-label="${t.status === 'done' ? 'Reopen' : 'Mark done'}: ${t.title}">${raw(icon('check', 16))}</button>` : html`<span class="wk-tick off" aria-hidden="true"></span>`}
  <button type="button" class="wk-open" data-task="${t.id}"><span class="wk-title">${t.title}</span>
    <span class="small muted">${[`#${t.ref}`, who && w.name(t.owner_id), w.project(t.project_id)?.name, t.private && 'Private', t.status === 'blocked' && `Blocked: ${t.blocked_reason}`].filter(Boolean).join(' · ')}</span></button>
  <span class="wk-tags">${t.status === 'in_progress' || t.status === 'blocked' || t.status === 'cancelled' ? statusOf(t) : ''}${priorityOf(t)}${dueOf(t)}</span></li>`;

// The first 20 of a group; the rest one click away.
const rowList = (w, tasks, o) => html`<ul class="wk-list">${tasks.slice(0, PAGE).map((t) => taskRow(w, t, o))}</ul>
  ${tasks.length > PAGE ? html`<ul class="wk-list" hidden>${tasks.slice(PAGE).map((t) => taskRow(w, t, o))}</ul><button type="button" class="linkbtn small wk-more" data-more>Show ${tasks.length - PAGE} more</button>` : ''}`;
/** @param {any} w @param {string} title @param {any[]} tasks @param {{ open?: boolean, aside?: any, o?: any }} [opts] */
const group = (w, title, tasks, { open = false, aside = '', o = {} } = {}) => (tasks.length ? sectionGroup({ title, meta: `${tasks.length} task${tasks.length === 1 ? '' : 's'}`, open, aside, body: rowList(w, tasks, o) }) : '');

/** @param {any} el @param {string[]} parts */
export default async function work(el, parts) {
  const w = await loadWork();
  if (!w.in_work) {
    if (w.admin) { await loadJobs(w); render(el, html`<div id="wk-body" class="wk-suite"></div>`); return settings($('#wk-body', el), w, () => work(el, parts)); }
    render(el, html`<div class="panel"><h2>Athlete Lab</h2><p class="muted">Athlete Lab is for Grow4mation staff who have been added to it. Ask your manager for an invitation.</p></div>`);
    return;
  }
  // Microsoft 365 first, for everyone. It also finishes a sign-in on the way back.
  if (await connectFirst(el, w, () => work(el, parts))) return;
  const opened = parts[0] === 't' ? parts[1] : null;
  const view = opened ? 'day' : !parts[0] ? 'home' : VIEWS[parts[0]] ? parts[0] : 'day';
  const { tabs, label, pages } = menuFor(w, view), here = (x) => raw(x.on ? 'aria-current="page"' : '');
  render(el, html`<nav class="page-tabs wk-tabs" aria-label="Athlete Lab">${tabs.map((x) => html`<a href="${x.href}" ${here(x)}>${x.label}${x.key === 'review' ? html`<span class="wk-count" id="wk-new" hidden></span>` : ''}</a>`)}</nav>
    ${pages.length ? html`<nav class="wk-sub" aria-label="${label}">${pages.map((x) => html`<a href="${x.href}" ${here(x)}>${x.label}</a>`)}</nav>` : ''}
    ${['home', 'import', 'settings', 'routines', 'performance', 'review', 'profile', 'people', 'leave'].includes(view) ? '' : quickAdd(w)}<div id="wk-body" class="wk-suite"><p class="loading">Loading…</p></div>`);
  // On a phone both rows scroll sideways, so start with the open page in sight.
  $$('.wk-tabs, .wk-sub', el).forEach((bar) => { const on = $('[aria-current]', bar); if (on) bar.scrollLeft = on.offsetLeft - bar.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2; });
  const body = $('#wk-body', el);
  // How many suggestions are waiting. The page doesn't wait for it, or fail without it.
  const recount = () => countNew().then((n) => { const c = $('#wk-new', el); if (c) { c.hidden = !n; render(c, html`${n}<span class="sr-only"> to check</span>`); } }).catch(() => {});
  recount();
  let tasks = [], today = [];
  const paint = async () => { [tasks, today] = await Promise.all([loadTasks(), view === 'day' || view === 'home' ? loadDay(w) : []]); if (body.isConnected) VIEWS[view](body, w, tasks, refresh, today); };
  const refresh = () => paint().catch((e) => toast(e.message, 'error'));
  if (view === 'routines') return routinesPage(body, w);
  if (view === 'performance') return performance(body, w, parts.slice(1));
  if (view === 'profile') return profile(body, w, parts[1]);
  if (view === 'people') return people(body, w);
  if (view === 'leave') return leave(body, w);
  if (view === 'settings') { await loadJobs(w); return settings(body, w, () => work(el, parts)); }
  if (view === 'review') { tasks = await loadTasks(); return review(body, w, tasks, recount); }
  if (view === 'import') { tasks = await loadTasks(); return importPage(body, w, tasks); }

  // One set of listeners for every row and card, whichever view is showing.
  body.addEventListener('click', (e) => {
    if (dayClick(e, w, today, refresh)) return;
    const b = e.target.closest('[data-task], [data-tick], [data-more]');
    if (!b) return;
    if (b.dataset.task) return openTask(w, b.dataset.task, refresh);
    if (b.dataset.tick) { const t = tasks.find((x) => x.id === b.dataset.tick); b.disabled = true; return act(null, async () => { try { await setStatus(t, t.status === 'done' ? 'todo' : 'done'); } finally { b.disabled = false; } await paint(); }); }
    b.previousElementSibling.hidden = false; b.remove();
  });
  wireQuickAdd($('#wk-quick', el), w, refresh);
  await paint();
  if (opened) openTask(w, opened, refresh);
}

// ------------------------------------------------------------- quick add

const quickAdd = (w) => { const t = ukToday(); return html`<form class="wk-quick panel" id="wk-quick" autocomplete="off">
  <input name="title" maxlength="200" required placeholder="What needs doing?" aria-label="Add a task: what needs doing?">
  <select name="owner_id" aria-label="Who it's for">${w.people.filter((p) => p.active).sort((a, b) => Number(b.id === w.me) - Number(a.id === w.me)).map((p) => html`<option value="${p.id}">${p.id === w.me ? 'For me' : w.titled(p.id)}</option>`)}</select>
  <select name="when" required aria-label="When it's due"><option value="">Due when?</option><option value="${t}">Today</option><option value="${addDays(t, 1)}">Tomorrow</option><option value="${addDays(t, 7)}">In a week</option><option value="pick">Choose a date…</option></select>
  <input type="date" name="date" aria-label="Due date" hidden>
  <button class="btn">Add</button><button type="button" class="linkbtn small" id="wk-full">More details</button></form>`; };
function wireQuickAdd(form, w, refresh) {
  if (!form) return;
  needsTitle(form);
  const due = () => (form.when.value === 'pick' ? form.date.value : form.when.value) || null;
  form.when.addEventListener('change', () => { form.date.required = form.when.value === 'pick'; form.date.hidden = !form.date.required; if (!form.date.hidden) form.date.focus(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    act(e.submitter, async () => {
      const owner = form.owner_id.value;
      const { ref } = must(await db.rpc('work_save_task', { p_id: null, p: { title: form.title.value, owner_id: owner, due_date: due() } }));
      toast(owner === w.me ? `Added #${ref}.` : `Added #${ref} for ${w.name(owner)}.`);
      // Keep the person and date, so several can be added in a row.
      form.title.value = ''; form.title.focus(); refresh();
    });
  });
  $('#wk-full', form).addEventListener('click', () => newTask(w, { title: form.title.value, owner_id: form.owner_id.value, due_date: due() }, () => { form.title.value = ''; refresh(); }));
}

// ---------------------------------------------------------------- My day

function myDay(el, w, tasks, _refresh, routines) {
  const t = ukToday();
  const mine = tasks.filter((x) => x.owner_id === w.me);
  const g = groupByDue(mine, t);
  const doneToday = mine.filter((x) => x.completed_at && ukToday(new Date(x.completed_at)) === t);
  const going = [...g.soon, ...g.later, ...g.needs, ...g.none].filter((x) => x.status === 'in_progress');
  const rest = (list) => list.filter((x) => !going.includes(x));
  const o = { who: false };
  const first = (w.name(w.me) || '').split(' ')[0];
  const say = g.overdue.length ? `${g.overdue.length} late, ${g.today.length || 'nothing'} due today.` : g.today.length ? `${g.today.length} due today.` : 'Nothing due today.';
  render(el, html`<div class="page-head"><div><h1>${new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</h1><p>${first ? `${first}, ` : ''}${first ? say.charAt(0).toLowerCase() + say.slice(1) : say}</p></div></div>
    <div id="wk-meet" hidden></div>
    ${mine.some(isOpen) || doneToday.length || routines.length ? html`<div class="wk-groups">
      ${group(w, 'Late', g.overdue, { open: true, aside: pill('red', 'Do first'), o })}
      ${dayGroup(routines)}
      ${group(w, 'Today', g.today, { open: true, o })}
      ${group(w, 'In progress', going, { open: true, o })}
      ${group(w, 'Needs a date', rest(g.needs), { open: true, aside: pill('amber', 'Add one'), o })}
      ${group(w, 'Next 7 days', rest(g.soon), { open: !g.overdue.length && !g.today.length, o })}
      ${group(w, 'Later', rest(g.later), { o })}
      ${group(w, 'Private, no date', rest(g.none), { open: !g.overdue.length && !g.today.length && !g.soon.length, o })}
      ${group(w, 'Done today', doneToday, { o })}</div>`
    : html`<section class="panel">${emptyState('approved', 'You have no open tasks. Add one above, or bring yours in from a spreadsheet.', html`<a class="btn secondary" href="#/work/import">Import tasks</a>`)}</section>`}
    <details class="learn wk-about"><summary>What Athlete Lab records about you</summary><div>
      <p>Each task keeps a history: when it was added, started, blocked, passed on or finished, and by whom. How long a task took is worked out from that history, in your working hours only, leaving out your days off and bank holidays. Open any of your tasks to see its times.</p>
      <p>You, whoever gave you the task and your managers can see those times. Private tasks are seen only by you and never counted.</p>
      <p>Routines record when each one was ticked, or why it wasn't needed. You and your managers can see that. See <a href="#/work/routines">Routines</a> for your figures and how they're worked out.</p>
      <p>You and your managers can see totals from these, such as how many tasks you finished and how many were on time. One-to-one notes are read only by you and the manager you had it with. See <a href="#/work/performance">Performance</a> for yours. </p>
      <p>Your <a href="#/work/profile">profile</a> holds your monthly goals, areas to improve, annual leave, monthly reviews and your photo, if you add one. You, your managers and the platform's owner can see them. Athlete Lab admins can also see your photo, introduction and job details. Each month you can write a short self review, and your manager rates the month from 1 (Poor) to 5 (Elite executor). Athlete Lab suggests a rating from your tasks and routines, but your manager decides, and you can read it and reply. Nothing is decided automatically.</p>
      <p>Sick leave is seen only by you, your own manager and the platform's owner, and you never have to give a reason. Colleagues in your team see that you're off, not why. Your profile lists who has looked at your reviews and sick leave, and lets you download your data.</p>
      <p>Everyone connects Microsoft 365, and reading your email is your choice. Only you see the tasks it suggests, and your meetings are shown but never stored. The same goes for tasks suggested from Fathom: only you see them, and transcripts are never stored. If the platform's owner has turned on Teams activity, you, your managers, the owner and anyone the owner allows can see how long Teams showed you as active or away in your working hours. See <a href="#/work/performance/activity">Teams activity</a>.</p></div></details>`);
  showMeetings($('#wk-meet', el), w).catch(() => {});
}

// ------------------------------------------------------------------ list

// Filters stay as you move between the list and the board.
const filter = { q: '', who: '', project: '', status: 'open', priority: '' };
const filters = (w, tasks, withStatus) => html`<div class="filters wk-filters">
  <label class="f">Search<input type="search" data-f="q" value="${filter.q}" placeholder="Title or number"></label>
  <label class="f">Person<select data-f="who"><option value="">Everyone</option><option value="me" ${filter.who === 'me' ? 'selected' : ''}>Me</option><option value="by" ${filter.who === 'by' ? 'selected' : ''}>Assigned by me</option>
    ${w.people.filter((p) => p.id !== w.me && tasks.some((t) => t.owner_id === p.id)).map((p) => html`<option value="${p.id}" ${filter.who === p.id ? 'selected' : ''}>${p.name}</option>`)}</select></label>
  ${w.projects.length ? html`<label class="f">Project<select data-f="project"><option value="">All</option>${w.projects.map((p) => html`<option value="${p.id}" ${filter.project === p.id ? 'selected' : ''}>${p.name}</option>`)}</select></label>` : ''}
  ${withStatus ? html`<label class="f">Status<select data-f="status"><option value="open" ${filter.status === 'open' ? 'selected' : ''}>All open</option>${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}" ${filter.status === k ? 'selected' : ''}>${v}</option>`)}</select></label>` : ''}
  <label class="f">Priority<select data-f="priority"><option value="">All</option>${Object.entries(PRIORITY).map(([k, v]) => html`<option value="${k}" ${filter.priority === k ? 'selected' : ''}>${v}</option>`)}</select></label></div>`;
const matches = (w, withStatus) => (t) => { const q = filter.q.trim().toLowerCase().replace(/^#/, '');
  return (!q || t.title.toLowerCase().includes(q) || String(t.ref) === q) && (!filter.who || (filter.who === 'me' ? t.owner_id === w.me : filter.who === 'by' ? t.assigned_by === w.me && t.owner_id !== w.me : t.owner_id === filter.who))
    && (!filter.project || t.project_id === filter.project) && (!filter.priority || t.priority === filter.priority) && (!withStatus || (filter.status === 'open' ? isOpen(t) : t.status === filter.status)); };
function wireFilters(el, paint) {
  $$('[data-f]', el).forEach((i) => i.addEventListener(i.type === 'search' ? 'input' : 'change', () => { filter[i.dataset.f] = i.value; paint(); }));
}

function list(el, w, tasks) {
  render(el, html`${filters(w, tasks, true)}<div id="wk-out"></div>`);
  const paint = () => {
    const shown = tasks.filter(matches(w, true));
    const g = groupByDue(shown, ukToday());
    const closed = shown.filter((t) => !isOpen(t)).sort((a, b) => String(b.completed_at || b.created_at).localeCompare(String(a.completed_at || a.created_at)));
    render($('#wk-out', el), shown.length ? html`<div class="wk-groups">${group(w, 'Late', g.overdue, { open: true })}${group(w, 'Today', g.today, { open: true })}${group(w, 'Needs a date', g.needs, { open: true, aside: pill('amber', 'Add one') })}${group(w, 'Next 7 days', g.soon, { open: true })}
        ${group(w, 'Later', g.later, { open: !g.overdue.length && !g.today.length && !g.soon.length })}${group(w, 'Private, no date', g.none, { open: g.none.length === shown.length })}
        ${group(w, STATUS[filter.status] || 'Finished', closed, { open: true })}</div>${closed.length ? html`<p class="small muted" style="margin-top:12px">Showing the last ${FINISHED_DAYS} days.</p>` : ''}`
      : html`<section class="panel">${emptyState('empty', tasks.length ? 'Nothing matches those filters.' : 'No tasks yet. Add the first one above.')}</section>`);
  };
  wireFilters(el, paint); paint();
}

// ----------------------------------------------------------------- board

const COLS = ['todo', 'in_progress', 'blocked', 'done'];
function board(el, w, tasks, refresh) {
  const recent = addDays(ukToday(), -14);
  render(el, html`${filters(w, tasks, false)}<div class="wk-board" id="wk-out"></div>`);
  const out = $('#wk-out', el);
  const card = (t) => html`<li class="wk-card" ${raw(canEdit(w, t) ? 'draggable="true"' : '')} data-card="${t.id}"><button type="button" class="wk-open" data-task="${t.id}"><span class="wk-title">${t.title}</span>
      <span class="small muted">${[w.name(t.owner_id), w.project(t.project_id)?.name].filter(Boolean).join(' · ')}</span></button>
    <div class="wk-card-foot"><span class="wk-tags">${priorityOf(t)}${dueOf(t)}</span>${canEdit(w, t) ? html`<select class="wk-move" data-move="${t.id}" aria-label="Move ${t.title}">${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}" ${k === t.status ? 'selected' : ''}>${v}</option>`)}</select>` : ''}</div></li>`;
  const move = (id, status, back) => act(null, async () => { const t = tasks.find((x) => x.id === id); if (t.status === status) return; if (await setStatus(t, status)) refresh(); else back?.(); });
  const paint = () => {
    const shown = tasks.filter(matches(w, false));
    render(out, COLS.map((s) => { const list = shown.filter((t) => t.status === s && (s !== 'done' || (t.completed_at && ukToday(new Date(t.completed_at)) >= recent))).sort(s === 'done' ? (a, b) => b.completed_at.localeCompare(a.completed_at) : byDue);
      return html`<section class="wk-col" data-col="${s}" aria-label="${STATUS[s]}"><h2>${STATUS[s]} <span class="muted small">${list.length}</span></h2>
        <ul>${list.slice(0, PAGE).map(card)}</ul>${list.length > PAGE ? html`<ul hidden>${list.slice(PAGE).map(card)}</ul><button type="button" class="linkbtn small wk-more" data-more>Show ${list.length - PAGE} more</button>` : ''}
        ${list.length ? '' : html`<p class="small muted wk-none">${s === 'done' ? 'Nothing in the last two weeks.' : 'Nothing here.'}</p>`}</section>`; }));
    $$('[data-move]', out).forEach((sel) => sel.addEventListener('change', () => { const was = tasks.find((x) => x.id === sel.dataset.move).status; move(sel.dataset.move, sel.value, () => { sel.value = was; }); }));
    $$('[draggable]', out).forEach((c) => { c.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', c.dataset.card); e.dataTransfer.effectAllowed = 'move'; c.classList.add('is-drag'); }); c.addEventListener('dragend', () => c.classList.remove('is-drag')); });
    $$('[data-col]', out).forEach((col) => {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('is-over'); });
      col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('is-over'); });
      col.addEventListener('drop', (e) => { e.preventDefault(); col.classList.remove('is-over'); const id = e.dataTransfer.getData('text/plain'); if (tasks.some((t) => t.id === id)) move(id, col.dataset.col); });
    });
  };
  wireFilters(el, paint); paint();
}

// -------------------------------------------------------------- calendar

let month = null;
// Your own routines for the month on show. The database works out the days.
let mine = { month: '', list: [] };
const KEEP = 'wk-cal-routines';
const wanted = () => { try { return localStorage.getItem(KEEP) !== 'off'; } catch { return true; } };
const ROUTINE_TONE = { on_time: 'is-done', late: 'is-done', missed: 'is-late' };

function calendar(el, w, tasks, refresh) {
  month ||= ukToday().slice(0, 7);
  const weeks = monthGrid(month), all = weeks.flat(), shown = month;
  // Someone else's tasks chosen on the List: your routines aren't theirs.
  const fits = !filter.who || filter.who === 'me';
  paintCalendar(el, w, tasks, refresh, weeks, fits);
  if (!fits || !wanted()) return;
  db.rpc('work_routine_days', { p_from: all[0], p_to: all[all.length - 1] }).then(must).then((list) => { mine = { month: shown, list }; }, () => toast("Your routines didn't load. Tasks are still shown.", 'error'))
    .then(() => { if (el.isConnected && month === shown && mine.month === shown) paintCalendar(el, w, tasks, refresh, weeks, fits); });
}

function paintCalendar(el, w, tasks, refresh, weeks, fits) {
  const today = ukToday(), routines = fits && wanted() && mine.month === month ? mine.list : [];
  const held = el.contains(document.activeElement) ? /** @type {HTMLElement} */ (document.activeElement).dataset : {};
  const dated = tasks.filter((t) => t.due_date && t.status !== 'cancelled' && (!filter.who || matches(w, false)(t)));
  const on = (d) => dated.filter((t) => t.due_date === d).sort(byDue), again = (d) => routines.filter((r) => r.due_on === d);
  const tone = (r) => (isLate(r) ? 'is-late' : ROUTINE_TONE[itemState(r)] || '');
  const chip = (t) => html`<button type="button" class="wk-chip ${t.status === 'done' ? 'is-done' : t.due_date < today ? 'is-late' : ''}" data-task="${t.id}" title="${t.title} (${w.name(t.owner_id)})">${t.title}</button>`;
  const again1 = (r) => html`<button type="button" class="wk-chip is-routine ${tone(r)}" data-again="${r.routine_id}" title="${r.title} (routine)"><span class="sr-only">Routine: </span>${r.title}</button>`;
  const say = (r) => (isLate(r) ? pill('red', 'Late', 'overdue') : r.due_on > today || itemState(r) === 'open' ? '' : pill(itemState(r) === 'missed' ? 'red' : itemState(r) === 'late' ? 'amber' : 'green', ITEM_STATE[itemState(r)], itemState(r) === 'missed' ? 'overdue' : 'approved'));
  const row = (r) => html`<li class="wk-row"><button type="button" class="wk-open" data-again="${r.routine_id}"><span class="wk-title">${r.title}</span><span class="small muted">Routine</span></button><span class="wk-tags">${say(r)}</span></li>`;
  const days = weeks.flat().filter((d) => d.startsWith(month) && (on(d).length || again(d).length));
  const count = (n, word) => n && `${n} ${word}${n === 1 ? '' : 's'}`;
  const label = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(`${month}-01T12:00:00`));
  render(el, html`<div class="wk-cal-head"><h1>${label}</h1><div class="btns">${fits ? html`<label class="check"><input type="checkbox" id="wk-again" ${wanted() ? 'checked' : ''}> My routines</label>` : ''}<button type="button" class="btn secondary small" data-go="-1" aria-label="Previous month">Back</button><button type="button" class="btn secondary small" data-go="0">Today</button><button type="button" class="btn secondary small" data-go="1" aria-label="Next month">Next</button></div></div>
    <div class="wk-cal" role="table" aria-label="${label}"><div role="row" class="wk-cal-row wk-cal-days">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => html`<span role="columnheader">${d}</span>`)}</div>
      ${weeks.map((wk) => html`<div role="row" class="wk-cal-row">${wk.map((d) => { const l = [...on(d).map(chip), ...again(d).map(again1)]; return html`<div role="cell" class="wk-cell ${d.startsWith(month) ? '' : 'is-out'} ${d === today ? 'is-today' : ''}">
        <button type="button" class="wk-day" data-add="${d}" aria-label="Add a task due ${fmtDate(d)}">${Number(d.slice(8))}</button>${l.slice(0, 3)}${l.length > 3 ? html`<button type="button" class="linkbtn small" data-day="${d}">${l.length - 3} more</button>` : ''}</div>`; })}</div>`)}</div>
    <div class="wk-agenda wk-groups">${days.length ? days.map((d) => sectionGroup({ title: new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d}T12:00:00`)), meta: [count(on(d).length, 'task'), count(again(d).length, 'routine')].filter(Boolean).join(', '), open: d >= today && d <= addDays(today, 7),
      body: html`${on(d).length ? rowList(w, on(d)) : ''}${again(d).length ? html`<ul class="wk-list">${again(d).map(row)}</ul>` : ''}` }))
      : html`<p class="muted">Nothing due this month.</p>`}</div>`);
  const redraw = () => calendar(el, w, tasks, refresh);
  $('#wk-again', el)?.addEventListener('change', (e) => { try { localStorage.setItem(KEEP, e.target.checked ? 'on' : 'off'); } catch { /* not kept for next time */ } redraw(); $('#wk-again', el)?.focus(); });
  $$('[data-go]', el).forEach((b) => b.addEventListener('click', () => { month = b.dataset.go === '0' ? today.slice(0, 7) : addMonths(month, Number(b.dataset.go)); redraw(); }));
  $$('[data-add]', el).forEach((b) => b.addEventListener('click', () => newTask(w, { due_date: b.dataset.add }, refresh)));
  const openAgain = (root, before) => $$('[data-again]', root).forEach((b) => b.addEventListener('click', () => { before?.(); openRoutine(w, b.dataset.again, w.me, refresh); }));
  openAgain(el);
  $$('[data-day]', el).forEach((b) => b.addEventListener('click', () => { const d = openDrawer(fmtDate(b.dataset.day), html`<ul class="wk-list">${on(b.dataset.day).map((t) => html`<li class="wk-row"><button type="button" class="wk-open" data-pick="${t.id}"><span class="wk-title">${t.title}</span><span class="small muted">${w.name(t.owner_id)}</span></button><span class="wk-tags">${statusOf(t)}</span></li>`)}${again(b.dataset.day).map(row)}</ul>`);
    openAgain(d, () => d.close());
    $$('[data-pick]', d).forEach((p) => p.addEventListener('click', () => { d.close(); openTask(w, p.dataset.pick, refresh); })); }));
  // Drawn twice when routines arrive: keep the keyboard where it was.
  const was = Object.entries(held)[0];
  if (was) $$(`[data-${was[0]}]`, el).find((x) => x.dataset[was[0]] === was[1])?.focus({ preventScroll: true });
}

// ------------------------------------------------------------------ team

function team(el, w, tasks) {
  const t = ukToday();
  const people = w.people.filter((p) => p.mine && (p.active || tasks.some((x) => x.owner_id === p.id && isOpen(x)))).map((p) => ({ p, l: workload(tasks, p.id, t) }));
  const sum = (k) => people.reduce((n, x) => n + x.l[k], 0);
  const fig = (n, label, tone) => html`<span class="wk-fig ${n && tone ? `is-${tone}` : ''}"><b>${n}</b> ${label}</span>`;
  render(el, html`<div class="page-head"><div><h1>Your team</h1><p>${people.length} ${people.length === 1 ? 'person' : 'people'}, ${sum('open')} open task${sum('open') === 1 ? '' : 's'}${sum('overdue') ? `, ${sum('overdue')} late` : ''}${sum('blocked') ? `, ${sum('blocked')} blocked` : ''}.</p></div></div>
    <div class="wk-groups">${people.map(({ p, l }) => { const open = tasks.filter((x) => x.owner_id === p.id && isOpen(x)).sort(byDue);
      return sectionGroup({ title: !p.active ? `${p.name} (left Athlete Lab)` : p.waiting ? `${p.name} (still to join)` : p.name, meta: l.now.length ? `Now: ${l.now[0].title}${l.now.length > 1 ? ` and ${l.now.length - 1} more` : ''}` : l.open ? 'Nothing in progress' : 'No open tasks',
        aside: html`<span class="wk-figs">${fig(l.open, 'open')}${fig(l.overdue, 'late', 'red')}${fig(l.blocked, 'blocked', 'red')}${fig(l.week, 'due this week')}${fig(l.done, 'done in 7 days')}</span>`,
        body: open.length ? rowList(w, open, { who: false }) : html`<p class="muted small" style="padding:12px">No open tasks.</p>` }); })}</div>
    <p class="small muted" style="margin-top:16px">Private tasks aren't shown or counted here. The number of tasks doesn't say how big or urgent each one is.</p>`);
}

const VIEWS = { home: labHome, day: myDay, review, list, board, calendar, team, import: importPage, settings, routines: routinesPage, performance, profile, people, leave };
