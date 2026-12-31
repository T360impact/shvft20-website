// Work's performance pages.
//   #/work/performance          figures for you, or your team
//   #/work/performance/summary  the week, for managers
//   #/work/performance/p/<id>   one person: figures, goals and one-to-ones
// The database sends the facts for each task you may see (migration
// 20261231180000); measure() in ../work.js turns them into figures. Every
// figure opens the list it was counted from. There is no score or ranking.
import { db, html, render, $, $$, formData, act, must, toast, pill, openDrawer, sectionGroup, fmtDate, fmtDateTime } from '../lib.js';
import { SPANS, HEAVY, span, measure, mix, load, toRaise, rates, workingTime, isOpen, ukToday } from '../work.js';
import { openTask, statusOf, priorityOf, dueOf } from './work-task.js';
import { openRoutine } from './work-routines.js';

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
  open: () => '', late: () => '' };

/** @param {any} w @param {string} title @param {any[]} tasks @param {string} note @param {() => any} changed */
function openList(w, title, tasks, note, changed) {
  const d = openDrawer(title, html`<p class="muted small">${plural(tasks.length, 'task')}</p>`);
  d.classList.add('wk-drawer');
  const row = (t) => html`<li class="wk-row"><button type="button" class="wk-open" data-pick="${t.id}"><span class="wk-title">${t.title}</span>
      <span class="small muted">${[`#${t.ref}`, w.name(t.owner_id), w.project(t.project_id)?.name].filter(Boolean).join(' · ')}</span>${NOTE[note]?.(t, dayOf(w, t.owner_id)) ? html`<span class="small">${NOTE[note](t, dayOf(w, t.owner_id))}</span>` : ''}</button>
    <span class="wk-tags">${note === 'dated' ? (ukToday(new Date(t.completed_at)) <= t.due_date ? pill('green', 'On time', 'approved') : pill('amber', 'Late', 'due')) : statusOf(t)}${priorityOf(t)}${dueOf(t)}</span></li>`;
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

/** The figures for one set of tasks, as tiles that open their lists. */
function tiles(w, m, rows, day) {
  const g = rates(rows);
  const tile = (key, value, label, sub = '', tone = '') => html`<button type="button" class="wk-stat ${tone ? `is-${tone}` : ''}" data-fig="${key}"><b>${value}</b><span>${label}</span><small>${sub}</small></button>`;
  const none = '–';
  return html`<section class="wk-perf"><h2>In this period</h2><div class="wk-stats">
      ${tile('assigned', m.assigned.length, 'Assigned', mix(m.assigned))}
      ${tile('done', m.done.length, 'Finished', mix(m.done))}
      ${tile('dated', m.rate == null ? none : `${m.rate}%`, 'On time', m.dated.length ? `${m.onTime.length} of ${m.dated.length} with a due date` : 'None finished with a due date')}
      ${rows.length ? tile('routines', g.done == null ? none : `${g.done}%`, 'Routines done', g.counted ? `${g.on_time + g.late} of ${g.counted}, ${g.missed} missed` : 'None due yet') : ''}</div></section>
    <section class="wk-perf"><h2>Right now</h2><div class="wk-stats">
      ${tile('open', m.open.length, 'Open', mix(m.open))}
      ${tile('late', m.late.length, 'Late', mix(m.late), m.late.length ? 'red' : '')}</div></section>
    <section class="wk-perf"><h2>How long tasks took</h2><div class="wk-stats">
      ${tile('toDone', workingTime(m.assignedToDone, day) || none, 'From assigned to finished', m.toDone.length ? `Middle of ${plural(m.toDone.length, 'task')}` : 'Nothing to time yet')}
      ${tile('going', workingTime(m.startedToDone, day) || none, 'From started to finished', m.going.length ? `Middle of ${plural(m.going.length, 'task')}` : 'Nothing to time yet')}</div></section>
    <section class="wk-perf"><h2>What got in the way</h2><div class="wk-stats">
      ${tile('blocked', m.blocked.length ? workingTime(m.blockedFor, day) : 0, 'Time blocked', m.blocked.length ? plural(m.blocked.length, 'task') : '')}
      ${tile('reopened', m.reopened.length, 'Reopened', '')}
      ${tile('moved', m.moved.length, 'Due date moved', '')}</div></section>`;
}
const TITLE = { assigned: 'Assigned', done: 'Finished', dated: 'Finished with a due date', open: 'Open now', late: 'Late now', toDone: 'From assigned to finished', going: 'From started to finished', blocked: 'Blocked in this period', reopened: 'Reopened in this period', moved: 'Due date moved in this period' };
function wireTiles(el, w, m, rows, changed) {
  $$('[data-fig]', el).forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.fig;
    if (k === 'routines') return openRoutineList(w, rows, changed);
    const list = k === 'dated' ? [...m.missed, ...m.onTime] : k === 'toDone' ? [...m.toDone].sort((x, y) => y.assigned_to_done - x.assigned_to_done) : k === 'going' ? [...m.going].sort((x, y) => y.started_to_done - x.started_to_done) : m[k];
    openList(w, TITLE[k], list, k, changed);
  }));
}
const how = html`<details class="learn wk-about"><summary>How the figures are worked out</summary><div>
  <p>Press any figure to see the tasks it counts. A task counts for whoever has it now, from the day it became theirs. Private tasks and private routines are never counted.</p>
  <p>On time means finished by the due date the task has now, out of finished tasks that had one. If a due date was moved, the list says so. Times are in working hours only, leaving out days off and bank holidays, and time a task sat finished before being reopened. We show the middle one, so a single long task doesn't skew it. Leave and sickness aren't taken out.</p>
  <p>Open and late are as things stand today. Everything else is for the period you choose. Tasks brought in already finished are left out.</p>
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
  const [all, routines] = await Promise.all([facts(from, to), routineFigures(from, to)]);
  if (!el.isConnected) return;
  const again = () => dashboard(el, w).catch((e) => toast(e.message, 'error'));
  const team = w.people.filter((p) => p.mine);
  if (!w.manages) pick.who = 'me';
  else if (pick.who !== '' && pick.who !== 'me' && !team.some((p) => p.id === pick.who)) pick.who = '';
  const who = pick.who === 'me' ? [w.me] : pick.who ? [pick.who] : team.map((p) => p.id);
  const inProject = (t) => !pick.project || t.project_id === pick.project;
  const list = all.filter((t) => who.includes(t.owner_id) && inProject(t));
  const m = measure(list, from, to, today);
  const rows = pick.project ? [] : shared(routines).filter((r) => who.includes(r.user_id));
  const byPerson = who.length > 1 ? team.map((p) => ({ p, m: measure(list.filter((t) => t.owner_id === p.id), from, to, today) })).filter((x) => x.p.active || x.m.done.length || x.m.open.length) : [];
  const projects = [...new Set(list.map((t) => t.project_id))].map((id) => ({ id, name: id ? w.project(id)?.name || 'Another project' : 'No project', m: measure(list.filter((t) => t.project_id === id), from, to, today) }))
    .filter((x) => x.m.done.length || x.m.open.length).sort((a, b) => Number(!a.id) - Number(!b.id) || a.name.localeCompare(b.name));
  render(el, html`<div class="page-head"><div><h1>${pick.who === 'me' ? 'Your figures' : pick.who ? w.name(pick.who) : 'Your team\'s figures'}</h1><p>${spanText([from, to])}</p></div>
      <div class="btns">${w.manages ? html`<a class="btn secondary" href="#/work/performance/summary">Weekly summary</a>` : ''}<a class="btn secondary" href="#/work/performance/p/${who.length === 1 ? who[0] : w.me}">${who.length === 1 && who[0] !== w.me ? 'Goals and one-to-ones' : 'My goals and one-to-ones'}</a></div></div>
    <div class="filters wk-filters">${periodFields()}
      ${w.manages ? html`<label class="f">Who<select data-p="who"><option value="">My team</option><option value="me" ${pick.who === 'me' ? 'selected' : ''}>Me</option>${team.map((p) => html`<option value="${p.id}" ${pick.who === p.id ? 'selected' : ''}>${p.name}</option>`)}</select></label>` : ''}
      ${w.projects.length ? html`<label class="f">Project<select data-p="project"><option value="">All</option>${w.projects.map((p) => html`<option value="${p.id}" ${pick.project === p.id ? 'selected' : ''}>${p.name}</option>`)}</select></label>` : ''}</div>
    <div id="wk-tiles">${tiles(w, m, rows, who.length === 1 ? dayOf(w, who[0]) : 480)}</div>
    ${pick.project ? html`<p class="small muted">Routines don't belong to projects, so they aren't shown here.</p>` : ''}
    ${byPerson.length ? html`<section class="wk-perf"><h2>By person</h2><ul class="wk-list panel">${byPerson.map(({ p, m: x }) => html`<li class="wk-row"><a class="wk-open" href="#/work/performance/p/${p.id}"><span class="wk-title">${p.active ? p.name : `${p.name} (left Work)`}</span><span class="small muted">${x.open.length ? `Open: ${mix(x.open)}` : 'No open tasks'}</span></a>${smallFigs(x)}</li>`)}</ul></section>` : ''}
    ${projects.length > 1 ? html`<section class="wk-perf"><h2>By project</h2><ul class="wk-list panel">${projects.map((x) => html`<li class="wk-row">${x.id ? html`<button type="button" class="wk-open" data-project="${x.id}"><span class="wk-title">${x.name}</span><span class="small muted">${x.m.open.length ? `Open: ${mix(x.m.open)}` : 'No open tasks'}</span></button>` : html`<span class="wk-open is-static"><span class="wk-title">${x.name}</span></span>`}${smallFigs(x.m)}</li>`)}</ul></section>` : ''}
    ${how}`);
  wirePeriod(el, again);
  wireTiles($('#wk-tiles', el), w, m, rows, again);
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

const GOAL = { open: ['blue', 'Open'], met: ['green', 'Met'], dropped: ['grey', 'Dropped'] };
async function person(el, w, id) {
  const p = w.person(id), self = id === w.me;
  if (!p || !(self || p.mine)) { render(el, html`<div class="panel"><p class="muted">This page is for ${p ? `${p.name} and their managers` : 'someone who has left Work'}.</p><p><a class="btn secondary" href="#/work/performance">Your figures</a></p></div>`); return; }
  const [from, to] = dates(), today = ukToday(), week = span('lastweek', today);
  const [all, routines, before, goals, meetings, agreed] = await Promise.all([facts(from, to), routineFigures(from, to), routineFigures(...week),
    db.from('work_goals').select('*').eq('person_id', id).order('created_at').range(0, 199).then(must), db.from('work_one_to_ones').select('*').eq('person_id', id).order('met_on', { ascending: false }).range(0, 199).then(must),
    db.rpc('work_one_to_one_agreed', { p_person: id }).then(must)]);
  if (!el.isConnected) return;
  const again = () => person(el, w, id).catch((e) => toast(e.message, 'error'));
  const list = all.filter((t) => t.owner_id === id), rows = shared(routines).filter((r) => r.user_id === id);
  const m = measure(list, from, to, today);
  const boss = self ? w.person(p.manager_id) : null;
  const canMeet = !self || (boss && boss.active);
  const direct = !self && p.manager_id === w.me;
  const raise = self ? [] : toRaise(list, shared(before).filter((r) => r.user_id === id), direct ? lastMet(meetings, id, w.me) : undefined, today);
  const openGoals = goals.filter((g) => g.status === 'open'), closed = goals.filter((g) => g.status !== 'open');
  const goalRow = (g) => html`<li class="wk-row"><button type="button" class="wk-open" data-goal="${g.id}"><span class="wk-title">${g.title}</span><span class="small muted">${[g.target_date && `By ${fmtDate(g.target_date)}`, g.closed_at && `${GOAL[g.status][1]} ${ukDay(g.closed_at)}`].filter(Boolean).join(' · ')}</span></button><span class="wk-tags">${g.status === 'open' && g.target_date && g.target_date < today ? pill('amber', 'Past its date', 'due') : pill(GOAL[g.status][0], GOAL[g.status][1])}</span></li>`;
  const acts = agreed || [], todo = acts.filter(isOpen);
  const meetRow = (o) => { const n = acts.filter((a) => a.one_to_one_id === o.id); return html`<li class="wk-row"><button type="button" class="wk-open" data-meet="${o.id}"><span class="wk-title">${fmtDate(o.met_on)}</span><span class="small muted">${[o.met_on > today && 'Coming up', self && w.name(o.manager_id), n.length ? `${plural(n.length, 'action')}, ${n.filter(isOpen).length} open` : 'No actions'].filter(Boolean).join(' · ')}</span></button></li>`; };
  const actRow = (a) => html`<li class="wk-row">${a.can_open ? html`<button type="button" class="wk-open" data-pick="${a.task_id}"><span class="wk-title">${a.title}</span><span class="small muted">${w.name(a.owner_id)}</span></button>` : html`<span class="wk-open is-static"><span class="wk-title">${a.title}</span><span class="small muted">${w.name(a.owner_id)}</span></span>`}<span class="wk-tags">${statusOf(a)}${dueOf(a)}</span></li>`;
  const add = (key, label) => html`<button type="button" class="btn secondary small" id="${key}">${label}</button>`;
  render(el, html`<div class="page-head"><div><h1>${self ? 'Your goals and one-to-ones' : p.name}</h1><p>${self ? (boss ? `Your manager is ${boss.name}.` : 'You don\'t have a manager in Work yet.') : 'Goals, one-to-ones and figures.'}</p></div><div class="btns"><a class="btn secondary" href="#/work/performance">All figures</a></div></div>
    <div class="wk-groups">
      ${raise.length ? sectionGroup({ title: 'Worth talking about', meta: plural(raise.length, 'thing'), open: true, body: html`<ul class="wk-list">${raise.slice(0, 5).map((x) => raiseLine(x, id))}</ul>${raise.length > 5 ? html`<details class="p-det wk-pad"><summary><strong class="pl-main">${raise.length - 5} more</strong></summary><ul class="wk-list">${raise.slice(5).map((x) => raiseLine(x, id))}</ul></details>` : ''}` }) : ''}
      ${sectionGroup({ title: 'Agreed actions', meta: acts.length ? `${todo.length} open, ${acts.length - todo.length} closed` : 'None yet', open: todo.length > 0, body: acts.length ? html`${todo.length ? html`<ul class="wk-list">${todo.map(actRow)}</ul>` : ''}${acts.length > todo.length ? html`<details class="p-det wk-pad"><summary><strong class="pl-main">Closed (${acts.length - todo.length})</strong></summary><ul class="wk-list">${acts.filter((a) => !isOpen(a)).map(actRow)}</ul></details>` : ''}` : html`<p class="muted small wk-pad">Actions you agree in a one-to-one are listed here, and added to that person's tasks.</p>` })}
      ${sectionGroup({ title: 'One-to-ones', meta: meetings.length ? plural(meetings.length, 'one-to-one') : 'None yet', open: true, body: html`${meetings.length ? html`<ul class="wk-list">${meetings.slice(0, 5).map(meetRow)}</ul>${meetings.length > 5 ? html`<details class="p-det wk-pad"><summary><strong class="pl-main">Earlier (${meetings.length - 5})</strong></summary><ul class="wk-list">${meetings.slice(5).map(meetRow)}</ul></details>` : ''}` : ''}
        <div class="wk-pad">${canMeet ? add('wk-meet', 'Add a one-to-one') : ''}<p class="small muted">Only the two people in a one-to-one can read its notes. Both can read everything written there.</p></div>` })}
      ${sectionGroup({ title: 'Goals', meta: openGoals.length ? `${openGoals.length} open` : 'None open', open: true, body: html`${openGoals.length ? html`<ul class="wk-list">${openGoals.map(goalRow)}</ul>` : ''}${closed.length ? html`<details class="p-det wk-pad"><summary><strong class="pl-main">Met or dropped (${closed.length})</strong></summary><ul class="wk-list">${closed.map(goalRow)}</ul></details>` : ''}
        <div class="wk-pad">${add('wk-goal', 'Add a goal')}<p class="small muted">Seen by ${self ? 'you and your managers' : `${p.name} and their managers`}.</p></div>` })}</div>
    <div class="wk-perf-head"><h2>Figures, ${spanText([from, to])}</h2><div class="filters wk-filters">${periodFields()}</div></div>
    <div id="wk-tiles">${tiles(w, m, rows, dayOf(w, id))}</div>${how}`);
  wirePeriod(el, again); wireTiles($('#wk-tiles', el), w, m, rows, again); wireRaise(el, w, again);
  $('#wk-goal', el).addEventListener('click', () => editGoal(id, null, again));
  $$('[data-goal]', el).forEach((b) => b.addEventListener('click', () => editGoal(id, goals.find((g) => g.id === b.dataset.goal), again)));
  $('#wk-meet', el)?.addEventListener('click', () => addMeeting(w, id, self ? boss : p, again));
  $$('[data-meet]', el).forEach((b) => b.addEventListener('click', () => openMeeting(w, b.dataset.meet, again)));
}

function editGoal(who, g, done) {
  const d = openDrawer(g ? 'Goal' : 'Add a goal', html`<form class="form" id="wk-g"><label class="f">Goal<input name="title" required maxlength="200" value="${g?.title || ''}" placeholder="For example: run the spring event on my own"></label>
    <label class="f">Details (optional)<textarea name="detail" rows="4" maxlength="4000">${g?.detail || ''}</textarea></label>
    <div class="fields"><label class="f">By when (optional)<input type="date" name="target_date" value="${g?.target_date || ''}"></label>${g ? html`<label class="f">Where it's got to<select name="status">${Object.entries(GOAL).map(([k, v]) => html`<option value="${k}" ${k === g.status ? 'selected' : ''}>${v[1]}</option>`)}</select></label>` : ''}</div>
    <div class="btns"><button class="btn">${g ? 'Save' : 'Add goal'}</button></div></form>`);
  d.classList.add('wk-drawer');
  const f = $('#wk-g', d);
  if (!g) $('[name=title]', f).focus();
  f.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { must(await db.rpc('work_save_goal', { p_id: g?.id || null, p: { ...formData(f), ...(g ? {} : { person_id: who }) } })); toast(g ? 'Saved.' : 'Goal added.'); d.close(); done(); }); });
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
        <form class="form wk-act" id="wk-a" autocomplete="off"><label class="f">Add an action<input name="title" required maxlength="200" placeholder="What was agreed"></label><div class="fields"><label class="f">Who<select name="owner">${[o.person_id, o.manager_id].filter((x) => x && w.person(x)?.active).map((x) => html`<option value="${x}">${x === w.me ? 'Me' : w.name(x)}</option>`)}</select></label><label class="f">Due (optional)<input type="date" name="due"></label></div>
          <div class="btns"><button class="btn secondary">Add action</button></div><p class="small muted">It becomes a task for that person, and follows the usual rules on who can see tasks.</p></form></section>
      <section><h3>${first}'s notes</h3>${o[theirs] ? html`<p class="prose">${o[theirs]}</p>` : html`<p class="muted small">Nothing yet.</p>`}</section>
      <form class="form" id="wk-n"><label class="f">Your notes<textarea name="notes" rows="7" maxlength="20000">${o[mineIs] || ''}</textarea></label><label class="f">Date<input type="date" name="met_on" required value="${o.met_on}"></label>
        <div class="btns"><button class="btn">Save</button>${!acts.length && !o.manager_notes && !o.person_notes ? html`<button type="button" class="btn danger" id="wk-m-del">Remove</button>` : ''}</div><p class="small muted">Last changed ${fmtDateTime(o.updated_at)}. Only the two of you can read this.</p></form>`);
    $$('[data-pick]', box).forEach((b) => b.addEventListener('click', () => { d.close(); openTask(w, b.dataset.pick, changed); }));
    const notes = $('#wk-n', box);
    $('#wk-a', box).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { const f = formData(e.target), kept = notes.notes.value;
      must(await db.rpc('work_one_to_one_action', { p_id: id, p_title: f.title, p_owner: f.owner, p_due: f.due || null })); toast('Action added.'); dirty = true; await loadIt(); $('#wk-n', box).notes.value = kept; $('#wk-a [name=title]', box).focus(); }); });
    notes.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { must(await db.rpc('work_save_one_to_one', { p_id: id, p: formData(notes) })); toast('Saved.'); dirty = true; d.close(); }); });
    $('#wk-m-del', box)?.addEventListener('click', (e) => { if (confirm('Remove this one-to-one? It has no notes or actions.')) act(e.currentTarget, async () => { must(await db.rpc('work_delete_one_to_one', { p_id: id })); toast('Removed.'); dirty = true; d.close(); }); });
  };
  try { await loadIt(); } catch (e) { render(box, html`<p class="muted">That didn't load: ${e.message}</p>`); }
}

/** @param {any} el @param {any} w @param {string[]} parts what comes after #/work/performance */
export default async function performance(el, w, parts) {
  if (parts[0] === 'p' && parts[1]) return person(el, w, parts[1]);
  if (parts[0] === 'summary' && w.manages) return summary(el, w);
  return dashboard(el, w);
}
