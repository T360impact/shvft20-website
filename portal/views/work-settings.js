// Athlete Lab's people and projects. Managers and Athlete Lab admins set up projects;
// only Athlete Lab admins (and the platform's owner) add people (before they have
// signed in, if they like), choose their role
// (only the owner makes someone an admin),
// manager, working hours, team, country and leave allowance, or take them
// out. None of that shows them anyone's goals, reviews or leave.
import { db, html, render, $, $$, formData, act, must, toast, pill, openDrawer, sectionGroup, fmtDate } from '../lib.js';
import { adminCall, linkBox } from './team.js';
import { newTask } from './work-task.js';
import { quotesList } from './work-quotes.js';

const ROLE = { admin: 'Athlete Lab admin', manager: 'Manager', member: 'Team member' };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const inviteLink = (token) => `${location.origin}/portal/?work_invite=${encodeURIComponent(token)}`;
const pattern = (p) => `${p.work_days.length === 5 && p.work_days.every((d, i) => d === i + 1) ? 'Monday to Friday' : p.work_days.map((d) => DAYS[d - 1]).join(', ')}, ${p.day_start} to ${p.day_end}`;
let lastResult = null;

/** @param {any} el @param {any} w @param {() => void} again */
export default function settings(el, w, again) {
  const s = w.setup, months = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(new Date(2027, i, 15)));
  const year = (y) => (s.settings.leave_month === 1 ? `${y}` : `${y} to ${y + 1}`);
  const unset = s ? w.people.filter((p) => p.active && !s.people[p.id]?.allowances.length) : [];
  const managers = (not) => w.people.filter((p) => p.active && p.role !== 'member' && p.id !== not);
  // Only the platform's owner chooses the admins, so nobody else is offered it, or can change one.
  const fixed = (r) => !w.owner && r === 'admin';
  const roleSelect = (r) => html`<label class="f">Role<select name="role">${Object.entries(ROLE).filter(([k]) => w.owner || (k === 'admin') === (r === 'admin')).map(([k, v]) => html`<option value="${k}" ${k === r ? 'selected' : ''}>${v}</option>`)}</select>${fixed(r) ? html`<span class="hint">Only the platform's owner can change an admin's role.</span>` : ''}</label>`;
  const managerSelect = (m, not) => html`<label class="f">Their manager<select name="manager_id"><option value="">Nobody</option>${managers(not).map((p) => html`<option value="${p.id}" ${p.id === m ? 'selected' : ''}>${p.name}</option>`)}</select></label>`;
  const person = (p) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${p.name}${p.id === w.me ? ' (you)' : ''}</strong>
      <span class="muted small">${[s?.people[p.id]?.job_title, p.manager_id ? `Managed by ${w.name(p.manager_id)}` : 'No manager', s?.people[p.id]?.country, p.work_days && pattern(p), s && (s.people[p.id]?.allowances.length ? '' : 'no leave allowance')].filter(Boolean).join(' · ')}</span></span>
    <span class="lw-row-tags">${p.active ? pill(p.role === 'member' ? 'grey' : 'blue', ROLE[p.role]) : pill('grey', 'Taken out')}<button type="button" class="btn secondary small" data-person="${p.id}">Change</button></span></li>`;
  const active = w.people.filter((p) => p.active && !p.waiting), joining = w.people.filter((p) => p.active && p.waiting);
  // Added before they have signed in: ready for work, with their invitation sent now or later.
  const inviteOf = (p) => w.invitations.find((i) => i.person_id === p.id), unadded = w.invitations.filter((i) => !i.person_id);
  const sent = (i) => (!i.sent_at ? pill('amber', 'Not invited yet') : i.expired ? pill('amber', 'Invitation expired') : pill('blue', 'Invited'));
  const joiner = (p) => { const i = inviteOf(p), x = s?.people[p.id]; return html`<li class="lw-row static"><span class="lw-row-main"><strong>${p.name}</strong>
      <span class="muted small">${[x?.job_title || ROLE[p.role], x?.start_date && `Starts ${fmtDate(x.start_date)}`, p.manager_id ? `Managed by ${w.name(p.manager_id)}` : 'No manager', p.email].filter(Boolean).join(' · ')}</span></span>
    <span class="lw-row-tags">${i ? sent(i) : ''}${w.in_work ? html`<button type="button" class="btn secondary small" data-task-for="${p.id}">Add a task</button>` : ''}${i ? html`<button type="button" class="btn secondary small" data-resend="${i.id}">${i.sent_at ? 'Resend invitation' : 'Send invitation'}</button>` : ''}<button type="button" class="btn secondary small" data-person="${p.id}">Change</button></span></li>`; };
  const gone = w.people.filter((p) => !p.active);
  const project = (p) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${p.name}</strong><span class="muted small">${p.everyone ? 'Shared with everyone in Athlete Lab' : `Shared with ${p.members.map((m) => w.name(m)).join(', ') || 'nobody yet'}`}</span></span>
    <span class="lw-row-tags">${p.archived ? pill('grey', 'Archived') : ''}${w.lead ? html`<button type="button" class="btn secondary small" data-project="${p.id}">Change</button>` : ''}</span></li>`;
  const live = w.projects.filter((p) => !p.archived);
  const old = w.projects.filter((p) => p.archived);

  render(el, html`<div class="page-head"><div><h1>People and projects</h1><p>Managers see the work of the people they manage. Everyone sees the tasks in the projects shared with them.</p></div>
      ${w.lead || w.admin ? html`<div class="btns">${w.lead ? html`<button type="button" class="btn secondary" id="wk-project">Add a project</button>` : ''}${w.admin ? html`<button type="button" class="btn" id="wk-new-staff">Add staff</button>` : ''}</div>` : ''}</div>
    ${lastResult || ''}
    ${w.admin ? html`<div class="wk-groups">${joining.length ? sectionGroup({ title: 'Still to join', meta: `${joining.length}`, open: true, body: html`<ul class="lw-list">${joining.map(joiner)}</ul><p class="small muted" style="padding:12px 0 0">They can be given tasks, goals and routines now. Nothing is emailed to them except their invitation. Routines start once they have signed in and reached their start date.</p>` }) : ''}
      ${sectionGroup({ title: 'People', meta: `${active.length}`, open: true, body: active.length ? html`<ul class="lw-list">${active.map(person)}</ul>` : html`<p class="empty">Nobody yet.</p>` })}
      ${unadded.length ? sectionGroup({ title: 'Waiting to accept', meta: `${unadded.length}`, open: true, body: html`<ul class="lw-list">${unadded.map((i) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${i.full_name}</strong><span class="muted small">${i.email} · ${ROLE[i.role]}${i.sent_at ? '' : ' · not emailed'}</span></span>
        <span class="lw-row-tags">${i.expired ? pill('amber', 'Expired') : pill('blue', `Expires ${fmtDate(i.expires_at)}`)}<button type="button" class="btn secondary small" data-addnow="${i.id}">Add them now</button><button type="button" class="btn secondary small" data-resend="${i.id}">Resend</button><button type="button" class="linkbtn small" data-cancel="${i.id}">Cancel</button></span></li>`)}</ul>` }) : ''}
      ${gone.length ? sectionGroup({ title: 'Taken out', meta: `${gone.length}`, body: html`<ul class="lw-list">${gone.map(person)}</ul>` }) : ''}
      ${w.addable.length ? sectionGroup({ title: 'Add a staff admin', meta: 'They already have a login', body: html`<div class="wk-pad"><form class="form" id="wk-add"><div class="fields"><label class="f">Staff admin<select name="user">${w.addable.map((p) => html`<option value="${p.id}">${p.name}</option>`)}</select></label>${roleSelect('member')}${managerSelect('')}</div><div class="btns"><button class="btn secondary">Add to Athlete Lab</button></div></form></div>` }) : ''}</div>` : ''}
    ${w.admin ? html`<div class="wk-groups" style="margin-top:20px">${sectionGroup({ title: 'Job roles', meta: `${w.jobs.length}`, body: html`${w.jobs.length ? html`<ul class="lw-list">${w.jobs.map((j) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${j.name}</strong><span class="muted small">${j.members.map((m) => w.name(m)).join(', ') || 'Nobody yet'}</span></span><span class="lw-row-tags"><button type="button" class="btn secondary small" data-job="${j.id}">Change</button></span></li>`)}</ul>` : html`<p class="empty" style="padding:12px">No job roles yet. Give a routine to a job role and whoever holds it gets it.</p>`}<div class="wk-pad"><button type="button" class="btn secondary small" id="wk-job">Add a job role</button></div>` })}</div>` : ''}
    ${s ? html`<div class="wk-groups" style="margin-top:20px">${sectionGroup({ title: 'Leave and profiles', meta: unset.length ? `${unset.length} without an allowance` : `Leave year starts in ${months[s.settings.leave_month - 1]}`, open: unset.length > 0, body: html`<div class="wk-pad">
          ${unset.length ? html`<div class="banner warn"><p>${new Intl.ListFormat('en-GB').format(unset.map((p) => p.name))} ${unset.length === 1 ? 'has' : 'have'} no leave allowance, so they can't book annual leave. Press Change beside each name in People to set it.</p></div>` : ''}
          <form class="form" id="wk-ls"><div class="fields"><label class="f">Leave year starts in<select name="leave_month">${months.map((m, i) => html`<option value="${i + 1}" ${i + 1 === s.settings.leave_month ? 'selected' : ''}>${m}</option>`)}</select></label><label class="f">Most days that can carry over<input type="number" name="carry_limit" min="0" max="366" step="0.5" required value="${Number(s.settings.carry_limit)}"></label></div>
            <label class="check"><input type="checkbox" name="todo_on" ${s.settings.todo_on ? 'checked' : ''}> Show the work mix from a shared Microsoft To Do list on profiles</label>
            <label class="f">Name of the To Do list<input name="todo_list" maxlength="200" value="${s.settings.todo_list}"></label><p class="small muted">Read only. It needs Microsoft 365 connected, and shows each person only a list their own account can already open.</p><div class="btns"><button class="btn">Save</button></div></form></div>` })}
      ${sectionGroup({ title: 'Teams', meta: `${s.teams.length}`, body: html`${s.teams.length ? html`<ul class="lw-list">${s.teams.map((t) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${t.name}</strong><span class="muted small">${w.people.filter((p) => p.active && s.people[p.id]?.team_id === t.id).map((p) => p.name).join(', ') || 'Nobody yet'}</span></span><span class="lw-row-tags"><button type="button" class="btn secondary small" data-team="${t.id}">Change</button></span></li>`)}</ul>` : html`<p class="empty" style="padding:12px">No teams yet. People in the same team see when each other is off.</p>`}<div class="wk-pad"><button type="button" class="btn secondary small" id="wk-team">Add a team</button></div>` })}
      ${sectionGroup({ title: 'Public holidays', meta: s.countries.map((c) => c.name).join(', '), body: html`<div class="wk-pad">${s.countries.map((c) => html`<details class="p-det"><summary><strong class="pl-main">${c.name} (${c.holidays.length})</strong></summary><ul class="lw-list">${c.holidays.map((h) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${h.name}</strong><span class="muted small">${fmtDate(h.day)}</span></span><span class="lw-row-tags"><button type="button" class="linkbtn small" data-hol="${h.day}" data-in="${c.name}" aria-label="Remove ${h.name}, ${fmtDate(h.day)}">Remove</button></span></li>`)}</ul>
            <form class="form" data-addhol="${c.name}"><div class="fields"><label class="f">Day<input type="date" name="day" required></label><label class="f">Name<input name="name" required maxlength="80"></label></div><div class="btns"><button class="btn secondary small">Add holiday</button>${w.people.some((p) => [s.people[p.id]?.country, s.people[p.id]?.holidays_from].includes(c.name)) ? '' : html`<button type="button" class="linkbtn small" data-nocountry="${c.name}">Remove ${c.name}</button>`}</div></form></details>`)}
          <p class="small muted">In Nigeria, Eid al-Fitr, Eid al-Adha and Maulid are announced nearer the time, so add them here when they are. Adding one gives the day back to anyone who had booked it.</p>
          <form class="form" id="wk-country"><label class="f">Add another country<input name="name" required maxlength="60"></label><div class="btns"><button class="btn secondary small">Add country</button></div></form></div>` })}</div>` : ''}
    <div class="wk-groups" style="margin-top:20px">${sectionGroup({ title: 'Projects', meta: `${live.length}`, open: true, body: live.length ? html`<ul class="lw-list">${live.map(project)}</ul>` : html`<p class="empty" style="padding:12px">No projects yet. A project groups tasks and shares them with the people in it.</p>` })}
      ${old.length ? sectionGroup({ title: 'Archived projects', meta: `${old.length}`, body: html`<ul class="lw-list">${old.map(project)}</ul>` }) : ''}</div>
    ${w.owner ? html`<div class="wk-groups" style="margin-top:20px" id="wk-quotes"></div>` : ''}`);
  lastResult = null;
  if (w.owner) quotesList($('#wk-quotes', el));
  $('#copy', el)?.addEventListener('click', async () => { const i = $('#the-link', el); try { await navigator.clipboard.writeText(i.value); toast('Link copied.'); } catch { i.select(); } });

  // Email the link, or show it to copy if email isn't available.
  const deliver = async (inv, who) => {
    const note = (why) => linkBox(inviteLink(inv.token), who, `${why} Send this yourself. It works once, only for their email address, until ${fmtDate(inv.expires_at)}.`);
    try { const r = await adminCall({ action: 'send_work_invite', invitation_id: inv.id, token: inv.token });
      lastResult = r.sent ? html`<div class="banner ok"><p>Invitation emailed to ${who}. The link works until ${fmtDate(inv.expires_at)}.</p></div>` : note(r.error || 'The portal can\'t send email yet.'); } catch (e) { lastResult = note(`The email couldn't be sent (${e.message}).`); }
    again();
  };
  // An account nobody can open yet, then their details. Accepting the invitation is still how they get in.
  const addPerson = async (invitation, p) => { await adminCall({ action: 'prepare_work_account', invitation_id: invitation }); return must(await db.rpc('work_add_person', { p_invitation: invitation, p })); };
  $('#wk-new-staff', el)?.addEventListener('click', () => {
    const d = openDrawer('Add staff', html`<form class="form" id="wk-ns" autocomplete="off"><p class="muted">They don't need to sign in first. Set everything up now, and it will be there when they join.</p>
      <label class="f">Full name<input name="full_name" required maxlength="120"></label><label class="f">Email<input type="email" name="email" required></label>
      <div class="fields"><label class="f">Position<input name="job_title" maxlength="120" placeholder="Programme coordinator"></label><label class="f">Start date<input type="date" name="start_date"></label></div>
      <div class="fields">${roleSelect('member')}${managerSelect(w.in_work && w.lead ? w.me : '')}</div>
      <div class="fields"><label class="f">Team<select name="team_id"><option value="">None</option>${s.teams.map((t) => html`<option value="${t.id}">${t.name}</option>`)}</select></label><label class="f">Country they are based in<select name="country">${s.countries.map((c) => html`<option ${c.name === 'England' ? 'selected' : ''}>${c.name}</option>`)}</select></label></div>
      <label class="f">Annual leave days in ${year(s.year)}<input type="number" name="days" min="0" max="366" step="0.5"></label>
      <label class="check"><input type="checkbox" name="invite"> Email their invitation now</label>
      <p class="small muted">Leave this unticked to get everything ready first, then press Send invitation when you want them to join. They get a login for Athlete Lab only: no projects, bids or partner information. Their hours start as Monday to Friday, 9 to 5. Press Change to alter them.</p>
      <div class="btns"><button class="btn">Add staff</button></div></form>`);
    $('#wk-ns', d).addEventListener('submit', (e) => { e.preventDefault(); const v = formData(e.target); act(e.submitter, async () => {
      const inv = must(await db.rpc('create_work_invitation', { p_email: v.email, p_full_name: v.full_name, p_role: v.role, p_manager: v.manager_id }));
      await addPerson(inv.id, { job_title: v.job_title, start_date: v.start_date, country: v.country, holidays_from: v.country, team_id: v.team_id, days: v.days });
      d.close();
      if (v.invite) return deliver(inv, v.full_name);
      lastResult = html`<div class="banner ok"><p>${v.full_name} is added, and you can give them tasks now. They haven't been emailed. Press Send invitation when you want them to join.</p></div>`; again(); }); });
  });
  $$('[data-addnow]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => { const i = w.invitations.find((x) => x.id === b.dataset.addnow); await addPerson(i.id, {}); toast(`${i.full_name} is added. Press Change to fill in their details.`); again(); })));
  $$('[data-task-for]', el).forEach((b) => b.addEventListener('click', () => newTask(w, { owner_id: b.dataset.taskFor }, () => {})));
  $('#wk-add', el)?.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { const { user, ...p } = formData(e.target); must(await db.rpc('work_save_person', { p_user: user, p })); toast('Added to Athlete Lab.'); again(); }); });
  $$('[data-resend]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => { const i = w.invitations.find((x) => x.id === b.dataset.resend); await deliver(must(await db.rpc('resend_work_invitation', { p_invitation: i.id })), i.full_name); })));
  $$('[data-cancel]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => { must(await db.rpc('cancel_work_invitation', { p_invitation: b.dataset.cancel })); toast('Invitation cancelled.'); again(); })));

  $$('[data-person]', el).forEach((b) => b.addEventListener('click', () => {
    const p = w.person(b.dataset.person), x = s.people[p.id], has = (y) => x.allowances.find((a) => a.year === y), last = [...x.allowances].filter((a) => a.year < s.year).pop();
    const allowance = (y) => html`<div class="fields"><label class="f">Days in ${year(y)}<input type="number" name="days_${y}" min="0" max="366" step="0.5" value="${has(y) ? Number(has(y).days) : ''}" placeholder="${y > s.year || last ? `Same as ${year(y - 1)}` : 'Not set'}"></label><label class="f">Carried over into it<input type="number" name="carried_${y}" min="0" max="${Number(s.settings.carry_limit)}" step="0.5" value="${has(y)?.carried == null ? '' : Number(has(y).carried)}" placeholder="Worked out"></label></div>`;
    const country = (name, label) => html`<label class="f">${label}<select name="${name}">${s.countries.map((c) => html`<option ${c.name === x[name] ? 'selected' : ''}>${c.name}</option>`)}</select></label>`;
    const d = openDrawer(p.name, html`<form class="form" id="wk-p">${p.waiting && !fixed(p.role) ? html`<label class="f">Email<input type="email" name="email" required value="${p.email}"><span class="hint">You can correct this until they join. An invitation already sent stops working, so send it again.</span></label>` : ''}<label class="f">Position<input name="job_title" maxlength="120" value="${x.job_title || ''}"></label>${roleSelect(p.role)}${managerSelect(p.manager_id, p.id)}
      <div class="fields"><label class="f">Team<select name="team_id"><option value="">None</option>${s.teams.map((t) => html`<option value="${t.id}" ${t.id === x.team_id ? 'selected' : ''}>${t.name}</option>`)}</select></label><label class="f">Start date<input type="date" name="start_date" value="${x.start_date || ''}"></label></div>
      <div class="fields">${country('country', 'Country they are based in')}${country('holidays_from', 'Whose public holidays they take')}</div>
      <fieldset><legend>Working days</legend><div class="checks">${DAYS.map((n, i) => html`<label class="check"><input type="checkbox" name="work_days" data-multi="1" value="${i + 1}" ${p.work_days.includes(i + 1) ? 'checked' : ''}> ${n}</label>`)}</div></fieldset>
      <div class="fields"><label class="f">Starts<input type="time" name="day_start" value="${p.day_start}" required></label><label class="f">Finishes<input type="time" name="day_end" value="${p.day_end}" required></label></div>
      <p class="small muted">These are UK times. Task times count these hours only, and leave out their public holidays. A change also applies to tasks already done, and to leave from today.</p>
      <fieldset><legend>Annual leave allowance</legend>${allowance(s.year)}${allowance(s.year + 1)}<p class="small muted">Leave next year empty to keep the same number. Carried over is worked out from what's left, up to ${Number(s.settings.carry_limit)}, unless you type it in.</p></fieldset>
      <div class="btns"><button class="btn">Save</button>${fixed(p.role) ? '' : p.active ? html`<button type="button" class="btn danger" id="wk-out-of">Take out of Athlete Lab</button>` : html`<button type="button" class="btn secondary" id="wk-back">Put back in Athlete Lab</button>`}</div></form>`);
    const save = (btn, body, said) => act(btn, async () => { must(await db.rpc('work_save_person', { p_user: p.id, p: body })); toast(said); d.close(); again(); });
    $('#wk-p', d).addEventListener('submit', (e) => { e.preventDefault(); const v = formData(e.target); act(e.submitter, async () => {
      for (const y of [s.year, s.year + 1]) if (v[`days_${y}`] == null && v[`carried_${y}`] != null) throw new Error(`Add the number of days in ${year(y)} as well as what was carried over.`);
      if (v.email && v.email.toLowerCase() !== p.email) await adminCall({ action: 'change_work_email', person_id: p.id, email: v.email });
      must(await db.rpc('work_save_person', { p_user: p.id, p: { role: v.role, manager_id: v.manager_id, work_days: v.work_days, day_start: v.day_start, day_end: v.day_end } }));
      must(await db.rpc('work_save_staff', { p_user: p.id, p: { job_title: v.job_title, start_date: v.start_date, country: v.country, holidays_from: v.holidays_from, team_id: v.team_id } }));
      for (const y of [s.year, s.year + 1]) { const days = v[`days_${y}`], carried = v[`carried_${y}`], was = has(y);
        if (days !== (was ? Number(was.days) : null) || carried !== (was?.carried == null ? null : Number(was.carried))) must(await db.rpc('work_save_allowance', { p_person: p.id, p_year: y, p_days: days, p_carried: carried })); }
      toast('Saved.'); d.close(); again(); }); });
    $('#wk-out-of', d)?.addEventListener('click', (e) => { if (confirm(`Take ${p.name} out of Athlete Lab? They can no longer open it. Their tasks and history stay with their manager.`)) save(e.currentTarget, { active: false }, `${p.name} no longer has Athlete Lab.`); });
    $('#wk-back', d)?.addEventListener('click', (e) => save(e.currentTarget, { active: true }, `${p.name} is back in Athlete Lab.`));
  }));

  const call = (btn, name, args, said) => act(btn, async () => { must(await db.rpc(name, args)); toast(said); again(); });
  $('#wk-ls', el)?.addEventListener('submit', (e) => { e.preventDefault(); const v = formData(e.target); call(e.submitter, 'work_save_staff_settings', { p: { ...v, leave_month: Number(v.leave_month) } }, 'Saved.'); });
  $('#wk-country', el)?.addEventListener('submit', (e) => { e.preventDefault(); call(e.submitter, 'work_save_country', { p_name: formData(e.target).name }, 'Country added.'); });
  $$('[data-addhol]', el).forEach((f) => f.addEventListener('submit', (e) => { e.preventDefault(); const v = formData(f); call(e.submitter, 'work_save_holiday', { p_country: f.dataset.addhol, p_day: v.day, p_name: v.name }, 'Holiday added.'); }));
  $$('[data-hol]', el).forEach((b) => b.addEventListener('click', () => { if (confirm('Remove this public holiday? Leave booked across it will use that day.')) call(b, 'work_save_holiday', { p_country: b.dataset.in, p_day: b.dataset.hol, p_name: null }, 'Removed.'); }));
  $$('[data-nocountry]', el).forEach((b) => b.addEventListener('click', () => { if (confirm(`Remove ${b.dataset.nocountry} and its public holidays?`)) call(b, 'work_save_country', { p_name: b.dataset.nocountry, p_remove: true }, 'Removed.'); }));
  const editTeam = (t) => {
    const d = openDrawer(t ? t.name : 'Add a team', html`<form class="form" id="wk-tm"><label class="f">Name<input name="name" required maxlength="80" value="${t?.name || ''}"></label><p class="small muted">Choose who is in it from each person's details.</p><div class="btns"><button class="btn">Save</button>${t ? html`<button type="button" class="btn danger" id="wk-tm-del">Delete</button>` : ''}</div></form>`);
    const save = (btn, name, said) => act(btn, async () => { must(await db.rpc('work_save_team', { p_id: t?.id || null, p_name: name })); toast(said); d.close(); again(); });
    $('#wk-tm', d).addEventListener('submit', (e) => { e.preventDefault(); save(e.submitter, formData(e.target).name, 'Saved.'); });
    $('#wk-tm-del', d)?.addEventListener('click', (e) => { if (confirm(`Delete the team ${t.name}? The people in it stay in Athlete Lab.`)) save(e.currentTarget, null, 'Deleted.'); });
  };
  $('#wk-team', el)?.addEventListener('click', () => editTeam(null));
  $$('[data-team]', el).forEach((b) => b.addEventListener('click', () => editTeam(s.teams.find((t) => t.id === b.dataset.team))));

  const editJob = (j) => {
    const d = openDrawer(j ? j.name : 'Add a job role', html`<form class="form" id="wk-jr"><label class="f">Job role<input name="name" required maxlength="80" value="${j?.name || ''}" placeholder="For example: Finance"></label>
      <fieldset><legend>Who does it</legend><div class="checks">${active.map((x) => html`<label class="check"><input type="checkbox" name="members" data-multi="1" value="${x.id}" ${j?.members.includes(x.id) ? 'checked' : ''}> ${x.name}</label>`)}</div></fieldset>
      <p class="small muted">Routines given to this role go to everyone ticked here. A job role doesn't change what anyone can see.</p>
      <div class="btns"><button class="btn">Save</button>${j ? html`<button type="button" class="btn danger" id="wk-jr-del">Delete</button>` : ''}</div></form>`);
    $('#wk-jr', d).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { must(await db.rpc('work_save_job_role', { p_id: j?.id || null, p: formData(e.target) })); toast('Saved.'); d.close(); again(); }); });
    $('#wk-jr-del', d)?.addEventListener('click', (e) => { if (confirm(`Delete the job role ${j.name}?`)) act(e.currentTarget, async () => { must(await db.rpc('work_delete_job_role', { p_id: j.id })); toast('Deleted.'); d.close(); again(); }); });
  };
  $('#wk-job', el)?.addEventListener('click', () => editJob(null));
  $$('[data-job]', el).forEach((b) => b.addEventListener('click', () => editJob(w.jobs.find((j) => j.id === b.dataset.job))));

  const editProject = (p) => {
    const d = openDrawer(p ? p.name : 'Add a project', html`<form class="form" id="wk-j"><label class="f">Name<input name="name" required maxlength="120" value="${p?.name || ''}"></label>
      <label class="check"><input type="checkbox" name="everyone" ${p?.everyone ? 'checked' : ''}> Share with everyone in Athlete Lab</label>
      <fieldset><legend>Or share with</legend><div class="checks">${active.map((x) => html`<label class="check"><input type="checkbox" name="members" data-multi="1" value="${x.id}" ${p?.members.includes(x.id) || (!p && x.id === w.me) ? 'checked' : ''}> ${x.name}</label>`)}</div></fieldset>
      <p class="small muted">People in a project see all of its tasks and can comment. Only each task's owner, their manager and whoever assigned it can change it or see how long it took.</p>
      ${p ? html`<label class="check"><input type="checkbox" name="archived" ${p.archived ? 'checked' : ''}> Archived</label>` : ''}<div class="btns"><button class="btn">Save</button></div></form>`);
    $('#wk-j', d).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { must(await db.rpc('work_save_project', { p_id: p?.id || null, p: formData(e.target) })); toast('Saved.'); d.close(); again(); }); });
  };
  $('#wk-project', el)?.addEventListener('click', () => editProject(null));
  $$('[data-project]', el).forEach((b) => b.addEventListener('click', () => editProject(w.project(b.dataset.project))));
}
