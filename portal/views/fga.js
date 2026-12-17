// Funding gap assessments (Shvft2.0 staff only): client organisations, each
// with its assessments, and the private link a client uses to fill in the
// pre-call form (Part A) without signing in.
//   #/fga                 clients
//   #/fga/client/<id>     one client and its assessments
//   #/fga/a/<id>          one assessment
//   #/fga/a/<id>/call     the call (Part B)
//   #/fga/a/<id>/summary  the gap summary, PDF and CSV
import { db, html, render, $, formData, toast, act, must, fmtDate, fmtDateTime, fmtMoney, pill, emptyState } from '../lib.js';
import { STATUSES, LEGAL_FORMS, INCOME_SOURCES, PART_A } from '../fga-questions.js';
import { mixTotal } from '../fga-form.js';
import { callForm, readCall, applyLegalForm, bindJumps, paintScores, readOverrides } from '../fga-call.js';
import summaryPage from './fga-summary.js';

const STATUS_TONE = { draft: 'grey', sent: 'blue', client_replied: 'green', on_call: 'amber', complete: 'green' };
const statusLabel = (s) => Object.fromEntries(STATUSES)[s] || s;
const fgaStatus = (s) => pill(STATUS_TONE[s] || 'grey', statusLabel(s));
const crumbs = (...items) => html`<nav class="crumbs small" aria-label="Breadcrumb"><a href="#/fga">Funding gap</a>${items.map(([href, t]) => html` › ${href ? html`<a href="${href}">${t}</a>` : t}`)}</nav>`;

/** @param {HTMLElement} el @param {string[]} parts */
export default async function fga(el, parts) {
  if (parts[0] === 'client' && parts[1]) return client(el, parts[1]);
  if (parts[0] === 'a' && parts[1] && parts[2] === 'call') return callPage(el, parts[1]);
  if (parts[0] === 'a' && parts[1] && parts[2] === 'summary') return summaryPage(el, parts[1], crumbs);
  if (parts[0] === 'a' && parts[1]) return assessment(el, parts[1]);
  return clients(el);
}

async function clients(el) {
  const list = must(await db.from('fga_clients').select('id, name, contact_name, created_at, fga_assessments(id, status, updated_at)').order('name'));
  render(el, html`
    <div class="page-head"><div><span class="eyebrow">Consultancy</span><h1>Funding gap assessments</h1>
      <p class="muted">Client organisations and their assessments. Only Shvft2.0 staff can see these.</p></div></div>
    <section class="panel">
      ${list.length ? html`<div class="table-wrap"><table>
        <thead><tr><th>Client</th><th>Contact</th><th>Latest assessment</th><th class="num">Assessments</th></tr></thead>
        <tbody>${list.map((c) => {
          const latest = [...(c.fga_assessments || [])].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0];
          return html`<tr><td><a href="#/fga/client/${c.id}">${c.name}</a></td><td>${c.contact_name || ''}</td>
            <td>${latest ? html`${fgaStatus(latest.status)} <span class="small muted">${fmtDate(latest.updated_at)}</span>` : html`<span class="muted small">None yet</span>`}</td>
            <td class="num">${(c.fga_assessments || []).length}</td></tr>`;
        })}</tbody></table></div>`
      : emptyState('partners', 'No clients yet. Add the first one below.')}
    </section>
    <section class="panel"><h2>Add a client</h2>
      <form class="form" id="new-client">
        <div class="fields">
          <label class="f">Organisation<input name="name" required maxlength="200"></label>
          <label class="f">Contact name<input name="contact_name" maxlength="200"></label>
          <label class="f">Contact email<input type="email" name="contact_email" maxlength="320"></label></div>
        <label class="f">Notes<textarea name="notes" maxlength="4000" rows="2"></textarea></label>
        <label class="check"><input type="checkbox" name="start" checked> Start an assessment for them now</label>
        <div class="btns"><button class="btn">Add client</button></div>
      </form>
    </section>`);
  $('#new-client').addEventListener('submit', (e) => {
    e.preventDefault();
    act(e.submitter, async () => {
      const { name, contact_name, contact_email, notes, start } = formData(e.target);
      const c = must(await db.from('fga_clients').insert({ name: name.trim(), contact_name: contact_name || null, contact_email: contact_email || null, notes: notes || null }).select('id').single());
      if (start) {
        const a = must(await db.from('fga_assessments').insert({ client_id: c.id }).select('id').single());
        location.hash = `#/fga/a/${a.id}`;
      } else location.hash = `#/fga/client/${c.id}`;
      toast('Client added.');
    });
  });
}

