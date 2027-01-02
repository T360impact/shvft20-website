// Bring tasks into Athlete Lab from Excel, CSV or Microsoft To Do: choose the file, check which
// column is which and who each name is, look at every task, then import.
// The file is read in the browser and never uploaded; nothing is saved
// until the last button.
import { db, html, render, $, $$, act, must, pill, sectionGroup, fmtDate, toast } from '../lib.js';
import { ms, chooseLists } from './work-microsoft.js';
import { COLUMNS, STATUS, PRIORITY, readSheets, guessColumns, matchPerson, toTasks, ukToday } from '../work.js';

const XLSX_URL = '/portal/vendor/xlsx-0.20.3.mjs';
const LIMIT = 1000;

/** @param {any} el @param {any} w @param {any[]} tasks */
export default function importPage(el, w, tasks) {
  render(el, html`<div class="page-head"><div><h1>Import tasks</h1><p>From Excel, a CSV file or Microsoft To Do. You check everything before it's saved. Dates are read day first, as in the UK.</p></div></div>
    <section class="panel"><label class="f">Excel or CSV file<span class="hint">One task per row, with headings. The file is read on this device and isn't kept.</span><input type="file" id="wk-up" accept=".xlsx,.xls,.csv"></label></section>
    <section class="panel wk-todo"><div><h2>Microsoft To Do</h2><p class="muted">Bring your open tasks across once. Connect To Do in <a href="#/work/review">Suggested</a> first.</p></div><button type="button" class="btn secondary" id="wk-todo">Choose lists</button></section>
    <div id="wk-steps"></div>`);
  $('#wk-todo', el).addEventListener('click', (e) => act(e.currentTarget, async () => { const { lists } = await ms('todo');
    chooseLists(lists, (sheet) => { check($('#wk-steps', el), w, tasks, sheet.name, [sheet], 0, w.me); $('#wk-steps', el).scrollIntoView({ block: 'start' }); }); }));
  $('#wk-up', el).addEventListener('change', (e) => { const file = e.target.files[0]; if (file) act(null, async () => {
    render($('#wk-steps', el), html`<p class="loading">Reading ${file.name}…</p>`);
    try {
      if (!/\.(xlsx|xls|csv)$/i.test(file.name)) throw new Error('Choose an Excel (.xlsx, .xls) or CSV file.');
      if (file.size > 10 * 1024 * 1024) throw new Error('That file is over 10MB. Save a smaller copy with just the tasks.');
      const sheets = readSheets(await import(XLSX_URL), await file.arrayBuffer(), /\.csv$/i.test(file.name));
      if (!sheets.length) throw new Error('There is nothing in that file.');
      check($('#wk-steps', el), w, tasks, file.name, sheets, 0);
    } catch (err) { render($('#wk-steps', el), ''); e.target.value = ''; throw err; }
  }); });
}

