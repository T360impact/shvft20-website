// Athlete Lab's routines: things done again and again, kept apart from tasks.
//   My day shows today's (dayGroup); #/work/routines shows how they're going,
//   for you and the people you manage, and is where they are set up.
// The database decides who sees and does what (migration 20261231150000).
import { loadAccount, startMicrosoft } from './work-microsoft.js';
import { db, html, raw, render, $, $$, formData, act, must, toast, icon, pill, openDrawer, sectionGroup, emptyState, fmtDate, fmtDateTime } from '../lib.js';
import { DAY_NAMES, ITEM_STATE, PERIODS, period, repeats, frequency, fromDate, pattern, itemState, isLate, dayItems, rates, ukToday } from '../work.js';

const TONE = { on_time: ['green', 'approved'], late: ['amber', 'due'], missed: ['red', 'overdue'], not_needed: ['grey', 'rejected'], open: ['blue', 'waiting'] };
const stateOf = (i) => (isLate(i) ? pill('red', 'Late', 'overdue') : pill(TONE[itemState(i)][0], ITEM_STATE[itemState(i)], TONE[itemState(i)][1]));
const day = (d) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' }).format(d).replace(',', '');
const ukTime = (iso) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }).format(new Date(iso));
// The last day it can still be ticked: it closes at midnight.
const lastDay = (i) => day(new Date(Date.parse(i.closes_at) - 1));

const loadRoutines = async () => must(await db.from('work_routines').select('*').order('title').range(0, 999));
/** Job roles and who holds them. */
export async function loadJobs(w) {
  // What an Athlete Lab admin sets up for profiles and leave. Nobody else can load it.
  if (w.admin) w.setup = must(await db.rpc('work_staff_setup'));
  const [jobs, held] = await Promise.all([db.from('work_job_roles').select('id, name').order('name').then(must), db.from('work_job_role_people').select('role_id, user_id').range(0, 999).then(must)]);
  w.jobs = jobs.map((j) => ({ ...j, members: held.filter((h) => h.role_id === j.id).map((h) => h.user_id) }));
}

// ---------------------------------------------------------------- My day

/** Your routines for today, and late ones that can still be ticked. */
export async function loadDay(w) {
  const [routines, items] = await Promise.all([loadRoutines(), db.from('work_routine_items').select('*').eq('user_id', w.me).gte('closes_at', new Date().toISOString()).range(0, 999).then(must)]);
  return dayItems(items, ukToday()).map((i) => ({ ...i, routine: routines.find((r) => r.id === i.routine_id) })).filter((i) => i.routine);
}
const itemRow = (i) => { const s = itemState(i), done = !!i.done_at;
  return html`<li class="wk-row ${s === 'open' ? '' : 'is-closed'}">
    ${s === 'not_needed' ? html`<span class="wk-tick off" aria-hidden="true"></span>` : html`<button type="button" class="wk-tick ${done ? 'on' : ''}" data-routine-tick="${i.id}" aria-pressed="${String(done)}" aria-label="${done ? 'Untick' : 'Mark done'}: ${i.routine.title}">${raw(icon('check', 16))}</button>`}
    <button type="button" class="wk-open" data-routine="${i.routine_id}"><span class="wk-title">${i.routine.title}</span>
      <span class="small muted">${[i.due_on !== ukToday() && `For ${day(new Date(`${i.due_on}T12:00:00Z`))}`, isLate(i) && `can be ticked until the end of ${lastDay(i)}`, i.skip_reason ? `Not needed: ${i.skip_reason}` : s === 'not_needed' && 'Off work that day', i.routine.private && 'Private'].filter(Boolean).join(' · ') || repeats({ ...i.routine, due_time: null })}</span></button>
    <span class="wk-tags">${s === 'open' && !isLate(i) ? (i.routine.due_time ? pill('blue', `By ${ukTime(i.due_at)}`, 'due') : '') : stateOf(i)}</span></li>`; };
