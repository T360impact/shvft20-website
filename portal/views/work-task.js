// One task in Athlete Lab, in a side drawer: its details, checklist, comments,
// files, history and (for its owner, whoever assigned it and their
// managers) how long it took. The database decides who may do what; this
// only hides buttons that wouldn't work.
import { db, html, raw, render, $, $$, formData, act, must, toast, icon, pill, openDrawer, uploadFile, openFile, fmtDate, fmtDateTime } from '../lib.js';
import { STATUS, PRIORITY, SOURCE, SAY_WHAT, titleClear, dueText, isOpen, ukToday, workingTime } from '../work.js';

export const STATUS_TONE = { todo: ['grey', 'waiting'], in_progress: ['blue', 'due'], blocked: ['red', 'overdue'], done: ['green', 'approved'], cancelled: ['grey', 'rejected'] };
export const statusOf = (t) => pill(STATUS_TONE[t.status][0], STATUS[t.status], STATUS_TONE[t.status][1]);
export const priorityOf = (t) => (t.priority === 'urgent' ? pill('red', 'Urgent') : t.priority === 'high' ? pill('amber', 'High') : '');
export const dueOf = (t) => { const d = dueText(t.due_date, ukToday()); return d.text && !t.completed_at && !['done', 'cancelled'].includes(t.status) ? pill(d.tone, d.text, d.tone === 'red' ? 'overdue' : 'due') : ''; };

/** May this person change the task? The same rule as private.work_can_edit. */
export const canEdit = (w, t) => t.owner_id === w.me || (!t.private && (t.assigned_by === w.me || !!w.person(t.owner_id)?.mine));

/** Change a task's status; asks why if it's blocked. Returns false if they thought better of it. */
export async function setStatus(t, status) {
  let reason = null;
  if (status === 'blocked') {
    reason = await askReason(t);
    if (!reason) return false;
  }
  must(await db.rpc('work_set_status', { p_task: t.id, p_status: status, p_reason: reason }));
  toast(status === 'done' ? 'Done. Nice work.' : `Moved to ${STATUS[status]}.`);
  return true;
}
const askReason = (t) => new Promise((ok) => {
  let answer = null;
  const d = openDrawer('What\'s blocking it?', html`<p class="muted">${t.title}</p><form class="form" id="wk-why"><label class="f">Reason<textarea name="reason" rows="3" maxlength="1000" required placeholder="For example: waiting for the venue to confirm"></textarea></label>
    <div class="btns"><button class="btn">Mark as blocked</button><button type="button" class="btn secondary" data-close>Not now</button></div></form>`);
  $('textarea', d).focus();
  $('#wk-why', d).addEventListener('submit', (e) => { e.preventDefault(); answer = formData(e.target).reason; if (answer) d.close(); });
  d.addEventListener('close', () => ok(answer));
});

/** Ask for a clear title as they type. Private tasks, and a title that was already there, are left alone. @param {any} f the form @param {string} [was] */
export function needsTitle(f, was) {
  const check = () => f.title.setCustomValidity(!f.title.value.trim() || f.title.value === was || f.private?.checked || titleClear(f.title.value) ? '' : SAY_WHAT);
  // By name: a form has a title of its own.
  f.title.addEventListener('input', check); f.private?.addEventListener('change', check); check();
}

