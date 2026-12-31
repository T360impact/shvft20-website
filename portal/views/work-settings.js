// Work's people and projects. Managers and Work admins set up projects;
// only Work admins (and the platform's owner) add people, choose their role,
// manager and working hours, or take them out. The database checks it all.
import { db, html, render, $, $$, formData, act, must, toast, pill, openDrawer, sectionGroup, fmtDate } from '../lib.js';
import { adminCall, linkBox } from './team.js';

const ROLE = { admin: 'Work admin', manager: 'Manager', member: 'Team member' };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const inviteLink = (token) => `${location.origin}/portal/?work_invite=${encodeURIComponent(token)}`;
const pattern = (p) => `${p.work_days.length === 5 && p.work_days.every((d, i) => d === i + 1) ? 'Monday to Friday' : p.work_days.map((d) => DAYS[d - 1]).join(', ')}, ${p.day_start} to ${p.day_end}`;
let lastResult = null;

/** @param {any} el @param {any} w @param {() => void} again */
export default function settings(el, w, again) {
  const managers = (not) => w.people.filter((p) => p.active && p.role !== 'member' && p.id !== not);
  const roleSelect = (r) => html`<label class="f">Role<select name="role">${Object.entries(ROLE).map(([k, v]) => html`<option value="${k}" ${k === r ? 'selected' : ''}>${v}</option>`)}</select></label>`;
  const managerSelect = (m, not) => html`<label class="f">Their manager<select name="manager_id"><option value="">Nobody</option>${managers(not).map((p) => html`<option value="${p.id}" ${p.id === m ? 'selected' : ''}>${p.name}</option>`)}</select></label>`;
  const person = (p) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${p.name}${p.id === w.me ? ' (you)' : ''}</strong>
      <span class="muted small">${[p.manager_id ? `Managed by ${w.name(p.manager_id)}` : 'No manager', p.work_days && pattern(p)].filter(Boolean).join(' · ')}</span></span>
    <span class="lw-row-tags">${p.active ? pill(p.role === 'member' ? 'grey' : 'blue', ROLE[p.role]) : pill('grey', 'Taken out')}<button type="button" class="btn secondary small" data-person="${p.id}">Change</button></span></li>`;
  const active = w.people.filter((p) => p.active);
  const gone = w.people.filter((p) => !p.active);
  const project = (p) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${p.name}</strong><span class="muted small">${p.everyone ? 'Shared with everyone in Work' : `Shared with ${p.members.map((m) => w.name(m)).join(', ') || 'nobody yet'}`}</span></span>
    <span class="lw-row-tags">${p.archived ? pill('grey', 'Archived') : ''}${w.lead ? html`<button type="button" class="btn secondary small" data-project="${p.id}">Change</button>` : ''}</span></li>`;
  const live = w.projects.filter((p) => !p.archived);
  const old = w.projects.filter((p) => p.archived);

  render(el, html`<div class="page-head"><div><h1>People and projects</h1><p>Managers see the work of the people they manage. Everyone sees the tasks in the projects shared with them.</p></div>
      ${w.lead ? html`<div class="btns"><button type="button" class="btn secondary" id="wk-project">Add a project</button></div>` : ''}</div>
    ${lastResult || ''}
    ${w.admin ? html`<div class="wk-groups">${sectionGroup({ title: 'People', meta: `${active.length}`, open: true, body: active.length ? html`<ul class="lw-list">${active.map(person)}</ul>` : html`<p class="empty">Nobody yet.</p>` })}
      ${w.invitations.length ? sectionGroup({ title: 'Waiting to accept', meta: `${w.invitations.length}`, open: true, body: html`<ul class="lw-list">${w.invitations.map((i) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${i.full_name}</strong><span class="muted small">${i.email} · ${ROLE[i.role]}${i.sent_at ? '' : ' · not emailed'}</span></span>
        <span class="lw-row-tags">${i.expired ? pill('amber', 'Expired') : pill('blue', `Expires ${fmtDate(i.expires_at)}`)}<button type="button" class="btn secondary small" data-resend="${i.id}">Resend</button><button type="button" class="linkbtn small" data-cancel="${i.id}">Cancel</button></span></li>`)}</ul>` }) : ''}
      ${gone.length ? sectionGroup({ title: 'Taken out', meta: `${gone.length}`, body: html`<ul class="lw-list">${gone.map(person)}</ul>` }) : ''}
      ${sectionGroup({ title: 'Add someone', meta: 'By email, or from the staff admins you already have', body: html`<div class="wk-pad">
        <form class="form" id="wk-invite" autocomplete="off"><div class="fields"><label class="f">Full name<input name="full_name" required maxlength="120"></label><label class="f">Email<input type="email" name="email" required></label></div>
          <div class="fields">${roleSelect('member')}${managerSelect(w.in_work && w.lead ? w.me : '')}</div>
          <p class="small muted">They get a login for Work only: no projects, bids or partner information.</p><div class="btns"><button class="btn">Send invitation</button></div></form>
        ${w.addable.length ? html`<form class="form" id="wk-add" style="margin-top:24px"><div class="fields"><label class="f">Or add a staff admin<select name="user">${w.addable.map((p) => html`<option value="${p.id}">${p.name}</option>`)}</select></label>${roleSelect('member')}${managerSelect('')}</div><div class="btns"><button class="btn secondary">Add to Work</button></div></form>` : ''}</div>` })}</div>` : ''}
    ${w.admin ? html`<div class="wk-groups" style="margin-top:20px">${sectionGroup({ title: 'Job roles', meta: `${w.jobs.length}`, body: html`${w.jobs.length ? html`<ul class="lw-list">${w.jobs.map((j) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${j.name}</strong><span class="muted small">${j.members.map((m) => w.name(m)).join(', ') || 'Nobody yet'}</span></span><span class="lw-row-tags"><button type="button" class="btn secondary small" data-job="${j.id}">Change</button></span></li>`)}</ul>` : html`<p class="empty" style="padding:12px">No job roles yet. Give a routine to a job role and whoever holds it gets it.</p>`}<div class="wk-pad"><button type="button" class="btn secondary small" id="wk-job">Add a job role</button></div>` })}</div>` : ''}
    <div class="wk-groups" style="margin-top:20px">${sectionGroup({ title: 'Projects', meta: `${live.length}`, open: true, body: live.length ? html`<ul class="lw-list">${live.map(project)}</ul>` : html`<p class="empty" style="padding:12px">No projects yet. A project groups tasks and shares them with the people in it.</p>` })}
      ${old.length ? sectionGroup({ title: 'Archived projects', meta: `${old.length}`, body: html`<ul class="lw-list">${old.map(project)}</ul>` }) : ''}</div>`);
  lastResult = null;
  $('#copy', el)?.addEventListener('click', async () => { const i = $('#the-link', el); try { await navigator.clipboard.writeText(i.value); toast('Link copied.'); } catch { i.select(); } });

  // Email the link, or show it to copy if email isn't available.
  const deliver = async (inv, who) => {
    const note = (why) => linkBox(inviteLink(inv.token), who, `${why} Send this yourself. It works once, only for their email address, until ${fmtDate(inv.expires_at)}.`);
    try { const r = await adminCall({ action: 'send_work_invite', invitation_id: inv.id, token: inv.token });
      lastResult = r.sent ? html`<div class="banner ok"><p>Invitation emailed to ${who}. The link works until ${fmtDate(inv.expires_at)}.</p></div>` : note(r.error || 'The portal can\'t send email yet.'); } catch (e) { lastResult = note(`The email couldn't be sent (${e.message}).`); }
    again();
  };
  $('#wk-invite', el)?.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { const f = formData(e.target); await deliver(must(await db.rpc('create_work_invitation', { p_email: f.email, p_full_name: f.full_name, p_role: f.role, p_manager: f.manager_id })), f.full_name); }); });
  $('#wk-add', el)?.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { const { user, ...p } = formData(e.target); must(await db.rpc('work_save_person', { p_user: user, p })); toast('Added to Work.'); again(); }); });
  $$('[data-resend]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => { const i = w.invitations.find((x) => x.id === b.dataset.resend); await deliver(must(await db.rpc('resend_work_invitation', { p_invitation: i.id })), i.full_name); })));
  $$('[data-cancel]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => { must(await db.rpc('cancel_work_invitation', { p_invitation: b.dataset.cancel })); toast('Invitation cancelled.'); again(); })));

  $$('[data-person]', el).forEach((b) => b.addEventListener('click', () => {
    const p = w.person(b.dataset.person);
    const d = openDrawer(p.name, html`<form class="form" id="wk-p">${roleSelect(p.role)}${managerSelect(p.manager_id, p.id)}
      <fieldset><legend>Working days</legend><div class="checks">${DAYS.map((n, i) => html`<label class="check"><input type="checkbox" name="work_days" data-multi="1" value="${i + 1}" ${p.work_days.includes(i + 1) ? 'checked' : ''}> ${n}</label>`)}</div></fieldset>
      <div class="fields"><label class="f">Starts<input type="time" name="day_start" value="${p.day_start}" required></label><label class="f">Finishes<input type="time" name="day_end" value="${p.day_end}" required></label></div>
      <p class="small muted">Task times count these hours only, and leave out bank holidays in England. A change also applies to tasks already done.</p>
      <div class="btns"><button class="btn">Save</button>${p.active ? html`<button type="button" class="btn danger" id="wk-out-of">Take out of Work</button>` : html`<button type="button" class="btn secondary" id="wk-back">Put back in Work</button>`}</div></form>`);
    const save = (btn, body, said) => act(btn, async () => { must(await db.rpc('work_save_person', { p_user: p.id, p: body })); toast(said); d.close(); again(); });
    $('#wk-p', d).addEventListener('submit', (e) => { e.preventDefault(); save(e.submitter, formData(e.target), 'Saved.'); });
    $('#wk-out-of', d)?.addEventListener('click', (e) => { if (confirm(`Take ${p.name} out of Work? They can no longer open it. Their tasks and history stay with their manager.`)) save(e.currentTarget, { active: false }, `${p.name} no longer has Work.`); });
    $('#wk-back', d)?.addEventListener('click', (e) => save(e.currentTarget, { active: true }, `${p.name} is back in Work.`));
  }));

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
      <label class="check"><input type="checkbox" name="everyone" ${p?.everyone ? 'checked' : ''}> Share with everyone in Work</label>
      <fieldset><legend>Or share with</legend><div class="checks">${active.map((x) => html`<label class="check"><input type="checkbox" name="members" data-multi="1" value="${x.id}" ${p?.members.includes(x.id) || (!p && x.id === w.me) ? 'checked' : ''}> ${x.name}</label>`)}</div></fieldset>
      <p class="small muted">People in a project see all of its tasks and can comment. Only each task's owner, their manager and whoever assigned it can change it or see how long it took.</p>
      ${p ? html`<label class="check"><input type="checkbox" name="archived" ${p.archived ? 'checked' : ''}> Archived</label>` : ''}<div class="btns"><button class="btn">Save</button></div></form>`);
    $('#wk-j', d).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { must(await db.rpc('work_save_project', { p_id: p?.id || null, p: formData(e.target) })); toast('Saved.'); d.close(); again(); }); });
  };
  $('#wk-project', el)?.addEventListener('click', () => editProject(null));
  $$('[data-project]', el).forEach((b) => b.addEventListener('click', () => editProject(w.project(b.dataset.project))));
}