async function client(el, id) {
  const c = must(await db.from('fga_clients').select('*, fga_assessments(id, title, status, created_at, updated_at, part_a_submitted_at)').eq('id', id).maybeSingle());
  if (!c) { render(el, html`<div class="panel">That client isn't available.</div>`); return; }
  const list = [...(c.fga_assessments || [])].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  render(el, html`
    ${crumbs([null, c.name])}
    <div class="page-head"><div><span class="eyebrow">Client</span><h1>${c.name}</h1>
      <p class="muted">${[c.contact_name, c.contact_email].filter(Boolean).join(' · ') || 'No contact recorded.'}</p></div>
      <div class="btns"><button class="btn" id="new-a">Start an assessment</button></div></div>
    <section class="panel"><h2>Assessments</h2>
      ${list.length ? html`<div class="table-wrap"><table>
        <thead><tr><th>Assessment</th><th>Status</th><th>Pre-call form</th><th>Last change</th></tr></thead>
        <tbody>${list.map((a) => html`<tr><td><a href="#/fga/a/${a.id}">${a.title || `Started ${fmtDate(a.created_at)}`}</a></td><td>${fgaStatus(a.status)}</td>
          <td class="small">${a.part_a_submitted_at ? `Returned ${fmtDate(a.part_a_submitted_at)}` : html`<span class="muted">Not returned</span>`}</td>
          <td class="small">${fmtDateTime(a.updated_at)}</td></tr>`)}</tbody></table></div>`
      : html`<p class="empty">No assessments yet.</p>`}
    </section>
    <details class="add" style="margin-top:20px"><summary>Edit client details</summary>
      <form class="form" id="edit-client">
        <div class="fields">
          <label class="f">Organisation<input name="name" required maxlength="200" value="${c.name}"></label>
          <label class="f">Contact name<input name="contact_name" maxlength="200" value="${c.contact_name || ''}"></label>
          <label class="f">Contact email<input type="email" name="contact_email" maxlength="320" value="${c.contact_email || ''}"></label></div>
        <label class="f">Notes<textarea name="notes" maxlength="4000" rows="3">${c.notes || ''}</textarea></label>
        <div class="btns"><button class="btn">Save</button><button type="button" class="btn danger" id="del-client">Delete client and its assessments</button></div>
      </form>
    </details>`);
  $('#new-a').addEventListener('click', (e) => act(e.currentTarget, async () => {
    const a = must(await db.from('fga_assessments').insert({ client_id: c.id }).select('id').single());
    location.hash = `#/fga/a/${a.id}`;
  }));
  $('#edit-client').addEventListener('submit', (e) => {
    e.preventDefault();
    act(e.submitter, async () => {
      const f = formData(e.target);
      must(await db.from('fga_clients').update({ name: f.name.trim(), contact_name: f.contact_name || null, contact_email: f.contact_email || null, notes: f.notes || null }).eq('id', c.id));
      toast('Saved.'); client(el, id);
    });
  });
  $('#del-client').addEventListener('click', (e) => {
    if (!confirm(`Delete ${c.name} and all ${list.length} of its assessments? This can't be undone.`)) return;
    act(e.currentTarget, async () => { must(await db.from('fga_clients').delete().eq('id', c.id)); toast('Client deleted.'); location.hash = '#/fga'; });
  });
}

