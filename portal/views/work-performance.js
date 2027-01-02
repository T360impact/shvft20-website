// Athlete Lab's performance pages.
//   #/work/performance          figures for you, or your team
//   #/work/performance/summary  the week, for managers
//   #/work/performance/reviews  monthly reviews, for managers
//   #/work/performance/activity Teams activity (work-activity.js)
//   #/work/performance/p/<id>   one person: figures and one-to-ones (goals, reviews
//                               and leave are on their profile, work-profile.js)
// The database sends the facts for each task you may see (migration
// 20261231180000); measure() in ../work.js turns them into figures. Every
// figure opens the list it was counted from. Ratings are suggested from the
// month's figures (monthRating) and given by a manager. Nobody is ranked.
import { db, html, render, $, $$, formData, act, must, toast, pill, openDrawer, sectionGroup, fmtDate, fmtDateTime } from '../lib.js';
import { fairDate, firstDate, RATINGS, RATING_RULE, monthSpan, monthRating, reviewMonth, goalRate, GOAL_STATUS, addDays, addMonths, PRIORITY, SPANS, HEAVY, span, previous, measure, finishedByWeek, mix, load, toRaise, rates, workingTime, isOpen, ukToday } from '../work.js';
import { initials } from '../charts.js';
import { openTask, needsTitle, statusOf, priorityOf, dueOf } from './work-task.js';
import { openRoutine } from './work-routines.js';
import activity from './work-activity.js';
import { dayQuote, wireQuote } from './work-quotes.js';
import { editArea, goalPill, lead, monthName, facesOf, portrait } from './work-staff.js';

const minutes = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
/** How long this person's working day is; 8 hours for a team. */
const dayOf = (w, id) => { const p = w.person(id); return p?.day_start ? minutes(p.day_end) - minutes(p.day_start) : 480; };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ukDay = (iso) => fmtDate(ukToday(new Date(iso)));
const facts = async (from, to) => must(await db.rpc('work_performance', { p_from: from, p_to: to }));
const routineFigures = async (from, to) => must(await db.rpc('work_routine_figures', { p_from: from, p_to: to }));
// Private routines are never in a figure someone else could see, so they stay out here too.
const shared = (rows) => rows.filter((r) => !r.private);

// --------------------------------------------------- the list behind a figure

/** Why each task is in this list, in a few words. */
const NOTE = {
  assigned: (t) => `Assigned ${ukDay(t.assigned_at)}`,
  done: (t) => `Finished ${ukDay(t.completed_at)}`,
  dated: (t) => `Due ${fmtDate(t.due_date)}, finished ${ukDay(t.completed_at)}${t.due_moves_all ? ` · due date moved ${t.due_moves_all === 1 ? 'once' : `${t.due_moves_all === 2 ? 'twice' : `${t.due_moves_all} times`}`}` : ''}`,
  toDone: (t, d) => `${workingTime(t.assigned_to_done, d)} from assigned to finished`,
  going: (t, d) => `${workingTime(t.started_to_done, d)} from started to finished`,
  blocked: (t, d) => `Blocked for ${workingTime(t.blocked, d)}${t.status === 'blocked' ? `, and still is: ${t.blocked_reason}` : ''}`,
  reopened: (t) => `Reopened ${t.reopened === 1 ? 'once' : `${t.reopened === 2 ? 'twice' : `${t.reopened} times`}`}`,
  moved: (t) => `Due date moved ${t.due_moves === 1 ? 'once' : `${t.due_moves === 2 ? 'twice' : `${t.due_moves} times`}`}`,
  judged: (t) => (firstDate(t) ? [t.due_date ? `Due ${fmtDate(t.due_date)}, its first date, not agreed yet` : 'No due date', t.completed_at ? `finished ${ukDay(t.completed_at)}` : 'not finished'] : [`Judged on ${fmtDate(fairDate(t))}`, t.fair_date !== t.agreed_date && 'the first working day back', t.completed_at ? `finished ${ukDay(t.completed_at)}` : 'not finished', t.to_agree && (t.due_date ? `moved to ${fmtDate(t.due_date)}, not agreed yet` : 'due date taken off, not agreed yet')]).filter(Boolean).join(' · '),
  open: () => '', late: () => '' };