/** @param {any} el @param {any} w @param {any[]} tasks @param {string} fileName @param {any[]} sheets @param {number} at @param {string} [forWho] who rows with no name are for, if known */
function check(el, w, tasks, fileName, sheets, at, forWho = '') {
  const rows = sheets[at].rows;
  const { header, map } = guessColumns(rows);
  const heads = rows[header] || [];
  // People you can bring tasks in for: you, your team, and everyone if you're an Athlete Lab admin.
  const people = w.people.filter((p) => p.active && (p.id === w.me || p.mine || w.role === 'admin'));
  const projects = w.projects.filter((p) => !p.archived);
  /** @type {Record<string, string>} */
  const who = {};
  const skip = new Set();
  /** @type {Record<number, string>} clearer titles typed in here, by row */
  const titles = {};
  let due = '';
  const names = () => [...new Set(rows.slice(header + 1).filter((r) => r.some(Boolean)).map((r) => (map.owner == null ? '' : r[map.owner] || '')))];
  const options = (sel, blank) => html`<option value="">${blank}</option>${people.map((p) => html`<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${p.id === w.me ? `Me (${w.titled(p.id)})` : w.titled(p.id)}</option>`)}`;

  render(el, html`<section class="panel"><h2>1. Which column is which?</h2>
      ${sheets.length > 1 ? html`<label class="f">Sheet<select id="wk-sheet">${sheets.map((s, i) => html`<option value="${i}" ${i === at ? 'selected' : ''}>${s.name}</option>`)}</select></label>` : ''}
      <div class="fields">${Object.entries(COLUMNS).map(([k, [label]]) => html`<label class="f">${label}<select data-col="${k}"><option value="">${k === 'title' ? 'Choose…' : 'Not in this sheet'}</option>${heads.map((h, i) => html`<option value="${i}" ${map[k] === i ? 'selected' : ''}>${h || `Column ${i + 1}`}</option>`)}</select></label>`)}</div></section>
    <section class="panel"><h2>2. Who is who?</h2><div id="wk-who"></div></section>
    <section class="panel"><h2>3. Check the tasks</h2><div id="wk-when" style="margin-bottom:16px" hidden><label class="f"><span></span><input type="date"></label></div><div id="wk-check"></div></section>`);
  $('#wk-sheet', el)?.addEventListener('change', (e) => check(el, w, tasks, fileName, sheets, Number(e.target.value)));
  $$('[data-col]', el).forEach((s) => s.addEventListener('change', () => { if (s.value === '') delete map[s.dataset.col]; else map[s.dataset.col] = Number(s.value); if (s.dataset.col === 'title') for (const k of Object.keys(titles)) delete titles[k]; if (s.dataset.col === 'owner') paintWho(); paint(); }));

  const paintWho = () => {
    const list = names();
    for (const n of list) if (!(n.toLowerCase() in who)) who[n.toLowerCase()] = (n ? matchPerson(n, people) : forWho) || '';
    render($('#wk-who', el), html`<div class="fields">${list.map((n) => html`<label class="f">${n || (map.owner == null ? 'Every task is for' : 'Rows with no name are for')}<select data-who="${n.toLowerCase()}">${options(who[n.toLowerCase()], n ? 'Leave these out' : 'Choose…')}</select></label>`)}</div>
      ${w.role === 'member' ? html`<p class="small muted" style="margin-top:8px">You can import your own tasks. Your manager can import for the team.</p>` : ''}`);
    $$('[data-who]', el).forEach((s) => s.addEventListener('change', () => { who[s.dataset.who] = s.value; paint(); }));
  };

  const line = (t) => html`<li class="wk-row"><label class="wk-pick">${t.problems.length || t.repeat ? '' : html`<input type="checkbox" data-row="${t.line}" ${skip.has(t.line) ? '' : 'checked'} aria-label="Import ${t.title}">`}</label>
    <span class="wk-open is-static"><span class="wk-title">${t.title || 'No title'}</span><span class="small muted">${[`Row ${t.line}`, t.owner_id && w.name(t.owner_id), w.project(t.project_id)?.name].filter(Boolean).join(' · ')}</span>
      ${[...t.problems, ...t.notes].map((n) => html`<span class="small warn-text">${n}</span>`)}</span>
    <span class="wk-tags">${t.status !== 'todo' ? pill('grey', STATUS[t.status]) : ''}${t.priority !== 'normal' ? pill('grey', PRIORITY[t.priority]) : ''}${t.due_date ? pill('blue', fmtDate(t.due_date)) : ''}</span></li>`;
  const retitle = (t) => html`<li class="wk-row"><label class="f" style="flex:1">${[`Row ${t.line}`, w.name(t.owner_id), fmtDate(t.due_date)].join(' · ')}<input data-title="${t.line}" maxlength="200" value="${t.title}" placeholder="What needs doing?"></label></li>`;
  const pages = (list, row = line) => html`<ul class="wk-list">${list.slice(0, 20).map(row)}</ul>${list.length > 20 ? html`<ul class="wk-list" hidden>${list.slice(20).map(row)}</ul><button type="button" class="linkbtn small wk-more" data-rest>Show ${list.length - 20} more</button>` : ''}`;

  const when = $('#wk-when', el);
  $('input', when).addEventListener('change', (e) => { due = e.target.value; paint(); });
  const paint = () => {
    const box = $('#wk-check', el);
    if (map.title == null) { render(box, html`<p class="muted">Choose the column that holds the task first.</p>`); return; }
    const out = toTasks(rows, header, map, { who, projects, tasks, today: ukToday(), due, titles });
    // Only the title is wrong: it can be put right here.
    const vague = out.filter((t) => t.unclear && t.problems.length === 1);
    // Every open task needs a due date: one date fills in for the rows with none.
    const undated = out.filter((t) => t.undated && t.title && t.owner_id && !t.repeat).length;
    when.hidden = !undated;
    $('span', when).textContent = `${undated} task${undated === 1 ? ' has' : 's have'} no due date. When should ${undated === 1 ? 'it' : 'they'} be done by?`;
    const bad = out.filter((t) => t.problems.length && !vague.includes(t));
    const again = out.filter((t) => !t.problems.length && t.repeat);
    const ok = out.filter((t) => !t.problems.length && !t.repeat);
    const noted = ok.filter((t) => t.notes.length);
    const clean = ok.filter((t) => !t.notes.length);
    const chosen = () => ok.filter((t) => !skip.has(t.line));
    render(box, html`<div class="wk-groups">
        ${vague.length ? sectionGroup({ title: 'Say what needs doing', meta: `${vague.length} with a title that isn't clear`, aside: pill('amber', 'Needs a title'), open: true, body: pages(vague, retitle) }) : ''}
        ${noted.length ? sectionGroup({ title: 'Please check', meta: `${noted.length} with something we couldn't read`, aside: pill('amber', 'Check'), open: true, body: pages(noted) }) : ''}
        ${clean.length ? sectionGroup({ title: 'Ready', meta: `${clean.length}`, aside: pill('green', 'Ready', 'approved'), open: true, body: pages(clean) }) : ''}
        ${bad.length ? sectionGroup({ title: 'Left out', meta: `${bad.length} with no clear title, person or date`, aside: pill('red', 'Not imported'), body: pages(bad) }) : ''}
        ${again.length ? sectionGroup({ title: 'Already here', meta: `${again.length} with the same title, person and date`, aside: pill('grey', 'Skipped'), body: pages(again) }) : ''}</div>
      <p class="small muted" style="margin-top:12px">Tasks already done are kept as a record, but not timed. Nobody is sent a notice about imported tasks.</p>
      <div class="btns" style="margin-top:16px"><button type="button" class="btn" id="wk-go"></button></div>`);
    const go = $('#wk-go', box);
    const label = () => { const n = chosen().length; go.textContent = n > LIMIT ? `Choose ${LIMIT} or fewer` : `Import ${n} task${n === 1 ? '' : 's'}`; go.disabled = !n || n > LIMIT; };
    label();
    $$('[data-row]', box).forEach((c) => c.addEventListener('change', () => { if (c.checked) skip.delete(Number(c.dataset.row)); else skip.add(Number(c.dataset.row)); label(); }));
    $$('[data-title]', box).forEach((i) => i.addEventListener('change', () => { titles[Number(i.dataset.title)] = i.value.trim(); paint(); }));
    $$('[data-rest]', box).forEach((b) => b.addEventListener('click', () => { b.previousElementSibling.hidden = false; b.remove(); }));
    go.addEventListener('click', () => act(go, async () => {
      const r = must(await db.rpc('work_import', { p_note: fileName, p_rows: chosen().map(({ title, description, owner_id, due_date, status, priority, project_id }) => ({ title, description, owner_id, due_date, status, priority, project_id })) }));
      toast(`${r.added} task${r.added === 1 ? '' : 's'} imported.`);
      render(el, html`<section class="panel"><h2>Imported</h2><p>${r.added} task${r.added === 1 ? '' : 's'} added${r.skipped ? `, and ${r.skipped} skipped because ${r.skipped === 1 ? 'it was' : 'they were'} already here` : ''}.</p><div class="btns" style="margin-top:16px"><a class="btn" href="#/work/list">See the list</a></div></section>`);
      el.scrollIntoView({ block: 'start' });
    }));
  };
  paintWho(); paint();
}