/** The fields shared by adding and editing. */
export const taskFields = (w, t = {}) => html`
  <label class="f">Task<span class="hint">Start with what needs doing, for example: Book the hall for Friday</span><input name="title" required maxlength="200" value="${t.title || ''}"></label>
  <label class="f">Who's responsible<select name="owner_id">${w.people.filter((p) => p.active || p.id === t.owner_id).map((p) => html`<option value="${p.id}" ${p.id === (t.owner_id || w.me) ? 'selected' : ''}>${p.id === w.me ? `Me (${w.titled(p.id)})` : w.titled(p.id)}</option>`)}</select></label>
  <div class="fields"><label class="f"><span data-due>${t.private ? 'Due (optional)' : 'Due'}</span><input type="date" name="due_date" value="${t.due_date || ''}" ${!t.private && (t.due_date || isOpen({ status: 'todo', ...t })) ? 'required' : ''}></label>
    <label class="f">Priority<select name="priority">${Object.entries(PRIORITY).map(([k, v]) => html`<option value="${k}" ${k === (t.priority || 'normal') ? 'selected' : ''}>${v}</option>`)}</select></label></div>
  <label class="f">Project<select name="project_id"><option value="">None</option>${w.projects.filter((p) => !p.archived || p.id === t.project_id).map((p) => html`<option value="${p.id}" ${p.id === t.project_id ? 'selected' : ''}>${p.name}</option>`)}</select></label>
  <label class="f">Details<textarea name="description" rows="4" maxlength="8000">${t.description || ''}</textarea></label>`;

/** Only a private task can go without a due date. */
const dueFor = (f, isPrivate) => { f.due_date.required = !isPrivate; $('[data-due]', f).textContent = isPrivate ? 'Due (optional)' : 'Due'; };

/** The full form for a new task. @param {any} w @param {Record<string, any>} start @param {() => void} done */
export function newTask(w, start, done) {
  const d = openDrawer('Add a task', html`<form class="form" id="wk-new">${taskFields(w, start)}
    <label class="check"><input type="checkbox" name="private"> Private: only I can see it</label>
    <p class="small muted" id="wk-private-note" hidden>A private task is just for you. It isn't shown to your manager or counted in any figures, it can't be in a project, and it doesn't need a due date.</p>
    <div class="btns"><button class="btn">Add task</button></div></form>`);
  const f = $('#wk-new', d);
  const sync = () => { const on = f.private.checked; $('#wk-private-note', d).hidden = !on; f.owner_id.disabled = on; f.project_id.disabled = on; dueFor(f, on); if (on) { f.owner_id.value = w.me; f.project_id.value = ''; } };
  f.private.addEventListener('change', sync); needsTitle(f);
  $('[name=title]', d).focus();
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    act(e.submitter, async () => { must(await db.rpc('work_save_task', { p_id: null, p: formData(f) })); toast('Task added.'); d.close(); done(); });
  });
}

const FIELD = { title: 'title', description: 'details', blocked_reason: 'reason it\'s blocked' };
/** One line of history in words. */
export function eventText(e, w) {
  const who = (id) => w.name(id);
  const day = (v) => (v ? fmtDate(v) : 'no date');
  return { created: () => `added this for ${who(e.owner_id)}${e.to_value ? `, due ${day(e.to_value)}` : ''}${e.to_status && e.to_status !== 'todo' ? ` (${STATUS[e.to_status]})` : ''}`,
    started: () => 'started it', blocked: () => `marked it blocked: ${e.note}`, unblocked: () => `unblocked it (${STATUS[e.to_status]})`, completed: () => 'finished it', cancelled: () => 'cancelled it',
    reopened: () => `reopened it (${STATUS[e.to_status]})`, paused: () => 'moved it back to To do', reassigned: () => `passed it from ${who(e.from_value)} to ${who(e.to_value)}`,
    due_moved: () => `moved the due date from ${day(e.from_value)} to ${day(e.to_value)}`, priority: () => `changed the priority from ${PRIORITY[e.from_value]} to ${PRIORITY[e.to_value]}`,
    due_agreed: () => (e.to_value ? `agreed the new due date, ${day(e.to_value)}` : 'agreed that it has no due date'),
    project: () => (e.to_value ? `put it in ${e.to_value}` : `took it out of ${e.from_value}`), edited: () => (e.from_value === 'title' ? `changed the title from "${e.note}"` : `changed the ${FIELD[e.from_value] || 'task'}`),
    shared: () => 'made it visible to others', checklist: () => `${{ added: 'added the step', ticked: 'ticked', unticked: 'unticked', removed: 'removed the step' }[e.to_value]} "${e.note}"`,
    commented: () => 'commented', file_added: () => `added the file ${e.note}`, file_removed: () => `removed the file ${e.note}` }[e.kind]?.() || e.kind;
}