/** @param {any} w @param {string} title @param {any[]} tasks @param {string} note @param {() => any} changed */
function openList(w, title, tasks, note, changed) {
  const d = openDrawer(title, html`<p class="muted small">${plural(tasks.length, 'task')}</p>`);
  d.classList.add('wk-drawer');
  const row = (t) => html`<li class="wk-row"><button type="button" class="wk-open" data-pick="${t.id}"><span class="wk-title">${t.title}</span>
      <span class="small muted">${[`#${t.ref}`, w.name(t.owner_id), w.project(t.project_id)?.name].filter(Boolean).join(' · ')}</span>${NOTE[note]?.(t, dayOf(w, t.owner_id)) ? html`<span class="small">${NOTE[note](t, dayOf(w, t.owner_id))}</span>` : ''}</button>
    <span class="wk-tags">${t.completed_at && (note === 'dated' || (note === 'judged' && !firstDate(t))) ? (ukToday(new Date(t.completed_at)) <= (note === 'judged' ? fairDate(t) : t.due_date) ? pill('green', 'On time', 'approved') : pill('amber', 'Late', 'due')) : statusOf(t)}${priorityOf(t)}${dueOf(t)}</span></li>`;
  const box = document.createElement('div');
  $('.drawer-in', d).append(box);
  render(box, tasks.length ? html`<ul class="wk-list">${tasks.slice(0, 20).map(row)}</ul>${tasks.length > 20 ? html`<details class="p-det"><summary><strong class="pl-main">${tasks.length - 20} more</strong></summary><ul class="wk-list">${tasks.slice(20).map(row)}</ul></details>` : ''}` : html`<p class="muted">None.</p>`);
  $$('[data-pick]', box).forEach((b) => b.addEventListener('click', () => { d.close(); openTask(w, b.dataset.pick, changed); }));
}
/** The routines behind the routine figure. */
function openRoutineList(w, rows, changed) {
  const d = openDrawer('Routines', html`<ul class="wk-list">${rows.map((r) => { const g = rates([r]); return html`<li class="wk-row"><button type="button" class="wk-open" data-r="${r.routine_id}" data-u="${r.user_id}"><span class="wk-title">${r.title}</span>
    <span class="small muted">${w.name(r.user_id)} · ${g.on_time} on time, ${g.late} late, ${g.missed} missed, ${g.not_needed} not needed</span></button><span class="wk-figs"><span class="wk-fig"><b>${g.done == null ? '–' : `${g.done}%`}</b> done</span></span></li>`; })}</ul>`);
  d.classList.add('wk-drawer');
  $$('[data-r]', d).forEach((b) => b.addEventListener('click', () => { d.close(); openRoutine(w, b.dataset.r, b.dataset.u, changed); }));
}

// --------------------------------------------------------------- figures

/** Everything the cards need: this period, the one before it, and the last 8 weeks. */
async function loadBoard(from, to) {
  const before = previous(pick.span === 'custom' && !(pick.from && pick.to) ? 'month' : pick.span, from, to);
  const week0 = finishedByWeek([], to)[0].from, since = before && before.from < week0 ? before.from : week0;
  const [all, routines, history, routinesBefore] = await Promise.all([facts(from, to), routineFigures(from, to), facts(since, since), before ? routineFigures(before.from, before.to) : []]);
  return { all, routines, history, routinesBefore, before, from, to };
}
/** The same choice of people and project applied to all of it. @param {any} b @param {(t: any) => boolean} task @param {(r: any) => boolean} routine */
function choose(b, task, routine) {
  const today = ukToday(), past = b.history.filter(task);
  // Nothing at all in the period before (Athlete Lab was not in use yet, say) is not a fair comparison, so none is shown.
  const then = b.before ? measure(past, b.before.from, b.before.to, today) : null, was = then && (then.done.length || then.assigned.length) ? then : null;
  return { m: measure(b.all.filter(task), b.from, b.to, today), was, weeks: finishedByWeek(past, b.to),
    rows: shared(b.routines).filter(routine), rowsBefore: shared(b.routinesBefore).filter(routine), vs: was ? b.before.label : '', vsRoutines: b.before?.label || '' };
}

const PRI_COLOR = { urgent: 'var(--viz-p1)', high: 'var(--viz-p2)', normal: 'var(--viz-p3)', low: 'var(--viz-p4)' };
export const card = (title, info, body, cls = '') => html`<section class="wk-cd ${cls}"><header><h2>${title}</h2><details class="wk-info"><summary aria-label="About ${title}">i</summary><p>${info}</p></details></header>${body}</section>`;
/** How much a figure changed. good: whether more is better, worse or neither. */
const change = (now, was, unit = '', good = true) => { if (now == null || was == null) return ''; const n = now - was;
  return html`<span class="wk-chg ${!n || !good ? '' : n > 0 ? 'is-up' : 'is-down'}">${n ? html`<span aria-hidden="true">${n > 0 ? '▲' : '▼'}</span><span class="sr-only">${n > 0 ? 'up' : 'down'}</span> ${Math.abs(n)}${unit}` : 'No change'}</span>`; };
/** Done in the brand gradient. rest: what is left is outstanding, so it shows yellow. */
const bar = (n, of, rest = false) => html`<div class="wk-bar ${rest && of ? 'is-split' : ''}" aria-hidden="true"><i style="width:${of ? Math.max(n ? 3 : 0, (100 * n) / of) : 0}%"></i></div>`;
/** A ring with a gap between parts. @param {Array<{ n: number, color: string }>} parts */
function donut(parts, big, small) {
  const total = parts.reduce((a, p) => a + p.n, 0), live = parts.filter((p) => p.n), R = 42, C = 2 * Math.PI * R, gap = live.length > 1 ? 3 : 0;
  let at = 0;
  return html`<div class="wk-donut"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="${R}" class="wk-d-track"/>${live.map((p) => { const len = (C * p.n) / total, seg = html`<circle cx="50" cy="50" r="${R}" style="stroke:${p.color}" stroke-dasharray="${Math.max(1, len - gap)} ${C}" stroke-dashoffset="${-(at + gap / 2)}"/>`; at += len; return seg; })}</svg><span><b>${big}</b><small>${small}</small></span></div>`;
}
const legend = (rows) => html`<ul class="wk-legend">${rows.map((r) => html`<li><button type="button" data-fig="${r.key}"><i style="background:${r.color}" aria-hidden="true"></i><span>${r.label}</span><b>${r.n}</b></button></li>`)}</ul>`;
/** @param {string} key @param {any} value @param {string} label @param {string} sub @param {any} [extra] @param {string} [tone] */
const rowFig = (key, value, label, sub, extra = '', tone = '') => html`<button type="button" class="wk-rowfig ${tone ? `is-${tone}` : ''}" data-fig="${key}"><span class="wk-rf-n"><b>${value}</b>${extra}</span><span class="wk-rf-l">${label}<small>${sub}</small></span></button>`;
const shortDay = (d) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));

/** Finished tasks a week: a line, with a button on each week that opens its tasks. */
function weekLine(weeks) {
  const max = Math.max(1, ...weeks.map((k) => k.tasks.length)), W = 700, H = 100;
  const pt = weeks.map((k, i) => [(i * W) / (weeks.length - 1), H - (H * k.tasks.length) / max]);
  const line = pt.map(([x, y], i) => (i ? `C${(pt[i - 1][0] + x) / 2},${pt[i - 1][1]} ${(pt[i - 1][0] + x) / 2},${y} ${x},${y}` : `M${x},${y}`)).join(' ');
  return html`<div class="wk-line"><span class="wk-max">${max}</span><div class="wk-plot"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="wk-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="wk-f1"/><stop offset="1" class="wk-f2"/></linearGradient><linearGradient id="wk-done" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="0"><stop offset="0" stop-color="#1fb57a"/><stop offset=".52" stop-color="#7b4df5"/><stop offset="1" stop-color="#f2702e"/></linearGradient></defs>
      <path d="${line} L${W},${H} L0,${H} Z" fill="url(#wk-fade)"/><path d="${line}" class="wk-stroke"/></svg>
    ${weeks.map((k, i) => html`<button type="button" class="wk-pt ${i < 2 ? 'at-start' : i > 5 ? 'at-end' : ''}" data-week="${i}" style="left:${(100 * i) / (weeks.length - 1)}%" aria-label="Week of ${shortDay(k.from)}: ${k.tasks.length} finished"><i style="top:${100 - (100 * k.tasks.length) / max}%"></i><span><b>${k.tasks.length} finished</b>${shortDay(k.from)} to ${shortDay(k.to)}${k.part ? ', so far' : ''}</span></button>`)}</div>
    <div class="wk-x" aria-hidden="true"><span>${shortDay(weeks[0].from)}</span><span>${shortDay(weeks[7].from)}</span></div></div>`;
}

/** The figures as cards. Every number opens the tasks it counts. The first two lead the page. */
function cards(c, day) {
  const { m, was, rows, rowsBefore, vs, vsRoutines, weeks } = c;
  const g = rates(rows), gw = rates(rowsBefore), none = '–';
  const plate = m.done.length + m.open.length, total = weeks.reduce((n, k) => n + k.tasks.length, 0);
  const versus = vs ? html`<span class="wk-vs">vs ${vs}</span>` : '';
  const undated = m.done.length - m.dated.length;
  const first = html`<div class="wk-cards">
    ${card('Finished', 'Tasks finished in this period. The bar compares them with everything on the list: those finished, plus those still open today.', html`<div class="wk-top"><button type="button" class="wk-big" data-fig="done">${m.done.length}</button>${was ? change(m.done.length, was.done.length) : ''}${versus}</div>
      ${bar(m.done.length, plate, true)}<p class="wk-say">${plate ? `${m.done.length} of ${plate} finished, ${m.open.length} still open.` : 'Nothing on the list yet.'}${m.done.length ? ` Finished: ${mix(m.done)}.` : ''}</p>`)}
    ${card('On time', 'Finished by the due date the task has now, out of finished tasks that had one. If a due date was moved, the list says so.', html`<div class="wk-ringrow">${donut([{ n: m.onTime.length, color: 'var(--viz-good)' }, { n: m.missed.length, color: 'var(--viz-late)' }, { n: undated, color: 'var(--viz-none)' }], m.rate == null ? none : `${m.rate}%`, 'on time')}
      <div>${legend([{ key: 'onTime', label: 'On time', n: m.onTime.length, color: 'var(--viz-good)' }, { key: 'missed', label: 'Late', n: m.missed.length, color: 'var(--viz-late)' }, { key: 'undated', label: 'No due date', n: undated, color: 'var(--viz-none)' }])}
        ${was && was.rate != null && m.rate != null ? html`<p class="wk-under">${change(m.rate, was.rate, ' points')}${versus}</p>` : ''}</div></div>`)}
  </div>`;
  const rest = html`<div class="wk-cards">
    ${card('Finished each week', 'The last 8 weeks, Monday to Sunday, up to the end of the period you chose. Press a week to see its tasks. A task counts for whoever has it now.', html`<div class="wk-top"><span class="wk-big is-text">${total}</span><span class="wk-vs">in 8 weeks</span></div>${weekLine(weeks)}`)}
    ${card('Workload', 'Assigned is for the period you chose. Open and late are as things stand today.', html`<div class="wk-rows">${rowFig('assigned', m.assigned.length, 'Assigned', mix(m.assigned), was ? change(m.assigned.length, was.assigned.length, '', false) : '')}${rowFig('open', m.open.length, 'Open now', mix(m.open))}${rowFig('late', m.late.length, 'Late now', mix(m.late), '', m.late.length ? 'red' : '')}</div>`)}
    ${card('Open tasks by priority', 'How the tasks open today are split. The number of tasks doesn\'t say how big each one is.', html`<div class="wk-ringrow">${donut(Object.keys(PRIORITY).map((k) => ({ n: m.open.filter((t) => t.priority === k).length, color: PRI_COLOR[k] })), m.open.length, 'open')}
      <div>${legend(Object.entries(PRIORITY).map(([k, label]) => ({ key: `p:${k}`, label, n: m.open.filter((t) => t.priority === k).length, color: PRI_COLOR[k] })))}</div></div>`)}
    ${rows.length ? card('Routines done', 'Routines ticked, on time or late, out of all that were due in this period. Not needed ones, and ones that can still be ticked, are left out.', html`<div class="wk-top"><button type="button" class="wk-big" data-fig="routines">${g.done == null ? none : `${g.done}%`}</button>${change(g.done, gw.done, ' points')}${gw.done == null || g.done == null ? '' : html`<span class="wk-vs">vs ${vsRoutines}</span>`}</div>
      ${bar(g.done || 0, 100)}<p class="wk-say">${g.counted ? `${g.on_time + g.late} of ${g.counted} done, ${g.missed} missed. ${g.onTime}% were on time.` : 'None were due yet.'}</p>`) : ''}
    ${card('How long tasks took', 'Working hours only, leaving out days off and bank holidays. It\'s the middle one, so a single long task doesn\'t skew it.', html`<div class="wk-rows">${rowFig('toDone', workingTime(m.assignedToDone, day) || none, 'Assigned to finished', m.toDone.length ? `Middle of ${plural(m.toDone.length, 'task')}` : 'Nothing to time yet')}${rowFig('going', workingTime(m.startedToDone, day) || none, 'Started to finished', m.going.length ? `Middle of ${plural(m.going.length, 'task')}` : 'Nothing to time yet')}</div>`)}
    ${card('What got in the way', 'Time blocked is working time in this period, added up. Reopened and moved count tasks, and the list says how many times.', html`<div class="wk-rows">${rowFig('blocked', m.blocked.length ? workingTime(m.blockedFor, day) : 0, 'Time blocked', m.blocked.length ? plural(m.blocked.length, 'task') : '')}${rowFig('reopened', m.reopened.length, 'Reopened', '')}${rowFig('moved', m.moved.length, 'Due date moved', '')}</div>`)}</div>`;
  return { first, rest };
}
const TITLE = { assigned: 'Assigned', done: 'Finished', onTime: 'Finished on time', missed: 'Finished late', undated: 'Finished, with no due date', open: 'Open now', late: 'Late now', toDone: 'From assigned to finished', going: 'From started to finished', blocked: 'Blocked in this period', reopened: 'Reopened in this period', moved: 'Due date moved in this period' };
/** One explanation open at a time; Escape or a click elsewhere closes it. */
export function closeInfos(el) {
  const infos = $$('.wk-info', el);
  infos.forEach((d) => { d.addEventListener('toggle', () => { if (d.open) infos.forEach((o) => { if (o !== d) o.open = false; }); }); d.addEventListener('keydown', (e) => { if (e.key === 'Escape' && d.open) { d.open = false; $('summary', d).focus(); } }); });
  el.addEventListener('click', (e) => infos.forEach((d) => { if (!d.contains(e.target)) d.open = false; }));
}
function wireCards(el, w, c, changed) {
  const { m, rows, weeks } = c;
  $$('[data-fig]', el).forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.fig;
    if (k === 'routines') return openRoutineList(w, rows, changed);
    if (k.startsWith('p:')) return openList(w, `Open now: ${PRIORITY[k.slice(2)].toLowerCase()} priority`, m.open.filter((t) => t.priority === k.slice(2)), 'open', changed);
    const list = k === 'undated' ? m.done.filter((t) => !t.due_date) : k === 'toDone' ? [...m.toDone].sort((x, y) => y.assigned_to_done - x.assigned_to_done) : k === 'going' ? [...m.going].sort((x, y) => y.started_to_done - x.started_to_done) : m[k];
    openList(w, TITLE[k], list, k === 'onTime' || k === 'missed' ? 'dated' : k === 'undated' ? 'done' : k, changed);
  }));
  $$('[data-week]', el).forEach((b) => b.addEventListener('click', () => { const k = weeks[Number(b.dataset.week)]; openList(w, `Finished ${shortDay(k.from)} to ${shortDay(k.to)}`, k.tasks, 'done', changed); }));
  closeInfos(el);
}

/** People or projects as bars on one shared scale. Listed by name, never ranked. @param {string} title @param {string} info @param {Array<{ name: string, face?: string, m: any, view: any }>} list */
function bars(title, info, list) {
  const most = Math.max(1, ...list.map((x) => x.m.done.length + x.m.open.length)), step = most <= 4 ? 1 : most <= 10 ? 2 : most <= 25 ? 5 : most <= 50 ? 10 : Math.ceil(most / 50) * 10, top = Math.ceil(most / step) * step;
  const row = (x) => html`<li><div class="wk-b-head">${x.face ? html`<span class="avatar-sm" aria-hidden="true">${x.face}</span>` : ''}<strong>${x.name}</strong>${x.view}</div>
    <div class="wk-b-bar" aria-hidden="true"><i style="width:${(100 * x.m.done.length) / top}%"></i><i class="is-open" style="width:${(100 * x.m.open.length) / top}%"></i></div>
    ${smallFigs(x.m)}${x.m.open.length ? html`<span class="small muted">Open: ${mix(x.m.open)}</span>` : ''}</li>`;
  return card(title, info, html`<p class="wk-key"><span><i></i>Finished</span><span><i class="is-open"></i>Still open</span></p><ul class="wk-bars">${list.slice(0, 6).map(row)}</ul>
    ${list.length > 6 ? html`<details class="p-det"><summary><strong class="pl-main">${list.length - 6} more</strong></summary><ul class="wk-bars">${list.slice(6).map(row)}</ul></details>` : ''}
    <div class="wk-x" aria-hidden="true">${Array.from({ length: top / step + 1 }, (_, i) => html`<span>${i * step}</span>`)}</div>`);
}
const how = html`<details class="learn wk-about"><summary>How the figures are worked out</summary><div>
  <p>Press any figure to see the tasks it counts. A task counts for whoever has it now, from the day it became theirs. Private tasks and private routines are never counted.</p>
  <p>On time means finished by the due date the task has now, out of finished tasks that had one. Every task needs a due date, apart from private ones; a few older ones may not have one yet. If a due date was moved, the list says so. Times are in working hours only, leaving out days off and bank holidays, and time a task sat finished before being reopened. We show the middle one, so a single long task doesn't skew it. Annual leave and sickness aren't taken out.</p>
  <p>Open and late are as things stand today. Everything else is for the period you choose. Tasks brought in already finished are left out. Arrows compare with the same number of days before.</p>
  <p>These figures don't say how hard or how big each task was. Use them to start a conversation, not to compare people. You can see your own at any time, and so can your managers.</p></div></details>`;

// ---------------------------------------------------------- the dashboard

// Choices stay as you move between pages.
const pick = { span: 'month', from: '', to: '', who: '', project: '' };
const dates = () => (pick.span === 'custom' && pick.from && pick.to ? /** @type {[string, string]} */ ([pick.from, pick.to]) : span(pick.span === 'custom' ? 'month' : pick.span, ukToday()));
const periodFields = () => { const [from, to] = dates();
  return html`<label class="f">Period<select data-p="span">${Object.entries(SPANS).map(([k, v]) => html`<option value="${k}" ${k === pick.span ? 'selected' : ''}>${v}</option>`)}</select></label>
  ${pick.span === 'custom' ? html`<label class="f">From<input type="date" data-p="from" value="${from}" max="${ukToday()}"></label><label class="f">To<input type="date" data-p="to" value="${to}" max="${ukToday()}"></label>` : ''}`; };
function wirePeriod(el, again) {
  $$('[data-p]', el).forEach((i) => i.addEventListener('change', () => {
    const [from, to] = dates();
    if (i.dataset.p === 'span') { pick.span = i.value; if (i.value === 'custom') { pick.from = from; pick.to = to; } }
    else if ((i.dataset.p === 'from' || i.dataset.p === 'to') && !i.value) return;
    else pick[i.dataset.p] = i.value;
    if (pick.span === 'custom' && pick.from > pick.to) { if (i.dataset.p === 'from') pick.to = pick.from; else pick.from = pick.to; }
    again();
  }));
}
const spanText = ([from, to]) => (from === to ? fmtDate(from) : `${fmtDate(from)} to ${fmtDate(to)}`);
const smallFigs = (m) => html`<span class="wk-figs"><span class="wk-fig"><b>${m.done.length}</b> finished</span><span class="wk-fig"><b>${m.rate == null ? '–' : `${m.rate}%`}</b> on time</span><span class="wk-fig"><b>${m.open.length}</b> open</span><span class="wk-fig ${m.late.length ? 'is-red' : ''}"><b>${m.late.length}</b> late</span></span>`;

async function dashboard(el, w) {
  const [from, to] = dates(), today = ukToday();
  const b = await loadBoard(from, to), { all } = b;
  if (!el.isConnected) return;
  const again = () => dashboard(el, w).catch((e) => toast(e.message, 'error'));
  const team = w.people.filter((p) => p.mine);
  if (!w.manages) pick.who = 'me';
  else if (pick.who !== '' && pick.who !== 'me' && !team.some((p) => p.id === pick.who)) pick.who = '';
  const who = pick.who === 'me' ? [w.me] : pick.who ? [pick.who] : team.map((p) => p.id);
  const inProject = (t) => !pick.project || t.project_id === pick.project;
  const list = all.filter((t) => who.includes(t.owner_id) && inProject(t));
  const c = choose(b, (t) => who.includes(t.owner_id) && inProject(t), (r) => !pick.project && who.includes(r.user_id));
  const byPerson = who.length > 1 ? team.map((p) => ({ p, m: measure(list.filter((t) => t.owner_id === p.id), from, to, today) })).filter((x) => x.p.active || x.m.done.length || x.m.open.length) : [];
  const projects = [...new Set(list.map((t) => t.project_id))].map((id) => ({ id, name: id ? w.project(id)?.name || 'Another project' : 'No project', m: measure(list.filter((t) => t.project_id === id), from, to, today) }))
    .filter((x) => x.m.done.length || x.m.open.length).sort((a, b) => Number(!a.id) - Number(!b.id) || a.name.localeCompare(b.name));
  const fig = cards(c, who.length === 1 ? dayOf(w, who[0]) : 480);
  render(el, html`${lead(pick.who === 'me' ? 'Your figures' : pick.who ? w.name(pick.who) : 'Your team\'s figures', spanText([from, to]), html`${w.leads.length ? html`<a href="#/work/performance/reviews">Monthly reviews</a>` : ''}${w.manages ? html`<a href="#/work/performance/summary">Weekly summary</a>` : ''}<a href="#/work/performance/activity">Teams activity</a><a href="#/work/performance/p/${who.length === 1 ? who[0] : w.me}">${who.length === 1 && who[0] !== w.me ? 'One-to-ones' : 'My one-to-ones'}</a>`, html`<div class="filters wk-filters">${periodFields()}
      ${w.manages ? html`<label class="f">Who<select data-p="who"><option value="">My team</option><option value="me" ${pick.who === 'me' ? 'selected' : ''}>Me</option>${team.map((p) => html`<option value="${p.id}" ${pick.who === p.id ? 'selected' : ''}>${p.name}</option>`)}</select></label>` : ''}
      ${w.projects.length ? html`<label class="f">Project<select data-p="project"><option value="">All</option>${w.projects.map((p) => html`<option value="${p.id}" ${pick.project === p.id ? 'selected' : ''}>${p.name}</option>`)}</select></label>` : ''}</div>
    ${fig.first}`)}
    ${dayQuote(w)}
    ${fig.rest}
    ${pick.project ? html`<p class="small muted">Routines don't belong to projects, so they aren't shown here.</p>` : ''}
    ${byPerson.length || projects.length > 1 ? html`<div class="wk-cards wk-second">
      ${byPerson.length ? bars('Team', 'Each bar is one person\'s tasks: finished in this period, then still open today. People are listed by name, not ranked, and the bars don\'t say how big each task was.', byPerson.map(({ p, m }) => ({ name: p.active ? p.name : `${p.name} (left Athlete Lab)`, face: initials(p.name), m, view: html`<a href="#/work/performance/p/${p.id}" aria-label="View ${p.name}">View</a>` }))) : ''}
      ${projects.length > 1 ? bars('Projects', 'Each bar is one project\'s tasks: finished in this period, then still open today.', projects.map((x) => ({ name: x.name, m: x.m, view: x.id ? html`<button type="button" class="linkbtn" data-project="${x.id}" aria-label="View ${x.name}">View</button>` : '' }))) : ''}</div>` : ''}
    ${how}`);
  wirePeriod(el, again);
  wireQuote(el);
  wireCards(el, w, c, again);
  $$('[data-project]', el).forEach((b) => b.addEventListener('click', () => { pick.project = b.dataset.project; again(); scrollTo(0, 0); }));
}

// --------------------------------------------------------- weekly summary

const lastMet = (meetings, id, me) => { const l = meetings.filter((o) => o.person_id === id && o.manager_id === me && o.met_on <= ukToday()).map((o) => o.met_on).sort(); return l.length ? l[l.length - 1] : null; };
async function summary(el, w) {
  const today = ukToday(), [from, to] = span('lastweek', today);
  const [all, routines, meetings] = await Promise.all([facts(from, to), routineFigures(from, to), db.from('work_one_to_ones').select('person_id, manager_id, met_on').range(0, 999).then(must)]);
  if (!el.isConnected) return;
  const again = () => summary(el, w).catch((e) => toast(e.message, 'error'));
  const team = w.people.filter((p) => p.mine), ids = team.map((p) => p.id);
  const mine = all.filter((t) => ids.includes(t.owner_id));
  const m = measure(mine, from, to, today);
  const key = m.done.filter((t) => t.priority === 'urgent' || t.priority === 'high');
  const perfect = team.map((p) => ({ p, g: rates(shared(routines).filter((r) => r.user_id === p.id)) })).filter((x) => x.g.counted >= 3 && x.g.done === 100);
  const heavy = team.filter((p) => p.active).map((p) => ({ p, l: load(all.filter((t) => t.owner_id === p.id), today) })).filter((x) => x.l.heavy);
  // Only someone's own manager is reminded about one-to-ones.
  const raise = team.filter((p) => p.active).map((p) => ({ p, list: toRaise(all.filter((t) => t.owner_id === p.id), shared(routines).filter((r) => r.user_id === p.id), p.manager_id === w.me ? lastMet(meetings, p.id, w.me) : undefined, today) })).filter((x) => x.list.length);
  const taskLine = (t, note) => html`<li class="wk-row"><button type="button" class="wk-open" data-pick="${t.id}"><span class="wk-title">${t.title}</span><span class="small muted">${[w.name(t.owner_id), note].filter(Boolean).join(' · ')}</span></button><span class="wk-tags">${priorityOf(t)}${dueOf(t)}</span></li>`;
  const short = (list, note) => html`<ul class="wk-list">${list.slice(0, 10).map((t) => taskLine(t, note?.(t)))}</ul>${list.length > 10 ? html`<details class="p-det wk-pad"><summary><strong class="pl-main">${list.length - 10} more</strong></summary><ul class="wk-list">${list.slice(10).map((t) => taskLine(t, note?.(t)))}</ul></details>` : ''}`;
  const late = [...m.late].sort((a, b) => a.due_date.localeCompare(b.due_date));
  const nothing = (t) => html`<p class="muted small wk-pad">${t}</p>`;
  render(el, html`<div class="page-head"><div><h1>Weekly summary</h1><p>Last week, ${spanText([from, to])}, and where things stand today.</p></div><div class="btns"><a class="btn secondary" href="#/work/performance">All figures</a></div></div>
    <div class="wk-groups">
      ${sectionGroup({ title: 'Wins', meta: `${plural(m.done.length, 'task')} finished${m.rate == null ? '' : `, ${m.rate}% on time`}`, open: true, body: m.done.length || perfect.length ? html`${perfect.length ? html`<p class="wk-pad">${new Intl.ListFormat('en-GB').format(perfect.map((x) => x.p.name))} did every routine that was due.</p>` : ''}
        ${key.length ? short(key, (t) => `finished ${ukDay(t.completed_at)}`) : ''}${m.done.length > key.length ? html`<details class="p-det wk-pad" ${key.length ? '' : 'open'}><summary><strong class="pl-main">${key.length ? 'Everything else finished' : 'Finished'} (${m.done.length - key.length})</strong></summary>${short(m.done.filter((t) => !key.includes(t)), (t) => `finished ${ukDay(t.completed_at)}`)}</details>` : ''}` : nothing('Nothing was finished last week.') })}
      ${sectionGroup({ title: 'Late', meta: late.length ? `${plural(late.length, 'task')} late today` : 'Nothing late', open: late.length > 0, body: late.length ? short(late) : nothing('Nothing is late today.') })}
      ${sectionGroup({ title: 'May have too much on', meta: heavy.length ? plural(heavy.length, 'person', 'people') : 'Nobody', open: heavy.length > 0, body: html`${heavy.length ? html`<ul class="wk-list">${heavy.map(({ p, l }) => html`<li class="wk-row"><button type="button" class="wk-open" data-heavy="${p.id}"><span class="wk-title">${p.name}</span><span class="small muted">${l.soon.length} late or due in the next 7 days${l.urgent.length ? `, ${l.urgent.length} urgent` : ''}</span></button></li>`)}</ul>` : ''}
        ${nothing(`Anyone with ${HEAVY.soon} or more tasks late or due in the next 7 days, or ${HEAVY.urgent} or more urgent ones. It doesn't know how big each task is.`)}` })}
      ${sectionGroup({ title: 'To raise in one-to-ones', meta: raise.length ? plural(raise.length, 'person', 'people') : 'Nothing', open: raise.length > 0, body: raise.length ? html`${raise.map(({ p, list }) => html`<div class="wk-raise"><h3><a href="#/work/performance/p/${p.id}">${p.name}</a></h3><ul class="wk-list">${list.slice(0, 5).map((x) => raiseLine(x, p.id))}</ul>
          ${list.length > 5 ? html`<details class="p-det"><summary><strong class="pl-main">${list.length - 5} more</strong></summary><ul class="wk-list">${list.slice(5).map((x) => raiseLine(x, p.id))}</ul></details>` : ''}</div>`)}` : nothing('Nothing stands out this week.') })}</div>
    <details class="learn wk-about"><summary>How this is put together</summary><div><p>Wins lists urgent and high priority tasks first. To raise in one-to-ones lists open tasks a week or more late, blocked for 3 days or more, or with a due date moved twice or more; routines missed twice or more last week; and anyone you manage directly without a one-to-one in four weeks.</p>
      <p>Private tasks and routines are never included. Managers get a notice on their first working day of the week, with numbers only and no names.</p></div></details>`);
  wireRaise(el, w, again);
  $$('[data-heavy]', el).forEach((b) => b.addEventListener('click', () => { const x = heavy.find((h) => h.p.id === b.dataset.heavy); openList(w, x.p.name, [...new Set([...x.l.soon, ...x.l.urgent])], 'open', again); }));
}
const raiseLine = (x, who) => { const inner = html`<span class="wk-title">${x.title}</span><span class="small muted">${x.why.charAt(0).toUpperCase() + x.why.slice(1)}</span>`;
  return html`<li class="wk-row">${x.task ? html`<button type="button" class="wk-open" data-pick="${x.task.id}">${inner}</button>` : x.routine ? html`<button type="button" class="wk-open" data-r="${x.routine.routine_id}" data-u="${who}">${inner}</button>` : html`<span class="wk-open is-static">${inner}</span>`}</li>`; };
function wireRaise(el, w, again) {
  $$('[data-pick]', el).forEach((b) => b.addEventListener('click', () => openTask(w, b.dataset.pick, again)));
  $$('[data-r]', el).forEach((b) => b.addEventListener('click', () => openRoutine(w, b.dataset.r, b.dataset.u, again)));
}

// ------------------------------------------------------------- one person

async function person(el, w, id) {
  const p = w.person(id), self = id === w.me;
  if (!p || !(self || p.mine)) { render(el, html`<div class="panel"><p class="muted">This page is for ${p ? `${p.name} and their managers` : 'someone who has left Athlete Lab'}.</p><p><a class="btn secondary" href="#/work/performance">Your figures</a></p></div>`); return; }
  const [from, to] = dates(), today = ukToday(), week = span('lastweek', today);
  const thisMonth = today.slice(0, 7);
  const [faces, b, before, soFar, meetings, agreed] = await Promise.all([facesOf([id]), loadBoard(from, to), routineFigures(...week), monthFacts(thisMonth), db.from('work_one_to_ones').select('*').eq('person_id', id).order('met_on', { ascending: false }).range(0, 199).then(must),
    db.rpc('work_one_to_one_agreed', { p_person: id }).then(must)]);
  if (!el.isConnected) return;
  const again = () => person(el, w, id).catch((e) => toast(e.message, 'error'));
  const list = b.all.filter((t) => t.owner_id === id), c = choose(b, (t) => t.owner_id === id, (r) => r.user_id === id);
  const boss = self ? w.person(p.manager_id) : null;
  const canMeet = !self || (boss && boss.active);
  const direct = !self && p.manager_id === w.me;
  const raise = self ? [] : toRaise(list, shared(before).filter((r) => r.user_id === id), direct ? lastMet(meetings, id, w.me) : undefined, today);
  const now = soFar.of(id);
  const acts = agreed || [], todo = acts.filter(isOpen);
  const meetRow = (o) => { const n = acts.filter((a) => a.one_to_one_id === o.id); return html`<li class="wk-row"><button type="button" class="wk-open" data-meet="${o.id}"><span class="wk-title">${fmtDate(o.met_on)}</span><span class="small muted">${[o.met_on > today && 'Coming up', self && w.name(o.manager_id), n.length ? `${plural(n.length, 'action')}, ${n.filter(isOpen).length} open` : 'No actions'].filter(Boolean).join(' · ')}</span></button></li>`; };
  const actRow = (a) => html`<li class="wk-row">${a.can_open ? html`<button type="button" class="wk-open" data-pick="${a.task_id}"><span class="wk-title">${a.title}</span><span class="small muted">${w.name(a.owner_id)}</span></button>` : html`<span class="wk-open is-static"><span class="wk-title">${a.title}</span><span class="small muted">${w.name(a.owner_id)}</span></span>`}<span class="wk-tags">${statusOf(a)}${dueOf(a)}</span></li>`;
  const add = (key, label) => html`<button type="button" class="btn secondary small" id="${key}">${label}</button>`;
  const fig = cards(c, dayOf(w, id));
  render(el, html`${lead(self ? 'Your one-to-ones and figures' : p.name, self ? (boss ? `Your manager is ${boss.name}.` : 'You don\'t have a manager in Athlete Lab yet.') : 'One-to-ones and figures', html`<a href="#/work/profile/${id}">Goals, reviews and leave</a><a href="#/work/performance">All figures</a>`, '', portrait(faces[id]?.photo, p.name))}
    <div class="wk-groups">
      ${raise.length ? sectionGroup({ title: 'Worth talking about', meta: plural(raise.length, 'thing'), open: true, body: html`<ul class="wk-list">${raise.slice(0, 5).map((x) => raiseLine(x, id))}</ul>${raise.length > 5 ? html`<details class="p-det wk-pad"><summary><strong class="pl-main">${raise.length - 5} more</strong></summary><ul class="wk-list">${raise.slice(5).map((x) => raiseLine(x, id))}</ul></details>` : ''}` }) : ''}
      ${sectionGroup({ title: `${monthName(thisMonth)} so far`, meta: now.rating ? `Suggested rating: ${now.rating}, ${RATINGS[now.rating]}` : 'Too early to say', open: true, body: html`<p class="wk-pad wk-suggest">${now.rating ? html`${ratingPill(now.rating)} <span class="muted">${now.percent}%, ${basis(now)}</span>` : html`<span class="muted">Too little has been due yet to say.</span>`}</p><p class="small muted wk-pad">This is a guide, not a rating. Goals and monthly reviews are on ${self ? 'your' : 'their'} <a href="#/work/profile/${id}">profile</a>.</p>` })}
      ${sectionGroup({ title: 'Agreed actions', meta: acts.length ? `${todo.length} open, ${acts.length - todo.length} closed` : 'None yet', open: todo.length > 0, body: acts.length ? html`${todo.length ? html`<ul class="wk-list">${todo.map(actRow)}</ul>` : ''}${acts.length > todo.length ? html`<details class="p-det wk-pad"><summary><strong class="pl-main">Closed (${acts.length - todo.length})</strong></summary><ul class="wk-list">${acts.filter((a) => !isOpen(a)).map(actRow)}</ul></details>` : ''}` : html`<p class="muted small wk-pad">Actions you agree in a one-to-one are listed here, and added to that person's tasks.</p>` })}
      ${sectionGroup({ title: 'One-to-ones', meta: meetings.length ? plural(meetings.length, 'one-to-one') : 'None yet', open: true, body: html`${meetings.length ? html`<ul class="wk-list">${meetings.slice(0, 5).map(meetRow)}</ul>${meetings.length > 5 ? html`<details class="p-det wk-pad"><summary><strong class="pl-main">Earlier (${meetings.length - 5})</strong></summary><ul class="wk-list">${meetings.slice(5).map(meetRow)}</ul></details>` : ''}` : ''}
        <div class="wk-pad">${canMeet ? add('wk-meet', 'Add a one-to-one') : ''}<p class="small muted">Only the two people in a one-to-one can read its notes. Both can read everything written there.</p></div>` })}</div>
    <div class="wk-perf-head"><h2>Figures, ${spanText([from, to])}</h2><div class="filters wk-filters">${periodFields()}</div></div>
    <div id="wk-tiles">${fig.first}${fig.rest}</div>${how}`);
  wirePeriod(el, again); wireCards($('#wk-tiles', el), w, c, again); wireRaise(el, w, again);
  $('#wk-meet', el)?.addEventListener('click', () => addMeeting(w, id, self ? boss : p, again));
  $$('[data-meet]', el).forEach((b) => b.addEventListener('click', () => openMeeting(w, b.dataset.meet, again)));
}

function addMeeting(w, who, other, done) {
  const d = openDrawer('Add a one-to-one', html`<form class="form" id="wk-m"><p class="muted">With ${other.name}. They'll be told it's been added.</p><label class="f">Date<input type="date" name="met_on" required value="${ukToday()}"></label>
    <label class="f">Your notes (optional)<textarea name="notes" rows="6" maxlength="20000"></textarea></label><p class="small muted">${other.name} can read these notes. You can add actions next.</p><div class="btns"><button class="btn">Add one-to-one</button></div></form>`);
  d.classList.add('wk-drawer');
  const f = $('#wk-m', d);
  f.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { const id = must(await db.rpc('work_save_one_to_one', { p_id: null, p: { ...formData(f), person_id: who } })); toast('One-to-one added.'); d.close(); done(); openMeeting(w, id, done); }); });
}

/** One conversation: its date, both sets of notes and the actions agreed. */
async function openMeeting(w, id, changed) {
  const d = openDrawer('One-to-one', html`<div id="wk-task"><p class="loading">Loading…</p></div>`);
  d.classList.add('wk-drawer');
  let dirty = false;
  d.addEventListener('close', () => { if (dirty) changed(); });
  const box = $('#wk-task', d);
  const loadIt = async () => {
    const o = must(await db.from('work_one_to_ones').select('*').eq('id', id).maybeSingle());
    if (!o) { render(box, html`<p class="muted">This one-to-one isn't available to you.</p>`); return; }
    const acts = (must(await db.rpc('work_one_to_one_agreed', { p_person: o.person_id })) || []).filter((a) => a.one_to_one_id === id);
    const mineIs = o.person_id === w.me ? 'person_notes' : 'manager_notes', theirs = o.person_id === w.me ? 'manager_notes' : 'person_notes', other = o.person_id === w.me ? o.manager_id : o.person_id;
    const first = (w.name(other) || '').split(' ')[0];
    render(box, html`<div class="wk-t-head"><p class="small muted">With ${w.name(other)}</p><h3 class="wk-t-title">${fmtDate(o.met_on)}</h3></div>
      <section><h3>Agreed actions</h3>${acts.length ? html`<ul class="wk-list">${acts.map((a) => html`<li class="wk-row">${a.can_open ? html`<button type="button" class="wk-open" data-pick="${a.task_id}"><span class="wk-title">${a.title}</span><span class="small muted">${w.name(a.owner_id)}</span></button>` : html`<span class="wk-open is-static"><span class="wk-title">${a.title}</span><span class="small muted">${w.name(a.owner_id)}</span></span>`}<span class="wk-tags">${statusOf(a)}${dueOf(a)}</span></li>`)}</ul>` : html`<p class="muted small">None yet.</p>`}
        <form class="form wk-act" id="wk-a" autocomplete="off"><label class="f">Add an action<input name="title" required maxlength="200" placeholder="What needs doing?"></label><div class="fields"><label class="f">Who<select name="owner">${[o.person_id, o.manager_id].filter((x) => x && w.person(x)?.active).map((x) => html`<option value="${x}">${x === w.me ? 'Me' : w.titled(x)}</option>`)}</select></label><label class="f">Due<input type="date" name="due" required></label></div>
          <div class="btns"><button class="btn secondary">Add action</button></div><p class="small muted">It becomes a task for that person, and follows the usual rules on who can see tasks.</p></form></section>
      <section><h3>${first}'s notes</h3>${o[theirs] ? html`<p class="prose">${o[theirs]}</p>` : html`<p class="muted small">Nothing yet.</p>`}</section>
      <form class="form" id="wk-n"><label class="f">Your notes<textarea name="notes" rows="7" maxlength="20000">${o[mineIs] || ''}</textarea></label><label class="f">Date<input type="date" name="met_on" required value="${o.met_on}"></label>
        <div class="btns"><button class="btn">Save</button>${!acts.length && !o.manager_notes && !o.person_notes ? html`<button type="button" class="btn danger" id="wk-m-del">Remove</button>` : ''}</div><p class="small muted">Last changed ${fmtDateTime(o.updated_at)}. Only the two of you can read this.</p></form>`);
    $$('[data-pick]', box).forEach((b) => b.addEventListener('click', () => { d.close(); openTask(w, b.dataset.pick, changed); }));
    const notes = $('#wk-n', box);
    needsTitle($('#wk-a', box));
    $('#wk-a', box).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { const f = formData(e.target), kept = notes.notes.value;
      must(await db.rpc('work_one_to_one_action', { p_id: id, p_title: f.title, p_owner: f.owner, p_due: f.due })); toast('Action added.'); dirty = true; await loadIt(); $('#wk-n', box).notes.value = kept; $('#wk-a [name=title]', box).focus(); }); });
    notes.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { must(await db.rpc('work_save_one_to_one', { p_id: id, p: formData(notes) })); toast('Saved.'); dirty = true; d.close(); }); });
    $('#wk-m-del', box)?.addEventListener('click', (e) => { if (confirm('Remove this one-to-one? It has no notes or actions.')) act(e.currentTarget, async () => { must(await db.rpc('work_delete_one_to_one', { p_id: id })); toast('Removed.'); dirty = true; d.close(); }); });
  };
  try { await loadIt(); } catch (e) { render(box, html`<p class="muted">That didn't load: ${e.message}</p>`); }
}