const answerText = (f, x) => {
  if (x == null || x === '') return html`<span class="muted">Not answered</span>`;
  if (f.kind === 'choice') return Object.fromEntries(f.options)[x] || x;
  if (f.kind === 'tap') return { yes: 'Yes', partly: 'Partly', no: 'No', not_sure: 'Not sure' }[x] || x;
  if (f.kind === 'money') return fmtMoney(Number(x));
  if (f.kind === 'pct') return `${x}%`;
  if (f.kind === 'date') return fmtDate(x);
  return String(x);
};

/** Part A as Shvft sees it: what the client sent, read-only. */
function partAAnswers(a) {
  if (!Object.keys(a).length) return html`<p class="empty">Nothing yet. Send the client their link.</p>`;
  const { pct, note } = mixTotal(a.income_mix);
  return html`${PART_A.map((s) => html`<h3 class="fga-sub">${s.title}</h3><dl class="fga-answers">${s.fields.map((f) => {
    if (f.id === 'legal_form_other' && a.legal_form !== 'other') return '';
    if (f.kind === 'income') return html`<dt>Income mix</dt><dd>${a.income_mix ? html`<ul class="plain">${INCOME_SOURCES.filter(([k]) => a.income_mix[k]).map(([k, label]) => html`<li>${label}: ${a.income_mix[k].pct != null ? `${a.income_mix[k].pct}%` : ''}${a.income_mix[k].amount != null ? ` (${fmtMoney(a.income_mix[k].amount)})` : ''}</li>`)}</ul>
      <span class="small muted">Total ${pct ?? '–'}%${note ? `. ${note}` : ''}</span>` : html`<span class="muted">Not answered</span>`}</dd>`;
    if (f.kind === 'funders') return html`<dt>${f.label}</dt><dd>${a.funders?.length ? html`<ul class="plain">${a.funders.map((r) => html`<li>${r.name || 'Unnamed'}${r.restriction ? `, ${r.restriction}` : ''}${r.amount != null ? `, ${fmtMoney(r.amount)} a year` : ''}${r.end_date ? `, ends ${fmtDate(r.end_date)}` : ''}</li>`)}</ul>` : html`<span class="muted">None given</span>`}</dd>`;
    if (f.kind === 'bids') return html`<dt>${f.label}</dt><dd>${a.pending_bids?.length ? html`<ul class="plain">${a.pending_bids.map((r) => html`<li>${r.funder || 'Unnamed'}${r.project ? `: ${r.project}` : ''}${r.amount != null ? `, ${fmtMoney(r.amount)}` : ''}${r.decision_date ? `, decision ${fmtDate(r.decision_date)}` : ''}</li>`)}</ul>` : html`<span class="muted">None given</span>`}</dd>`;
    return html`<dt>${f.label}</dt><dd>${answerText(f, a[f.id])}</dd>`;
  })}</dl>`)}`;
}