/** @param {any} w @param {string} id @param {() => void} [changed] called on closing, if anything changed */
export async function openTask(w, id, changed) {
  const d = openDrawer('Task', html`<div id="wk-task"><p class="loading">Loading…</p></div>`);
  d.classList.add('wk-drawer');
  let dirty = false;
  d.addEventListener('close', () => { if (dirty) changed?.(); });
  const load = async () => {
    const [t, steps, comments, files, events] = await Promise.all([
      db.from('work_tasks').select('*').eq('id', id).maybeSingle().then(must), db.from('work_checklist_items').select('*').eq('task_id', id).order('position').then(must),
      db.from('work_comments').select('*').eq('task_id', id).order('created_at').then(must), db.from('work_files').select('*').eq('task_id', id).order('created_at').then(must),
      db.from('work_events').select('*').eq('task_id', id).order('id', { ascending: false }).limit(200).then(must)]);
    const box = $('#wk-task', d);
    if (!t) { render(box, html`<p class="muted">This task isn't available to you. It may be private, or have been passed to someone else.</p>`); return; }
    const edit = canEdit(w, t);
    const times = edit ? must(await db.rpc('work_task_times', { p_task: id })) : null;
    paint(box, t, steps, comments, files, events, times, edit);
  };
  const again = async () => { dirty = true; await load(); };

  const paint = (box, t, steps, comments, files, events, times, edit) => {
    const owner = w.person(t.owner_id);
    const dayLen = owner?.day_start ? mins(owner.day_end) - mins(owner.day_start) : 480;
    const ticked = steps.filter((s) => s.done).length;
    render(box, html`
      <div class="wk-t-head"><p class="small muted">#${t.ref}${t.private ? ' · Private to you' : ''}${w.project(t.project_id) ? ` · ${w.project(t.project_id).name}` : ''}</p>
        <h3 class="wk-t-title">${t.title}</h3><p class="wk-tags">${statusOf(t)}${dueOf(t)}${priorityOf(t)}</p></div>
      ${t.status === 'blocked' ? html`<div class="banner bad"><p><strong>Blocked.</strong> ${t.blocked_reason}</p></div>` : ''}
      ${times?.to_agree && !t.private ? html`<div class="banner warn"><p><strong>${!t.due_date ? 'Due date taken off, not agreed yet.' : times.agreed_date ? 'New due date, not agreed yet.' : 'First due date, not agreed yet.'}</strong> ${!times.agreed_date ? `It doesn't count in ${times.can_agree ? `${w.name(t.owner_id).split(' ')[0]}'s monthly rating until you agree it.` : 'monthly ratings until a manager agrees it.'}` : times.can_agree ? `Until you agree, ${w.name(t.owner_id).split(' ')[0]}'s monthly rating goes by ${fmtDate(times.fair_date)}.` : `Monthly ratings go by ${fmtDate(times.fair_date)} until a manager agrees.`}</p>${times.can_agree && t.due_date ? html`<button type="button" class="btn small" id="wk-agree">${t.due_date ? `Agree ${fmtDate(t.due_date)}` : 'Agree no date'}</button>` : ''}</div>` : ''}
      ${edit ? html`<div class="seg wk-status" role="group" aria-label="Status">${Object.entries(STATUS).map(([k, v]) => html`<button type="button" class="seg-btn" data-status="${k}" aria-pressed="${String(k === t.status)}">${v}</button>`)}</div>` : ''}
      ${t.description ? html`<p class="prose">${t.description}</p>` : ''}
      <dl class="facts"><dt>Responsible</dt><dd>${t.owner_id === w.me ? 'You' : w.titled(t.owner_id)}</dd><dt>Assigned by</dt><dd>${t.assigned_by === w.me ? 'You' : w.name(t.assigned_by)}</dd>
        <dt>Due</dt><dd>${t.due_date ? fmtDate(t.due_date) : t.private || !isOpen(t) ? 'No date' : 'Needs a date'}</dd><dt>Came from</dt><dd>${SOURCE[t.source]}${t.source_note ? ` (${t.source_note})` : ''}${t.source_link ? html` <a href="${t.source_link}" target="_blank" rel="noopener noreferrer">Open the original</a>` : ''}</dd></dl>
      ${edit ? html`<details class="p-det"><summary><strong class="pl-main">Edit</strong></summary><form class="form" id="wk-edit">${taskFields(w, t)}
        ${t.private ? html`<label class="check"><input type="checkbox" name="private" checked> Private: only I can see it</label>` : ''}
        <div class="btns"><button class="btn">Save</button>${t.private ? html`<button type="button" class="btn danger" id="wk-del">Delete</button>` : ''}</div></form></details>` : ''}
      <section><h3>Checklist ${steps.length ? html`<span class="muted small">${ticked} of ${steps.length}</span>` : ''}</h3>
        <ul class="wk-steps">${steps.map((s) => html`<li><label class="check"><input type="checkbox" data-step="${s.id}" ${s.done ? 'checked' : ''} ${edit ? '' : 'disabled'}> <span>${s.text}</span></label>
          ${edit ? html`<button type="button" class="linkbtn small" data-step-del="${s.id}" aria-label="Remove ${s.text}">Remove</button>` : ''}</li>`)}</ul>
        ${edit ? html`<form class="wk-inline" id="wk-step"><input name="text" maxlength="300" placeholder="Add a step" aria-label="Add a step" required><button class="btn secondary small">Add</button></form>` : steps.length ? '' : html`<p class="muted small">None.</p>`}</section>
      <section><h3>Files</h3>${files.length ? html`<ul class="wk-steps">${files.map((f) => html`<li><button type="button" class="linkbtn" data-file="${f.storage_path}">${f.name}</button>
          ${edit ? html`<button type="button" class="linkbtn small" data-file-del="${f.id}" data-name="${f.name}">Remove</button>` : ''}</li>`)}</ul>` : html`<p class="muted small">None yet.</p>`}
        ${edit ? html`<label class="btn secondary small wk-file">${raw(icon('upload', 16))}Add a file<input type="file" id="wk-file" class="sr-only"></label>` : ''}</section>
      <section><h3>Comments</h3>${comments.length ? html`<ul class="wk-comments">${comments.map((c) => html`<li><p class="small"><strong>${w.name(c.author_id)}</strong> <span class="muted">${fmtDateTime(c.created_at)}</span></p><p class="prose">${c.body}</p></li>`)}</ul>` : ''}
        <form class="form" id="wk-comment"><textarea name="body" rows="2" maxlength="4000" placeholder="Write a comment" aria-label="Write a comment" required></textarea><div class="btns"><button class="btn secondary small">Comment</button></div></form></section>
      ${times ? html`<details class="p-det"><summary><strong class="pl-main">Time taken</strong></summary><dl class="facts">
          <dt>Assigned to done</dt><dd>${t.source === 'import' && t.status === 'done' && times.assigned_to_done == null ? 'Not timed: it was finished before it was imported' : workingTime(times.assigned_to_done, dayLen) || 'Not finished yet'}</dd>
          <dt>Started to done</dt><dd>${workingTime(times.started_to_done, dayLen) || (t.status === 'done' ? 'Never marked In progress' : 'Not finished yet')}</dd>
          <dt>Time blocked</dt><dd>${workingTime(times.blocked, dayLen)}</dd><dt>Reopened</dt><dd>${times.reopened === 1 ? 'Once' : times.reopened ? `${times.reopened} times` : 'Never'}</dd>
          <dt>Due date moved</dt><dd>${times.due_moves === 1 ? 'Once' : times.due_moves ? `${times.due_moves} times` : 'Never'}</dd></dl>
          <p class="small muted" style="margin:8px 0 12px">Counted from the history below, in ${w.name(t.owner_id)}'s working hours only. Evenings, days off and bank holidays don't count.</p></details>` : ''}
      ${edit ? html`<details class="p-det"><summary><strong class="pl-main">History</strong></summary><ul class="wk-history">${events.map((e) => html`<li><span class="small muted">${fmtDateTime(e.at)}</span><span>${e.actor ? w.name(e.actor) : 'The system'} ${eventText(e, w)}.</span></li>`)}</ul></details>` : ''}`);

    $$('[data-status]', box).forEach((b) => b.addEventListener('click', () => { if (b.dataset.status !== t.status) act(b, async () => { if (await setStatus(t, b.dataset.status)) await again(); }); }));
    $('#wk-agree', box)?.addEventListener('click', (e) => act(e.currentTarget, async () => { must(await db.rpc('work_agree_due', { p_task: t.id })); toast('New date agreed.'); await again(); }));
    $('#wk-edit [name=private]', box)?.addEventListener('change', (e) => dueFor(e.target.form, e.target.checked));
    if ($('#wk-edit', box)) needsTitle($('#wk-edit', box), t.title);
    $('#wk-edit', box)?.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { must(await db.rpc('work_save_task', { p_id: t.id, p: formData(e.target) })); toast('Saved.'); await again(); }); });
    $('#wk-del', box)?.addEventListener('click', (e) => { if (!confirm('Delete this private task for good?')) return; act(e.currentTarget, async () => {
      if (files.length) must(await db.storage.from('work').remove(files.map((f) => f.storage_path)));
      must(await db.rpc('work_delete_private', { p_task: t.id })); dirty = true; toast('Deleted.'); d.close(); }); });
    $$('[data-step]', box).forEach((i) => i.addEventListener('change', () => act(null, async () => { const { error } = await db.rpc('work_checklist_set', { p_item: i.dataset.step, p_done: i.checked }); if (error) { i.checked = !i.checked; throw error; } await again(); })));
    $$('[data-step-del]', box).forEach((b) => b.addEventListener('click', () => act(b, async () => { must(await db.rpc('work_checklist_remove', { p_item: b.dataset.stepDel })); await again(); })));
    $('#wk-step', box)?.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { must(await db.rpc('work_checklist_add', { p_task: t.id, p_text: formData(e.target).text })); await again(); $('#wk-step [name=text]', d)?.focus(); }); });
    $$('[data-file]', box).forEach((b) => b.addEventListener('click', () => openFile(b, 'work', b.dataset.file)));
    $$('[data-file-del]', box).forEach((b) => b.addEventListener('click', () => { if (!confirm(`Remove ${b.dataset.name}?`)) return; act(b, async () => {
      const f = files.find((x) => x.id === b.dataset.fileDel);
      must(await db.storage.from('work').remove([f.storage_path])); must(await db.rpc('work_file_remove', { p_file: f.id })); await again(); }); }));
    $('#wk-file', box)?.addEventListener('change', (e) => { const file = e.target.files[0]; if (!file) return; act(null, async () => {
      toast('Uploading…'); const path = await uploadFile('work', t.id, file); must(await db.rpc('work_file_add', { p_task: t.id, p_path: path, p_name: file.name })); toast('File added.'); await again(); }); });
    $('#wk-comment', box).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { must(await db.rpc('work_comment', { p_task: t.id, p_body: formData(e.target).body })); await again(); }); });
  };
  try { await load(); } catch (e) { render($('#wk-task', d), html`<p class="muted">That didn't load: ${e.message}</p>`); }
}
const mins = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