export const dayGroup = (items) => { if (!items.length) return '';
  const needed = items.filter((i) => itemState(i) !== 'not_needed'), done = needed.filter((i) => i.done_at).length, late = items.filter((i) => isLate(i)).length;
  return sectionGroup({ title: 'Routines', meta: `${done} of ${needed.length} done`, open: done < needed.length, aside: late ? pill('red', `${late} late`, 'overdue') : '', body: html`<ul class="wk-list">${items.map(itemRow)}</ul>` }); };
/** Clicks on the rows above. Returns true if it was one of ours. */
export function dayClick(e, w, items, refresh) {
  const b = e.target.closest('[data-routine-tick], [data-routine]');
  if (!b) return false;
  if (b.dataset.routine) openRoutine(w, b.dataset.routine, w.me, refresh);
  else { const i = items.find((x) => x.id === b.dataset.routineTick); b.disabled = true;
    act(null, async () => { try { must(await db.rpc('work_routine_tick', { p_item: i.id, p_done: !i.done_at })); toast(i.done_at ? 'Unticked.' : 'Done. Nice work.'); } finally { b.disabled = false; } await refresh(); }); }
  return true;
}

// ------------------------------------------------- one person's routine

const may = (w, r) => r.created_by === w.me || (!r.private && w.role === 'admin');
const forWhom = (w, given) => given.map((g) => (g.role_id ? w.jobs.find((j) => j.id === g.role_id)?.name || 'A job role' : g.user_id === w.me ? 'You' : w.name(g.user_id))).join(', ');
const percent = (n) => (n == null ? '–' : `${n}%`);
const streakText = (n) => (n ? `${n} in a row` : 'No streak yet');