// ------------------------------------------------------ monthly reviews

const RATING_COLOR = { 5: 'var(--viz-elite)', 4: 'var(--viz-good)', 3: 'var(--viz-open)', 2: 'var(--viz-p2)', 1: 'var(--viz-p1)' };
const TOP_FIRST = [5, 4, 3, 2, 1];
export const ratingPill = (n) => html`<span class="wk-grade is-${n}">${n} ${RATINGS[n]}</span>`;
/** The facts for a month. Tasks can be finished well before they are due, so it looks back further than the month. */
export async function monthFacts(month) {
  const [from, to] = monthSpan(month, ukToday()), [all, routines] = await Promise.all([facts(addDays(from, -120), from), routineFigures(from, to)]);
  return { from, to, of: (id) => monthRating(all.filter((t) => t.owner_id === id), shared(routines).filter((r) => r.user_id === id), from, to, ukToday()) };
}
const basis = (x) => [x.due.length && `${x.onTime.length} of ${plural(x.due.length, 'task')} on time`, x.routines.counted && `${x.routines.on_time} of ${plural(x.routines.counted, 'routine')} on time`].filter(Boolean).join(', ') || 'Nothing was due';
const rule = html`<details class="learn wk-about"><summary>How ratings are worked out</summary><div><p>The suggestion looks at what was due in the month and how much of it was done on time. Tasks count for ${RATING_RULE.tasks}% and routines for ${RATING_RULE.routines}%. If there were fewer than ${RATING_RULE.least} of either, only the other is used. If there were fewer than ${RATING_RULE.least} of both, nothing is suggested.</p>
  <p>${TOP_FIRST.map((n) => html`<strong>${n} ${RATINGS[n]}</strong> is ${n === 5 ? `${RATING_RULE[5]}% or more` : n === 1 ? `below ${RATING_RULE[2]}%` : `${RATING_RULE[n]}% to ${RATING_RULE[n + 1] - 1}%`}${n > 2 ? ', ' : n === 2 ? ' and ' : '.'}`)}</p>
  <p>Tasks that are blocked, cancelled, private, or were handed over after their due date are left out.</p>
  <p>Every task needs a due date, apart from private ones. An older task that had none counts once a manager agrees its first date.</p>
  <p>Leave doesn't count against anyone. Routines on a whole day off are left out, and a task due while someone was off is judged on their first working day back. If someone moves their own due date, the first date is used until a manager agrees the new one.</p>
  <p>The suggestion doesn't take account of goals or how hard each task was, so a manager always decides. The person can see their rating, the comments and these figures, and can reply.</p></div></details>`;

