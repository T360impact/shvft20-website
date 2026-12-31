// #/work/leave: Time off. Requests waiting for you, and a calendar of who is
// off. The calendar only ever says "Leave": the database doesn't send whether
// it was a holiday or sickness, to anyone.
import { db, html, render, $, $$, act, must, toast, sectionGroup, formData, fmtDate } from '../lib.js';
import { addDays, addMonths, dayCount, leaveWhen, monthGrid, ukToday } from '../work.js';
import { clashText, editLeave, lead } from './work-staff.js';

let month = '';
/** @param {any} el @param {any} w */
export default async function leave(el, w) {
  const today = ukToday(); month ||= today.slice(0, 7);
  const weeks = monthGrid(month), days = weeks.flat();
  const [off, waiting, mine] = await Promise.all([db.rpc('work_team_off', { p_from: days[0], p_to: days[days.length - 1] }).then(must), db.rpc('work_leave_waiting').then(must), db.rpc('work_leave_check', { p_person: w.me, p_from: today, p_to: today }).then(must)]);
  if (!el.isConnected) return;
  const again = () => leave(el, w).catch((e) => toast(e.message, 'error'));
  const y = mine.years[0], on = (d) => off.filter((o) => o.day === d).sort((a, b) => w.name(a.person_id).localeCompare(w.name(b.person_id)));
  const who = (o) => (o.person_id === w.me ? 'You' : w.name(o.person_id)), half = (o) => (Number(o.amount) === 0.5 ? ', half day' : '');
  const label = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(`${month}-01T12:00:00`));
  const chip = (o) => html`<span class="wk-chip" title="${who(o)}: Leave${half(o)}">${who(o)}: Leave${half(o)}</span>`;
  const ask = (r) => html`<li class="wk-sug"><h3>${w.name(r.person_id)}</h3><p>${leaveWhen(r, fmtDate)}, ${dayCount(r.days)}.${r.left == null ? '' : ` ${dayCount(Number(r.left)).replace(/^h/, 'H')} left before this.`}</p>${r.note ? html`<blockquote>${r.note}</blockquote>` : ''}${clashText(w, r.clashes)}
    <form class="form" data-ask="${r.id}"><label class="f">Comment (needed if you decline)<input name="note" maxlength="1000"></label><div class="btns"><button class="btn" value="yes">Approve</button><button class="btn secondary" value="no">Decline</button></div></form></li>`;
  const agenda = days.filter((d) => d.startsWith(month) && on(d).length);
  const bal = (n, label) => html`<div><b>${Number(n)}</b><span>${label}</span></div>`;
  render(el, html`${lead('Time off', y?.left == null ? 'Your allowance hasn\'t been set yet.' : `You have ${dayCount(y.left)} left${Number(y.asked) ? `, with ${dayCount(y.asked)} waiting for approval` : ''}.`, html`<a href="#/work/profile">Your leave</a><button type="button" class="btn" id="wk-l-new">Request annual leave</button>`,
      y?.left == null ? '' : html`<div class="wk-hero-figs">${bal(y.left, 'Left')}${bal(y.allowance, 'Allowance')}${bal(y.taken, 'Taken')}${bal(y.booked, 'Booked')}${bal(y.asked, 'Waiting for approval')}</div>`)}
    ${waiting.length ? html`<div class="wk-groups">${sectionGroup({ title: 'Waiting for you to decide', meta: `${waiting.length}`, open: true, body: html`<ul class="wk-sugs">${waiting.slice(0, 5).map(ask)}</ul>${waiting.length > 5 ? html`<details class="p-det wk-pad"><summary><strong class="pl-main">${waiting.length - 5} more</strong></summary><ul class="wk-sugs">${waiting.slice(5).map(ask)}</ul></details>` : ''}` })}</div>` : ''}
    <div class="wk-cal-head is-off"><h2>${label}</h2><div class="btns"><button type="button" class="btn secondary small" data-go="-1" aria-label="Previous month">Back</button><button type="button" class="btn secondary small" data-go="0">Today</button><button type="button" class="btn secondary small" data-go="1" aria-label="Next month">Next</button></div></div>
    <div class="wk-cal" role="table" aria-label="Who is off, ${label}"><div role="row" class="wk-cal-row wk-cal-days">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => html`<span role="columnheader">${d}</span>`)}</div>
      ${weeks.map((wk) => html`<div role="row" class="wk-cal-row">${wk.map((d) => { const l = on(d); return html`<div role="cell" class="wk-cell ${d.startsWith(month) ? '' : 'is-out'} ${d === today ? 'is-today' : ''}"><span class="wk-day is-text">${Number(d.slice(8))}</span>${l.slice(0, 3).map(chip)}${l.length > 3 ? html`<details class="wk-more-off"><summary class="small">${l.length - 3} more</summary>${l.slice(3).map(chip)}</details>` : ''}</div>`; })}</div>`)}</div>
    <div class="wk-agenda wk-groups">${agenda.length ? agenda.map((d) => sectionGroup({ title: new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d}T12:00:00`)), meta: `${on(d).length} off`, open: d >= today && d <= addDays(today, 7), body: html`<ul class="wk-list">${on(d).map((o) => html`<li class="wk-row"><span class="wk-open is-static">${who(o)}: Leave${half(o)}</span></li>`)}</ul>` })) : html`<p class="muted">Nobody is off this month.</p>`}</div>
    <p class="small muted" style="margin-top:16px">Shows your team${w.leads.length ? ' and the people you lead' : ''}. It never says what kind of leave it is.</p>`);
  $('#wk-l-new', el).addEventListener('click', () => act(null, async () => { const p = must(await db.rpc('work_profile', { p_person: w.me })); editLeave(w, { id: w.me, name: w.name(w.me), self: true, selfLed: p.self_led }, 'annual', null, again); }));
  $$('[data-go]', el).forEach((b) => b.addEventListener('click', () => { month = b.dataset.go === '0' ? today.slice(0, 7) : addMonths(month, Number(b.dataset.go)); again(); }));
  $$('[data-ask]', el).forEach((f) => f.addEventListener('submit', (e) => { e.preventDefault(); const yes = e.submitter.value === 'yes'; if (!yes && !f.note.value.trim()) { toast('Say why, so they know what to do next.', 'error'); f.note.focus(); return; }
    act(e.submitter, async () => { must(await db.rpc('work_decide_leave', { p_id: f.dataset.ask, p_approve: yes, p_note: formData(f).note })); toast(yes ? 'Leave approved.' : 'Leave declined.'); await again(); }); }));
}