/** Someone's recent record for one routine. @param {any} w @param {string} id @param {string} who @param {() => any} [changed] */
export async function openRoutine(w, id, who, changed) {
  const d = openDrawer('Routine', html`<div id="wk-task"><p class="loading">Loading…</p></div>`);
  d.classList.add('wk-drawer');
  let dirty = false;
  d.addEventListener('close', () => { if (dirty) changed?.(); });
  const box = $('#wk-task', d), t = ukToday();
  const load = async () => {
    const [from, to] = period('d90', t);
    const [r, items, figures] = await Promise.all([db.from('work_routines').select('*').eq('id', id).maybeSingle().then(must),
      db.from('work_routine_items').select('*').eq('routine_id', id).eq('user_id', who).order('due_on', { ascending: false }).range(0, 59).then(must), db.rpc('work_routine_figures', { p_from: from, p_to: to }).then(must)]);
    if (!r) { render(box, html`<p class="muted">This routine isn't available to you.</p>`); return; }
    const f = figures.find((x) => x.routine_id === id && x.user_id === who);
    const g = rates(f ? [f] : []);
    const mine = who === w.me, boss = !!w.person(who)?.mine;
    const line = (i) => { const s = itemState(i), open = Date.now() < Date.parse(i.closes_at), can = !i.done_at && (boss || (mine && open));
      return html`<li><span><strong>${day(new Date(`${i.due_on}T12:00:00Z`))}</strong> <span class="small muted">${i.done_at ? `Ticked ${fmtDateTime(i.done_at)}` : i.skip_reason || (i.off_work ? 'Off work that day' : isLate(i) ? `Can be ticked until the end of ${lastDay(i)}` : '')}</span></span>
        <span class="wk-tags">${stateOf(i)}${can ? html`<button type="button" class="linkbtn small" data-${s === 'not_needed' ? 'back' : 'skip'}="${i.id}">${s === 'not_needed' ? 'Undo' : 'Not needed'}</button>` : ''}</span></li>`; };
    render(box, html`<div class="wk-t-head"><p class="small muted">${mine ? (r.private ? 'Private to you' : 'Your routine') : w.name(who)}${r.stopped_at ? ' · Stopped' : ''}</p><h3 class="wk-t-title">${r.title}</h3><p class="muted">${repeats(r)}</p></div>
      ${r.description ? html`<p class="prose">${r.description}</p>` : ''}
      <dl class="facts"><dt>Streak</dt><dd>${streakText(f?.streak)}${f?.best > (f?.streak || 0) ? ` (best ${f.best})` : ''}</dd><dt>Last 90 days</dt><dd>${g.counted ? `${percent(g.done)} done, ${percent(g.onTime)} on time` : 'No figures yet'}</dd>
        <dt>That is</dt><dd>${[`${g.on_time} on time`, `${g.late} late`, `${g.missed} missed`, `${g.not_needed} not needed`].join(', ')}</dd></dl>
      <section><h3>Recent</h3>${items.length ? html`<ul class="wk-steps">${items.slice(0, 10).map(line)}</ul>${items.length > 10 ? html`<details class="p-det"><summary><strong class="pl-main">Earlier</strong></summary><ul class="wk-steps">${items.slice(10).map(line)}</ul></details>` : ''}` : html`<p class="muted small">Nothing yet. The first one will be in My day when it's due.</p>`}</section>
      <p class="small muted">Done late still counts as done and keeps a streak going. A missed one ends it. Not needed ones are left out of the percentages.${mine ? ' You can mark one as not needed while it can still be ticked; after that only your manager can.' : ''}</p>`);
    $$('[data-skip]', box).forEach((b) => b.addEventListener('click', () => act(b, async () => { const why = await askWhy(r.title); if (!why) return; must(await db.rpc('work_routine_skip', { p_item: b.dataset.skip, p_reason: why })); toast('Marked as not needed.'); dirty = true; await load(); })));
    $$('[data-back]', box).forEach((b) => b.addEventListener('click', () => act(b, async () => { must(await db.rpc('work_routine_skip', { p_item: b.dataset.back, p_reason: null })); toast('Put back.'); dirty = true; await load(); })));
  };
  try { await load(); } catch (e) { render(box, html`<p class="muted">That didn't load: ${e.message}</p>`); }
}
const askWhy = (title) => new Promise((ok) => {
  let answer = null;
  const d = openDrawer('Why isn\'t it needed?', html`<p class="muted">${title}</p><form class="form" id="wk-why"><label class="f">Reason<input name="reason" maxlength="300" required placeholder="For example: on leave, or office closed"></label>
    <div class="btns"><button class="btn">Mark as not needed</button><button type="button" class="btn secondary" data-close>Go back</button></div></form>`);
  $('input', d).focus();
  $('#wk-why', d).addEventListener('submit', (e) => { e.preventDefault(); answer = formData(e.target).reason; if (answer) d.close(); });
  d.addEventListener('close', () => ok(answer));
});

// ------------------------------------------------------------ setting up

const FREQ = { daily: 'Every day', weekdays: 'Every weekday (Monday to Friday)', days: 'On certain days each week', weekly: 'Once a week', fortnightly: 'Every 2 weeks', monthly: 'Once a month', months2: 'Every 2 months', quarterly: 'Every 3 months', halfyearly: 'Every 6 months', yearly: 'Once a year', custom: 'Something else' };
/** @param {any} w @param {any} r null to add one @param {any[]} given who it's for now @param {() => any} done */
function editRoutine(w, r, given, done) {
  const has = (k, id) => given.some((g) => g[k] === id);
  const people = w.people.filter((p) => has('user_id', p.id) || (p.active && (p.id === w.me || p.mine || w.role === 'admin'))).sort((a, b) => Number(b.id === w.me) - Number(a.id === w.me));
  const jobs = w.jobs.filter((j) => has('role_id', j.id) || w.role === 'admin');
  const freq = frequency(r || {}), days = r?.days || [];
  const opt = (v, label, on) => html`<option value="${v}" ${on ? 'selected' : ''}>${label}</option>`;
  const d = openDrawer(r ? 'Change this routine' : 'Add a routine', html`<form class="form" id="wk-r">
    <label class="f">What needs doing<input name="title" required maxlength="200" value="${r?.title || ''}" placeholder="For example: check the shared inbox"></label>
    <div class="fields"><label class="f">How often<select name="freq">${Object.entries(FREQ).map(([k, v]) => opt(k, v, k === freq))}</select></label>
      <label class="f" data-on="weekly">On<select name="weekday">${DAY_NAMES.map((n, i) => opt(i + 1, n, days[0] === i + 1))}</select></label>
      <label class="f" data-on="first">First due on<input type="date" name="first_on" value="${r?.starts_on || ukToday()}" required></label></div>
    <div class="fields" data-on="custom"><label class="f">Every<input type="number" name="every" min="1" max="12" value="${r?.every || 2}" required></label><label class="f">Days, weeks or months<select name="unit">${[['day', 'days'], ['week', 'weeks'], ['month', 'months']].map(([k, v]) => opt(k, v, k === (r?.unit || 'week')))}</select></label></div>
    <fieldset data-on="days"><legend>On these days</legend><div class="checks">${DAY_NAMES.map((n, i) => html`<label class="check"><input type="checkbox" name="days" data-multi="1" value="${i + 1}" ${days.includes(i + 1) ? 'checked' : ''}> ${n.slice(0, 3)}</label>`)}</div></fieldset>
    <label class="f" data-on="monthly">Day of the month<select name="month_day">${Array.from({ length: 31 }, (_, i) => opt(i + 1, i === 30 ? 'Last day' : `${i + 1}`, (r?.month_day || 1) === i + 1))}</select></label>
    <label class="f">Finish by (optional)<input type="time" name="due_time" value="${r?.due_time?.slice(0, 5) || ''}"></label>
    <p class="small muted">Leave the time empty for any time that day. If it falls on someone's day off or a bank holiday, it moves to their next working day.</p>
    ${r ? '' : html`<label class="check"><input type="checkbox" name="private"> Private: only I can see it</label>`}
    ${r?.private ? html`<p class="small muted">This routine is private to you.</p>` : html`<fieldset data-who><legend>Who it's for</legend><div class="checks">${people.map((p) => html`<label class="check"><input type="checkbox" name="people" data-multi="1" value="${p.id}" ${(r ? has('user_id', p.id) : p.id === w.me) ? 'checked' : ''}> ${p.id === w.me ? 'Me' : p.name}</label>`)}</div></fieldset>
      ${jobs.length ? html`<fieldset data-who><legend>Or anyone with this job role</legend><div class="checks">${jobs.map((j) => html`<label class="check"><input type="checkbox" name="roles" data-multi="1" value="${j.id}" ${has('role_id', j.id) ? 'checked' : ''}> ${j.name}</label>`)}</div></fieldset>` : ''}`}
    <details class="p-det"><summary><strong class="pl-main">Notes and dates</strong></summary><label class="f">Notes<textarea name="description" rows="3" maxlength="8000">${r?.description || ''}</textarea></label>
      <div class="fields"><label class="f" data-on="starts">Starts<input type="date" name="starts_on" value="${r?.starts_on || ukToday()}"></label><label class="f">Ends (optional)<input type="date" name="ends_on" value="${r?.ends_on || ''}"></label></div></details>
    <div class="btns"><button class="btn">${r ? 'Save' : 'Add routine'}</button>${r ? html`<button type="button" class="btn secondary" id="wk-r-stop">Stop it</button>${r.private ? html`<button type="button" class="btn danger" id="wk-r-del">Delete</button>` : ''}` : ''}</div>
    ${r ? html`<p class="small muted">Changes apply from today. Anything already ticked, late or missed stays as it was.</p>` : ''}</form>`);
  d.classList.add('wk-drawer');
  const f = $('#wk-r', d);
  const sync = () => {
    const v = f.freq.value, u = f.unit.value;
    const on = { weekly: v === 'weekly', custom: v === 'custom', days: v === 'days' || (v === 'custom' && u === 'week'), first: fromDate(v), starts: !fromDate(v), monthly: v === 'monthly' || (v === 'custom' && u === 'month') };
    $$('[data-on]', f).forEach((x) => { x.hidden = !on[x.dataset.on]; });
    f.every.disabled = v !== 'custom'; f.first_on.disabled = !fromDate(v); f.starts_on.disabled = fromDate(v);
    const hide = !!f.elements.private?.checked;
    $$('[data-who]', f).forEach((x) => { x.hidden = hide; x.disabled = hide; });
  };
  f.addEventListener('change', sync); sync();
  if (!r) $('[name=title]', f).focus();
  const finish = (said) => { toast(said); d.close(); done(); };
  f.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => {
    const { freq: _f, weekday: _w, unit: _u, every: _e, days: _d, month_day: _m, first_on: _o, ...rest } = formData(f);
    must(await db.rpc('work_save_routine', { p_id: r?.id || null, p: { ...rest, ...pattern(formData(f)) } })); finish(r ? 'Saved.' : 'Routine added.'); }); });
  $('#wk-r-stop', d)?.addEventListener('click', (e) => { if (confirm('Stop this routine? It leaves everyone\'s My day. Its record is kept, and you can start it again.')) act(e.currentTarget, async () => { must(await db.rpc('work_stop_routine', { p_id: r.id, p_stop: true })); finish('Stopped.'); }); });
  $('#wk-r-del', d)?.addEventListener('click', (e) => { if (confirm('Delete this private routine and its record for good?')) act(e.currentTarget, async () => { must(await db.rpc('work_delete_private_routine', { p_id: r.id })); finish('Deleted.'); }); });
}

