// #/work/performance/activity: how long Teams showed each person as active
// or inactive, in their working hours. You see your own, managers see their
// team, and the platform's owner sees everyone and chooses who else can.
// Off until the owner turns it on, which tells everyone. Only daily totals
// exist, and they are deleted after 90 days.
import { db, html, render, $, act, must, toast, openDrawer, emptyState, fmtDate, sectionGroup } from '../lib.js';
import { activityOf, clockTime, addDays, weekday, ukToday } from '../work.js';
import { initials } from '../charts.js';

const PERIODS = { today: 'Today', week: 'This week', month: 'Last 4 weeks', all: 'Last 90 days' };
const from = (k, t) => ({ today: t, week: addDays(t, 1 - weekday(t)), month: addDays(t, -27), all: addDays(t, -90) })[k];
const NOW = { active: 'Active', meeting: 'In a call or meeting', away: 'Away', offline: 'Offline', out: 'Out of office', unknown: 'Not known' };
let period = 'today', opened = false;

/** @param {any} el @param {any} w */
export default async function activity(el, w) {
  const t = ukToday(), start = from(period, t);
  const [status, rows] = await Promise.all([db.rpc('work_activity_status').then(must), db.from('work_activity').select('*').gte('day', start).order('day').range(0, 9999).then(must)]);
  if (!el.isConnected) return;
  const again = () => activity(el, w).catch((e) => toast(e.message, 'error'));
  const people = w.people.filter((p) => p.active && status.sees.includes(p.id)).map((p) => ({ p, a: activityOf(rows.filter((r) => r.user_id === p.id)), on: status.connected.includes(p.id) }));
  const seen = people.filter((x) => x.a.total), none = people.filter((x) => !x.a.total), team = people.length > 1;
  const now = (x) => { if (period !== 'today' || !x.a.now) return ''; const m = clockTime(x.a.now.seconds); return html`<span class="wk-now is-${x.a.now.state}">${NOW[x.a.now.state]}${x.a.now.state === 'out' || x.a.now.state === 'unknown' ? '' : ` for ${m}`}</span>`; };
  const pc = (n, x) => (x.a.total ? (100 * n) / x.a.total : 0);
  const row = (x) => html`<li><div class="wk-b-head"><span class="avatar-sm" aria-hidden="true">${initials(x.p.name)}</span><strong>${x.p.id === w.me ? `${x.p.name} (you)` : x.p.name}</strong>${now(x)}</div>
    <div class="wk-b-bar wk-act-bar" aria-hidden="true">${x.a.active ? html`<i style="width:${pc(x.a.active, x)}%"></i>` : ''}${x.a.meeting ? html`<i class="is-call" style="width:${pc(x.a.meeting, x)}%"></i>` : ''}${x.a.inactive ? html`<i class="is-open" style="width:${pc(x.a.inactive, x)}%"></i>` : ''}</div>
    <dl class="wk-act-figs"><div><dt>Active</dt><dd>${clockTime(x.a.active)}</dd></div><div><dt>Calls and meetings</dt><dd>${clockTime(x.a.meeting)}</dd></div><div><dt>Inactive</dt><dd>${clockTime(x.a.inactive)}</dd></div><div><dt>Longest inactive${period === 'today' ? '' : ' in a day'}</dt><dd>${clockTime(x.a.longest)}</dd></div></dl></li>`;
  const names = new Intl.ListFormat('en-GB');
  const unlinked = none.filter((x) => !x.on).map((x) => (x.p.id === w.me ? 'you' : x.p.name)), quiet = none.filter((x) => x.on).map((x) => (x.p.id === w.me ? 'you' : x.p.name));
  render(el, html`<div class="page-head"><div><h1>Teams activity</h1><p>${status.on_since ? `Recorded since ${fmtDate(ukToday(new Date(status.on_since)))}, in working hours only.` : 'Not being recorded.'}</p></div>
      <div class="btns">${status.owner ? html`<button type="button" class="btn secondary" id="wk-act-switch">${status.on_since ? 'Turn off' : 'Turn on'}</button>` : ''}<a class="btn secondary" href="#/work/performance">All figures</a></div></div>
    ${status.on_since || rows.length ? html`<div class="filters wk-filters"><label class="f">Period<select id="wk-act-p">${Object.entries(PERIODS).map(([k, v]) => html`<option value="${k}" ${k === period ? 'selected' : ''}>${v}</option>`)}</select></label></div>
      <section class="wk-cd"><header><h2>${team ? 'Active and inactive time' : 'Your active and inactive time'}</h2></header>
        ${seen.length ? html`<p class="wk-key wk-act-key"><span><i></i>Active</span><span><i class="is-call"></i>Calls and meetings</span><span><i class="is-open"></i>Inactive</span></p><ul class="wk-bars">${seen.slice(0, 12).map(row)}</ul>${seen.length > 12 ? html`<details class="p-det"><summary><strong class="pl-main">${seen.length - 12} more</strong></summary><ul class="wk-bars">${seen.slice(12).map(row)}</ul></details>` : ''}` : html`<p class="muted">Nothing recorded ${period === 'today' ? 'yet today' : 'in this period'}.</p>`}
        ${unlinked.length ? html`<p class="wk-say">Nothing is recorded for ${names.format(unlinked)}, because Microsoft 365 isn't connected.</p>` : ''}${quiet.length && seen.length ? html`<p class="wk-say">Nothing recorded ${period === 'today' ? 'yet today' : 'in this period'} for ${names.format(quiet)}.</p>` : ''}</section>`
    : html`<section class="panel">${emptyState('waiting', status.owner ? 'Teams activity is off. Turning it on tells everyone in Athlete Lab that day.' : 'Teams activity is off. If it is turned on, you will be told.')}</section>`}
    ${status.owner ? whoCan(w, status) : ''}
    <details class="learn wk-about" ${status.on_since ? 'open' : ''}><summary>What this can and can't tell you</summary><div>
      <p>Every five minutes in someone's working hours, Athlete Lab asks Teams what it is showing for them and adds it to that day's total. <strong>Active</strong> means Available, Busy, Focusing or Do not disturb. <strong>Inactive</strong> means Away, Be right back or Offline. Out of office isn't counted.</p>
      <p><strong>Inactive doesn't mean not working.</strong> Teams can show Away when a computer is locked or hasn't been touched for a while, so phone calls, visits, reading, paperwork and working away from Teams all look inactive. People can also set their own status. Lunch and breaks are included. Ask before drawing any conclusion.</p>
      <p>These figures aren't used in monthly ratings. You can see yours, and so can your managers and the platform's owner${status.seen_by.length ? html`, and ${names.format(status.seen_by)}, because the owner allowed it` : ''}. Only daily totals and the current status are kept, never a record of each change, and they are deleted after 90 days. Messages, calls and files in Teams are never read.</p>
      <p>Only people who have connected Microsoft 365 are included. If your figures look wrong or you object to this, tell your manager or an Athlete Lab admin.</p></div></details>`);
  $('#wk-see', el)?.addEventListener('submit', (e) => { e.preventDefault(); const f = new FormData(e.target), who = String(f.get('viewer')), whose = String(f.get('person')) || null;
    act(e.submitter, async () => { must(await db.rpc('work_activity_allow', { p_viewer: who, p_person: whose })); opened = true; toast(`${w.name(who)} can see ${whose ? `${w.name(whose)}'s` : 'everyone\'s'} Teams activity.`); await again(); }); });
  el.querySelectorAll('[data-unsee]').forEach((b) => b.addEventListener('click', () => act(b, async () => { must(await db.rpc('work_activity_disallow', { p_id: b.dataset.unsee })); opened = true; toast('They can no longer see it.'); await again(); })));
  $('#wk-act-p', el)?.addEventListener('change', (e) => { period = e.target.value; again(); });
  $('#wk-act-switch', el)?.addEventListener('click', (e) => { if (!status.on_since) return turnOn(again);
    if (confirm('Turn off Teams activity? Nothing more is recorded. Totals already recorded are deleted after 90 days.')) act(e.currentTarget, async () => { must(await db.rpc('work_activity_switch', { p_on: false })); toast('Teams activity is off.'); await again(); }); });
}
/** The owner's choices: who sees Teams activity besides the person, their managers and the owner. */
function whoCan(w, status) {
  const staff = w.people.filter((p) => p.active), others = staff.filter((p) => p.id !== w.me), v = status.viewers, open = opened; opened = false;
  const line = (who, what, /** @type {any} */ end = '') => html`<li class="wk-row"><span class="wk-open is-static"><span class="wk-title">${who}</span><span class="small muted">${what}</span></span>${end}</li>`;
  return sectionGroup({ title: 'Who can see it', meta: v.length ? `You, managers and ${v.length} more` : 'You and managers', open, body: html`<ul class="wk-list">
      ${line('You', 'Everyone')}${line('Managers', 'The people they manage')}${line('Everyone in Athlete Lab', 'Only their own')}
      ${v.map((x) => line(w.name(x.viewer), x.person ? `${w.name(x.person)} only` : 'Everyone', html`<button type="button" class="btn secondary small" data-unsee="${x.id}" aria-label="Stop ${w.name(x.viewer)} seeing ${x.person ? w.name(x.person) : 'everyone'}">Remove</button>`))}</ul>
    ${others.length ? html`<form class="form wk-pad" id="wk-see"><div class="filters wk-filters"><label class="f">Also allow<select name="viewer" required><option value="">Choose a person</option>${others.map((p) => html`<option value="${p.id}">${p.name}</option>`)}</select></label>
      <label class="f">Whose activity<select name="person"><option value="">Everyone</option>${staff.map((p) => html`<option value="${p.id}">${p.id === w.me ? `${p.name} (you)` : p.name}</option>`)}</select></label><button class="btn">Allow</button></div>
      <p class="small muted">${status.on_since ? 'The people affected are told.' : 'Teams activity is off, so nothing is shown yet.'}</p></form>` : ''}` });
}
function turnOn(again) {
  const d = openDrawer('Turn on Teams activity', html`<p>This is monitoring staff, so UK data protection law asks for some things first. Please confirm each one.</p><form class="form" id="wk-on">
    <label class="check"><input type="checkbox" required><span>We have finished a data protection impact assessment that covers Teams activity.</span></label>
    <label class="check"><input type="checkbox" required><span>Staff have been told what is recorded, why, who sees it and how long it is kept.</span></label>
    <label class="check"><input type="checkbox" required><span>Managers know that Away in Teams doesn't mean not working.</span></label>
    <p class="small muted">Everyone in Athlete Lab is sent a notice as soon as you turn it on.</p><div class="btns"><button class="btn">Turn on and tell everyone</button></div></form>`);
  $('#wk-on', d).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { must(await db.rpc('work_activity_switch', { p_on: true })); toast('Teams activity is on. Everyone has been told.'); d.close(); await again(); }); });
}