let month = '';
async function reviews(el, w) {
  const today = ukToday(); month ||= reviewMonth(today);
  const [x, given, goals] = await Promise.all([monthFacts(month), db.rpc('work_month_reviews', { p_month: `${month}-01` }).then(must), db.from('work_goals').select('*').eq('month', `${month}-01`).range(0, 999).then(must)]);
  if (!el.isConnected) return;
  const again = () => reviews(el, w).catch((e) => toast(e.message, 'error'));
  const people = w.people.filter((p) => w.leads.includes(p.id) && (p.active || given.some((g) => g.person_id === p.id))).map((p) => ({ p, s: p.mine ? x.of(p.id) : null, r: given.find((g) => g.person_id === p.id), g: goals.filter((y) => y.person_id === p.id) }));
  const done = people.filter((q) => q.r?.rating), todo = people.filter((q) => !q.r?.rating), good = done.filter((q) => q.r.rating >= 4);
  const help = done.filter((q) => !good.includes(q));
  const months = Array.from({ length: 12 }, (_, i) => addMonths(today.slice(0, 7), -i));
  const row = ({ p, s, r, g }) => { const rate = goalRate(g, month); return html`<li class="wk-row"><button type="button" class="wk-open" data-review="${p.id}"><span class="wk-title">${p.name}</span><span class="small muted">${[s ? basis(s) : 'You don\'t manage their tasks', s?.blocked.length && `${s.blocked.length} blocked`, rate.set && `${rate.achieved} of ${plural(rate.set, 'goal')} achieved`].filter(Boolean).join(', ')}</span>${r?.reply ? html`<span class="small">Replied</span>` : r?.self_review && !r.rating ? html`<span class="small">Self review ready to read</span>` : ''}</button>
    <span class="wk-tags">${r?.rating ? ratingPill(r.rating) : s?.rating ? html`<span class="small muted">Suggested</span>${ratingPill(s.rating)}` : html`<span class="small muted">Not enough to suggest</span>`}</span></li>`; };
  const list = (rows) => html`<ul class="wk-list">${rows.slice(0, 12).map(row)}</ul>${rows.length > 12 ? html`<details class="p-det wk-pad"><summary><strong class="pl-main">${rows.length - 12} more</strong></summary><ul class="wk-list">${rows.slice(12).map(row)}</ul></details>` : ''}`;
  render(el, html`${lead('Monthly reviews', `${monthName(month)}${x.to === today ? ', so far' : ''}`, html`<a href="#/work/people">Profiles</a><a href="#/work/performance">All figures</a>`, html`<div class="filters wk-filters"><label class="f">Month<select id="wk-month">${months.map((m) => html`<option value="${m}" ${m === month ? 'selected' : ''}>${monthName(m)}</option>`)}</select></label></div>
    <div class="wk-cards">
      ${card('Ratings given', 'The ratings managers have given for this month. Suggestions aren\'t counted until they are confirmed.', html`<div class="wk-ringrow">${donut(TOP_FIRST.map((k) => ({ n: done.filter((q) => q.r.rating === k).length, color: RATING_COLOR[k] })), `${done.length}/${people.length}`, 'reviewed')}
        <ul class="wk-legend is-plain">${TOP_FIRST.map((k) => html`<li><i style="background:${RATING_COLOR[k]}" aria-hidden="true"></i><span>${k} ${RATINGS[k]}</span><b>${done.filter((q) => q.r.rating === k).length}</b></li>`)}</ul></div>`)}
      ${card('Aim: everyone Performing or Elite executor', 'Out of the people reviewed so far this month.', html`<div class="wk-top"><span class="wk-big is-text">${done.length ? `${good.length} of ${done.length}` : '–'}</span><span class="wk-vs">at Performing or above</span></div>${bar(good.length, done.length, true)}
        <p class="wk-say">${!done.length ? 'Nobody has been reviewed yet.' : help.length ? `Agree what would help with ${new Intl.ListFormat('en-GB').format(help.map((q) => q.p.name))}.` : 'Everyone reviewed so far is there.'}</p>`)}</div>`)}
    <div class="wk-groups wk-second">
      ${sectionGroup({ title: 'To review', meta: todo.length ? plural(todo.length, 'person', 'people') : 'All done', open: todo.length > 0, body: todo.length ? list(todo) : html`<p class="muted small wk-pad">Everyone has been reviewed for this month.</p>` })}
      ${done.length ? sectionGroup({ title: 'Reviewed', meta: plural(done.length, 'person', 'people'), open: true, body: list(done) }) : ''}</div>${rule}`);
  $('#wk-month', el).addEventListener('change', (e) => { month = e.target.value; again(); });
  $$('[data-review]', el).forEach((b) => b.addEventListener('click', () => { const q = people.find((y) => y.p.id === b.dataset.review); openReview(w, q.p, month, q.r, q.s, q.g, again); }));
  closeInfos(el);
}