// ------------------------------------------------------------------ page

let shown = 'd30';
/** @param {any} el @param {any} w */
export default async function routines(el, w) {
  const [from, to] = period(shown, ukToday());
  const [list, given, figures, , account] = await Promise.all([loadRoutines(), db.from('work_routine_people').select('routine_id, user_id, role_id').range(0, 999).then(must), db.rpc('work_routine_figures', { p_from: from, p_to: to }).then(must), loadJobs(w), loadAccount(w)]);
  if (!el.isConnected) return;
  // Routines in their own Outlook calendar: on, or how to turn it on.
  const linked = account?.status === 'ok', inOutlook = linked && account.routines;
  const again = () => routines(el, w).catch((e) => toast(e.message, 'error'));
  const fig = (v, label, tone) => html`<span class="wk-fig ${tone ? `is-${tone}` : ''}"><b>${v}</b> ${label}</span>`;
  const row = (f) => { const g = rates([f]);
    return html`<li class="wk-row"><button type="button" class="wk-open" data-open="${f.routine_id}" data-who="${f.user_id}"><span class="wk-title">${f.title}</span><span class="small muted">${[streakText(f.streak), f.best > f.streak && `best ${f.best}`, f.not_needed && `${f.not_needed} not needed`, f.private && 'Private'].filter(Boolean).join(' · ')}</span></button>
      <span class="wk-figs">${g.counted ? html`${fig(percent(g.done), 'done')}${fig(percent(g.onTime), 'on time')}${fig(g.missed, 'missed', g.missed ? 'red' : '')}` : html`<span class="small muted">No figures yet</span>`}</span></li>`; };
  const summary = (rows) => { const g = rates(rows); return html`<span class="wk-figs">${g.counted ? html`${fig(percent(g.done), 'done')}${fig(percent(g.onTime), 'on time')}${fig(g.missed, 'missed', g.missed ? 'red' : '')}` : ''}</span>`; };
  const mine = figures.filter((f) => f.user_id === w.me);
  const team = w.people.filter((p) => p.mine).map((p) => ({ p, rows: figures.filter((f) => f.user_id === p.id) })).filter((x) => x.rows.length);
  const whoFor = (r) => forWhom(w, given.filter((g) => g.routine_id === r.id));
  const setRow = (r) => html`<li class="wk-row"><span class="wk-open is-static"><span class="wk-title">${r.title}</span><span class="small muted">${[repeats(r), whoFor(r) && `for ${whoFor(r)}`, r.private && 'Private', r.ends_on && `until ${fmtDate(r.ends_on)}`].filter(Boolean).join(' · ')}</span></span>
    ${may(w, r) ? html`<button type="button" class="btn secondary small" data-${r.stopped_at ? 'start' : 'edit'}="${r.id}">${r.stopped_at ? 'Start again' : 'Change'}</button>` : ''}</li>`;
  const live = list.filter((r) => !r.stopped_at), stopped = list.filter((r) => r.stopped_at);
  const count = (n) => `${n} routine${n === 1 ? '' : 's'}`;
  render(el, html`<div class="page-head"><div><h1>Routines</h1><p>Things done again and again. They're counted apart from tasks.</p></div>
      <div class="btns"><select id="wk-period" aria-label="Period">${Object.entries(PERIODS).map(([k, v]) => html`<option value="${k}" ${k === shown ? 'selected' : ''}>${v}</option>`)}</select><button type="button" class="btn" id="wk-add-r">Add a routine</button></div></div>
    <section class="panel wk-todo"><div><h2>Outlook calendar</h2><p class="muted">${inOutlook ? (account.routines_synced_at ? 'Your routines are in Outlook and Teams too, in the Athlete Lab calendar. Changes show there within about 5 minutes.' : 'Your routines will be in Outlook and Teams within 5 minutes, in the Athlete Lab calendar.') : 'See your routines in Outlook and Teams too, in a calendar of their own. You sign in on Microsoft\'s own page.'}</p></div>${inOutlook ? html`<a class="btn secondary" href="#/work/review">Settings</a>` : html`<button type="button" class="btn secondary" id="wk-r-outlook">Show in Outlook</button>`}</section>
    ${list.length ? html`<div class="wk-groups">
      ${mine.length ? sectionGroup({ title: 'How yours are going', meta: count(mine.length), open: true, aside: summary(mine.filter((f) => !f.private)), body: html`<ul class="wk-list">${mine.map(row)}</ul>` }) : ''}
      ${team.map(({ p, rows }) => sectionGroup({ title: p.active ? p.name : `${p.name} (left Athlete Lab)`, meta: count(rows.length), aside: summary(rows), body: html`<ul class="wk-list">${rows.map(row)}</ul>` }))}
      ${live.length ? sectionGroup({ title: 'Routines set up', meta: count(live.length), open: !mine.length && !team.length, body: html`<ul class="wk-list">${live.map(setRow)}</ul>` }) : ''}
      ${stopped.length ? sectionGroup({ title: 'Stopped', meta: count(stopped.length), body: html`<ul class="wk-list">${stopped.map(setRow)}</ul>` }) : ''}</div>`
    : html`<section class="panel">${emptyState('empty', 'No routines yet. Add something you do every day, week or month, and it will be in My day whenever it\'s due.')}</section>`}
    <details class="learn wk-about"><summary>How the figures are worked out</summary><div>
      <p>Done is every one that was ticked, on time or late, out of all that were due in the period. On time is those ticked by the time they were due. One that isn't ticked can still be done late until the next one is due, or the end of the next working day if that's later, up to 31 days. After that it's missed.</p>
      <p>Not needed ones, and ones that can still be ticked, aren't in the percentages. Streaks count back over all time. You and your managers can see these figures; private routines are seen only by you.</p></div></details>`);
  $('#wk-period', el).addEventListener('change', (e) => { shown = e.target.value; again(); });
  $('#wk-r-outlook', el)?.addEventListener('click', (e) => act(e.currentTarget, () => startMicrosoft({ mail: account ? account.mail : true, calendar: true, routines: true }, '#/work/routines')));
  $('#wk-add-r', el).addEventListener('click', () => editRoutine(w, null, [], again));
  $$('[data-open]', el).forEach((b) => b.addEventListener('click', () => openRoutine(w, b.dataset.open, b.dataset.who, again)));
  $$('[data-edit]', el).forEach((b) => b.addEventListener('click', () => editRoutine(w, list.find((r) => r.id === b.dataset.edit), given.filter((g) => g.routine_id === b.dataset.edit), again)));
  $$('[data-start]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => { must(await db.rpc('work_stop_routine', { p_id: b.dataset.start, p_stop: false })); toast('Started again.'); await again(); })));
}