async function assessment(el, id) {
  const a = must(await db.from('fga_assessments').select('*, fga_clients(id, name)').eq('id', id).maybeSingle());
  if (!a) { render(el, html`<div class="panel">That assessment isn't available.</div>`); return; }
  const c = a.fga_clients;
  const open = ['draft', 'sent', 'client_replied'].includes(a.status);
  const linkState = !a.link_expires_at ? 'No link made yet.'
    : new Date(a.link_expires_at) < new Date() ? `The link expired on ${fmtDate(a.link_expires_at)}.`
      : `A link was made; it works until ${fmtDate(a.link_expires_at)}.`;
  render(el, html`
    ${crumbs([`#/fga/client/${c.id}`, c.name], [null, a.title || `Assessment started ${fmtDate(a.created_at)}`])}
    <div class="page-head"><div><span class="eyebrow">Funding gap assessment</span><h1>${c.name}</h1>
      <p>${fgaStatus(a.status)} ${a.part_a?.legal_form ? html`<span class="small muted">${Object.fromEntries(LEGAL_FORMS)[a.part_a.legal_form]}</span>` : ''}</p></div></div>
    <section class="panel"><h2>Pre-call form (Part A)</h2>
      <p class="small muted">${a.part_a_submitted_at ? `Returned ${fmtDateTime(a.part_a_submitted_at)}.` : a.part_a_saved_at ? `Started by the client, last saved ${fmtDateTime(a.part_a_saved_at)}. Not sent back yet.` : 'Not started by the client.'}
        ${open ? linkState : 'Closed: the call has started.'}</p>
      ${open ? html`<div class="btns" style="margin-top:12px"><button class="btn" id="make-link">${a.link_expires_at ? 'Make a new link' : 'Make the client’s link'}</button></div>
        <div id="link-out"></div>` : ''}
      <div style="margin-top:16px">${partAAnswers(a.part_a || {})}</div>
    </section>
    <section class="panel"><h2>On the call (Part B)</h2>
      ${open ? html`<p class="small muted">Starting the call closes the client’s form, so their answers can’t change under you.</p>
        <div class="btns" style="margin-top:12px"><button class="btn" id="start-call">Start the call</button></div>`
      : html`<p class="small muted">${a.status === 'complete' ? 'The call is marked complete.' : 'The call is under way.'}${a.part_b && Object.keys(a.part_b).length ? '' : ' Nothing noted yet.'}</p>
        <div class="btns" style="margin-top:12px"><a class="btn" href="#/fga/a/${a.id}/call">Open the call form</a>
          <a class="btn secondary" href="#/fga/a/${a.id}/summary">Gap summary</a></div>`}
    </section>`);
  $('#start-call')?.addEventListener('click', (e) => {
    if (a.status !== 'client_replied' && !confirm('The client hasn’t sent their form back. Start the call anyway? Their form closes.')) return;
    act(e.currentTarget, async () => {
      must(await db.from('fga_assessments').update({ status: 'on_call' }).eq('id', a.id));
      location.hash = `#/fga/a/${a.id}/call`;
    });
  });
  $('#make-link')?.addEventListener('click', (e) => {
    if (a.link_expires_at && !confirm('Make a new link? The old one stops working straight away.')) return;
    act(e.currentTarget, async () => {
      const token = must(await db.rpc('fga_new_link', { p_assessment: a.id }));
      const url = `${location.origin}/portal/precall.html#${token}`;
      render($('#link-out'), html`<div class="banner info fga-link"><div><p><strong>The client’s link</strong>. It works for 30 days. Copy it now:
        it isn’t shown again. If it’s lost, make a new one.</p>
        <p class="fga-link-row"><input type="text" readonly value="${url}" aria-label="The client’s link" id="link-url"><button type="button" class="btn small" id="copy-link">Copy</button></p></div></div>`);
      $('#copy-link').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch { $('#link-url').select(); toast('Select the link and copy it.', 'warn'); }
      });
      $('#make-link').textContent = 'Make a new link';
      a.link_expires_at = new Date(Date.now() + 30 * 864e5).toISOString();
    });
  });
}

// ------------------------------------------------------------ the call

const SAVE_AFTER_MS = 800;