/** One person's month. They write a self review; their manager gives the rating; they read it and reply.
 * s: the month's figures, or null when they aren't yours to see. goals: theirs for that month.
 * @param {any} w @param {any} p @param {string} m @param {any} r @param {any} s @param {any[]} goals @param {() => void} changed */
export function openReview(w, p, m, r, s, goals, changed) {
  const self = p.id === w.me, f = r?.figures || {}, name = p.name.split(' ')[0], rated = !!r?.rating;
  const saved = [f.tasks_due > 0 && `${f.tasks_on_time} of ${plural(f.tasks_due, 'task')} on time`, f.routines_due > 0 && `${f.routines_on_time} of ${plural(f.routines_due, 'routine')} on time`, f.percent != null && `${f.percent}% overall`, f.goals > 0 && `${f.goals_achieved} of ${plural(f.goals, 'goal')} achieved`].filter(Boolean).join(', ');
  const set = goals.filter((g) => g.status !== 'proposed'), rate = goalRate(goals, m), fig = (key, value, label, sub) => rowFig(key, value, label, sub);
  const d = openDrawer(`${monthName(m)} review`, html`<div class="wk-t-head"><p class="small muted">${self ? 'Your review' : p.name}</p>${rated ? html`<h3 class="wk-t-title">${ratingPill(r.rating)}</h3><p class="small muted">Given by ${w.name(r.reviewed_by)}, ${fmtDateTime(r.rated_at)}${saved ? `. Based on ${saved}` : ''}.</p>` : ''}</div>
    ${rated && self && r.note ? html`<section><h3>Your manager's review</h3><p class="prose">${r.note}</p></section>` : ''}
    <section><h3>Goals</h3>${set.length ? html`<p class="small muted">${rate.achieved} of ${rate.set} achieved${rate.partly ? `, ${rate.partly} partly` : ''}.</p><ul class="wk-list">${set.map((g) => html`<li class="wk-row"><span class="wk-open is-static"><span class="wk-title">${g.title}</span><span class="small muted">${g.status === 'in_progress' ? `${g.progress}%` : g.status === 'agreed' ? 'Not started' : GOAL_STATUS[g.status] === 'Carried over' ? 'Into the next month' : fmtDate(ukToday(new Date(g.closed_at || g.updated_at)))}</span></span><span class="wk-tags">${goalPill(g)}</span></li>`)}</ul>` : html`<p class="muted small">No goals were agreed for this month.</p>`}</section>
    ${self && !rated ? html`<form class="form" id="wk-self"><label class="f">Your self review<textarea name="text" rows="6" maxlength="4000" required placeholder="What went well, what was hard, and what would help next month">${r?.self_review || ''}</textarea></label><p class="small muted">Keep it short. Your managers can read it. You can change it until your manager finishes the review.</p><div class="btns"><button class="btn">${r?.self_review ? 'Save' : 'Send self review'}</button></div></form>`
      : html`<section><h3>${self ? 'Your' : `${name}'s`} self review</h3>${r?.self_review ? html`<p class="prose">${r.self_review}</p>` : html`<p class="muted small">Not written${self ? '' : ' yet'}.</p>`}</section>`}
    ${s ? html`<section><h3>Figures</h3><div class="wk-rows">${fig('onTime', `${s.onTime.length} of ${s.due.length}`, 'Tasks on time', 'Due this month')}${s.late.length ? fig('late', s.late.length, 'Late or missed', '') : ''}${s.blocked.length ? fig('blocked', s.blocked.length, 'Blocked now', 'Left out') : ''}${s.moved.length ? fig('moved', s.moved.length, 'Due date moved', 'Worth asking about') : ''}${s.toAgree.length ? fig('toAgree', s.toAgree.length, 'Date to agree', 'The new date isn\'t used until you do') : ''}
        ${s.routines.counted ? html`<div class="wk-rowfig is-still"><span class="wk-rf-n"><b>${s.routines.on_time} of ${s.routines.counted}</b></span><span class="wk-rf-l">Routines on time<small>${s.routines.missed} missed</small></span></div>` : ''}</div>
      <p class="wk-suggest">${s.rating ? html`Suggested: ${ratingPill(s.rating)} <span class="muted">${s.percent}%</span>` : html`<span class="muted">Too little was due this month to suggest a rating.</span>`}</p></section>` : ''}
    ${self ? '' : html`${r?.reply ? html`<section><h3>${name}'s reply</h3><p class="prose">${r.reply}</p></section>` : ''}
      <form class="form" id="wk-gr"><fieldset class="wk-gradepick is-five"><legend>Rating</legend>${TOP_FIRST.map((k) => html`<label><input type="radio" name="rating" value="${k}" required ${r?.rating === k ? 'checked' : ''}><span>${k} ${RATINGS[k]}</span></label>`)}</fieldset>
        <label class="f"><span id="wk-why">Your review</span><textarea name="note" rows="5" maxlength="4000" placeholder="What went well, and what would help next month">${r?.note || ''}</textarea></label>
        <div class="btns"><button type="button" class="btn secondary small" id="wk-raise">Add an area to improve</button></div>
        <p class="small muted">${name} will see the rating, your review and these figures, and can reply. Think about how hard the work was before you confirm. If you change it later, both of you can still see what it said before.</p><div class="btns"><button class="btn">${rated ? 'Save changes' : 'Confirm review'}</button></div></form>`}
    ${self && rated ? html`<form class="form" id="wk-re"><label class="f">Your reply (optional)<textarea name="reply" rows="5" maxlength="4000" placeholder="Anything you'd like to add or disagree with">${r.reply || ''}</textarea></label><p class="small muted">Your managers can read this.</p><div class="btns"><button class="btn">${r.reply ? 'Save reply' : 'Send reply'}</button></div></form>` : ''}`);
  d.classList.add('wk-drawer');
  if (r?.id) earlier(d, w, r.id);
  $$('[data-fig]', d).forEach((b) => b.addEventListener('click', () => { const k = b.dataset.fig; openList(w, { onTime: 'Finished on time', late: 'Late or missed', blocked: 'Blocked now', moved: 'Due date moved', toAgree: 'Date to agree' }[k], s[k], k === 'blocked' ? 'open' : 'judged', changed); }));
  const g = $('#wk-gr', d);
  if (g) {
    const need = () => { const v = Number(formData(g).rating) || 0, low = v && v <= 3, must = low || (v && v !== s?.rating); g.note.required = !!must; $('#wk-why', g).textContent = low ? 'Why, and what would help next month' : must ? (s?.rating ? 'Why it differs from the suggestion' : 'Why') : 'Your review (optional)'; };
    g.addEventListener('change', need); need();
    $('#wk-raise', g).addEventListener('click', () => editArea({ id: p.id, name, self: false }, null, () => {}, { raisedIn: m }));
    g.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { const v = formData(g);
      must(await db.rpc('work_save_review', { p_person: p.id, p_month: `${m}-01`, p_rating: Number(v.rating), p_advised: s?.rating || null, p_note: v.note, p_figures: s ? { tasks_due: s.due.length, tasks_on_time: s.onTime.length, routines_due: s.routines.counted, routines_on_time: s.routines.on_time, blocked: s.blocked.length, moved: s.moved.length, ...(s.percent == null ? {} : { percent: s.percent }) } : {} }));
      toast(`${name} can now see this review.`); d.close(); changed(); }); });
  }
  $('#wk-self', d)?.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { must(await db.rpc('work_save_self_review', { p_month: `${m}-01`, p_text: formData(e.target).text })); toast('Self review saved.'); d.close(); changed(); }); });
  $('#wk-re', d)?.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { must(await db.rpc('work_reply_review', { p_id: r.id, p_reply: formData(e.target).reply })); toast('Reply saved.'); d.close(); changed(); }); });
}

/** What this review said before each change, if it was ever changed. */
async function earlier(d, w, id) {
  const box = document.createElement('div');
  $('.drawer-in', d).append(box);
  let rows = [];
  try { rows = must(await db.rpc('work_review_history', { p_review: id })); } catch (e) { render(box, html`<p class="muted small">Earlier versions didn't load: ${e.message}</p>`); return; }
  if (!rows?.length) return;
  render(box, html`<details class="p-det"><summary><strong class="pl-main">Earlier versions (${rows.length})</strong></summary><ul class="wk-comments">${rows.map((v) => html`<li><p class="small muted">Until ${fmtDateTime(v.replaced_at)}${v.replaced_by ? `, changed by ${w.name(v.replaced_by)}` : ''}</p>
    ${v.rating ? html`<p>${ratingPill(v.rating)}</p><p class="prose">${v.note || 'No comment.'}</p>` : ''}${v.self_review ? html`<p class="small"><strong>Self review</strong></p><p class="prose">${v.self_review}</p>` : ''}${v.reply ? html`<p class="small"><strong>Reply</strong></p><p class="prose">${v.reply}</p>` : ''}</li>`)}</ul></details>`);
}

/** @param {any} el @param {any} w @param {string[]} parts what comes after #/work/performance */
export default async function performance(el, w, parts) {
  if (parts[0] === 'p' && parts[1]) return person(el, w, parts[1]);
  if (parts[0] === 'activity') return activity(el, w);
  if (parts[0] === 'reviews' && w.leads.length) return reviews(el, w);
  if (parts[0] === 'summary' && w.manages) return summary(el, w);
  return dashboard(el, w);
}