async function callPage(el, id) {
  const a = must(await db.from('fga_assessments').select('id, status, part_a, part_b, score_overrides, fga_clients(id, name)').eq('id', id).maybeSingle());
  if (!a) { render(el, html`<div class="panel">That assessment isn't available.</div>`); return; }
  const c = a.fga_clients;
  if (!['on_call', 'complete'].includes(a.status)) { location.replace(`#/fga/a/${a.id}`); return; }
  const me = must(await db.auth.getUser()).user;
  const profile = must(await db.from('profiles').select('full_name').eq('id', me.id).maybeSingle());
  let legalForm = a.part_a?.legal_form || null;
  render(el, html`
    ${crumbs([`#/fga/client/${c.id}`, c.name], [`#/fga/a/${a.id}`, 'Assessment'], [null, 'The call'])}
    <div class="page-head"><div><span class="eyebrow">Funding gap assessment · on the call</span><h1>${c.name}</h1>
      <p class="small">Open with their goals, then go through the streams together. Everything saves as you go.</p></div>
      <div class="btns"><span class="fga-saved small muted" id="saved" aria-live="polite">Saved</span>
        <a class="btn secondary" href="#/fga/a/${a.id}/summary">Gap summary</a>
        <button class="btn secondary" id="done">${a.status === 'complete' ? 'Reopen the call' : 'Mark the call complete'}</button></div></div>
    <form class="pub-form fga-call" id="call" novalidate>${callForm(a.part_b || {}, { legalForm, consultant: profile?.full_name || '', overrides: a.score_overrides || {} })}</form>`);
  const form = /** @type {HTMLFormElement} */ ($('#call'));
  const saved = $('#saved');
  bindJumps(el);
  paintScores(form);
  let overridesSaved = JSON.stringify(a.score_overrides || {});
  let timer = 0; let dirty = false; let chain = Promise.resolve();

  const save = () => {
    clearTimeout(timer);
    if (!dirty) return chain;
    dirty = false;
    const { partB, legalForm: lf } = readCall(form);
    /** @type {Record<string, any>} */
    const patch = { part_b: partB };
    const ovr = readOverrides(form);
    if (JSON.stringify(ovr) !== overridesSaved) { patch.score_overrides = ovr; overridesSaved = JSON.stringify(ovr); }
    if (lf !== legalForm) {
      const partA = { ...(a.part_a || {}) };
      if (lf) partA.legal_form = lf; else delete partA.legal_form;
      patch.part_a = partA; a.part_a = partA; legalForm = lf;
    }
    chain = chain.catch(() => {}).then(async () => {
      saved.textContent = 'Saving…'; saved.classList.remove('bad-text');
      const { error } = await db.from('fga_assessments').update(patch).eq('id', a.id);
      if (error) { dirty = true; saved.textContent = 'Not saved. Check your connection; it will try again.'; saved.classList.add('bad-text'); timer = window.setTimeout(save, 5000); throw error; }
      saved.textContent = `Saved ${new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date())}`;
    });
    return chain;
  };
  const changed = () => { paintScores(form); dirty = true; saved.textContent = 'Not saved yet'; clearTimeout(timer); timer = window.setTimeout(() => save().catch(() => {}), SAVE_AFTER_MS); };
  form.addEventListener('input', changed);
  form.addEventListener('change', (e) => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (t.name === 'legal_form') applyLegalForm(form, t.value);
    changed();
  });
  // Leaving the page: save first, and warn if a save is still owed.
  const leave = () => { save().catch(() => {}); };
  window.addEventListener('hashchange', leave, { once: true });
  const unload = (e) => { if (dirty) { leave(); e.preventDefault(); } };
  window.addEventListener('beforeunload', unload);
  window.addEventListener('hashchange', () => window.removeEventListener('beforeunload', unload), { once: true });

  const doneBtn = $('#done');
  const doneLabel = () => { doneBtn.textContent = a.status === 'complete' ? 'Reopen the call' : 'Mark the call complete'; };
  // act() puts the button's old label back when it finishes, so the new one is set after it.
  doneBtn.addEventListener('click', () => act(doneBtn, async () => {
    await save();
    const status = a.status === 'complete' ? 'on_call' : 'complete';
    must(await db.from('fga_assessments').update({ status }).eq('id', a.id));
    a.status = status;
    toast(status === 'complete' ? 'Call marked complete.' : 'Call reopened.');
  }).then(doneLabel));
}
