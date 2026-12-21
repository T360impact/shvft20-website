// Funding gap assessments (Grow4mation staff only): client organisations, each
// with its assessments, and the private link a client uses to fill in the
// pre-call form (Part A) without signing in.
//   #/fga                 clients
//   #/fga/client/<id>     one client and its assessments
//   #/fga/a/<id>          one assessment
//   #/fga/a/<id>/call     the call (Part B)
//   #/fga/a/<id>/summary  the gap summary, PDF and CSV
import { db, html, render, $, formData, toast, act, must, fmtDate, fmtDateTime, pill, emptyState } from '../lib.js';
import { STATUSES, LEGAL_FORMS } from '../fga-questions.js';
import { partAAnswers } from '../fga-form.js';
import { mountCall } from '../fga-call-page.js';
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
      <p class="muted">Client organisations and their assessments. Only Grow4mation staff can see these.</p></div></div>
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
      <div style="margin-top:16px">${partAAnswers(a.part_a || {}, 'Nothing yet. Send the client their link.')}</div>
    </section>
    <section class="panel"><h2>On the call (Part B)</h2>
      ${open ? html`<p class="small muted">Starting the call closes the client’s form, so their answers can’t change under you.</p>
        <div class="btns" style="margin-top:12px"><button class="btn" id="start-call">Start the call</button></div>`
      : html`<p class="small muted">${a.status === 'complete' ? 'The call is marked complete.' : 'The call is under way.'}${a.part_b && Object.keys(a.part_b).length ? '' : ' Nothing noted yet.'}</p>
        <div class="btns" style="margin-top:12px"><a class="btn" href="#/fga/a/${a.id}/call">Open the call form</a>
          <a class="btn secondary" href="#/fga/a/${a.id}/summary">Gap summary</a></div>`}
    </section>
    <section class="panel"><h2>Link to the open page</h2>
      <p class="small muted">Opens this assessment on www.grow4mation.com/funding-gap/ without signing in: the call, the scores and the summary.
        ${a.call_token_hash ? 'A link exists; making a new one stops the old one working.' : 'No link made yet.'}</p>
      <div class="btns" style="margin-top:12px"><button class="btn secondary" id="make-call-link">${a.call_token_hash ? 'Make a new open link' : 'Make an open link'}</button></div>
      <div id="call-link-out"></div>
    </section>`);
  $('#make-call-link').addEventListener('click', (e) => {
    if (a.call_token_hash && !confirm('Make a new open link? The old one stops working straight away.')) return;
    const btn = e.currentTarget;
    act(btn, async () => {
      const token = must(await db.rpc('fga_new_call_link', { p_assessment: a.id }));
      const url = `${location.origin}/funding-gap/#${token}`;
      render($('#call-link-out'), html`<div class="banner info fga-link"><div><p><strong>The open link</strong>. Copy it now: it isn’t shown again.
        Anyone with it can open and change this assessment.</p>
        <p class="fga-link-row"><input type="text" readonly value="${url}" aria-label="The open link" id="call-link-url"><button type="button" class="btn small" id="copy-call-link">Copy</button></p></div></div>`);
      $('#copy-call-link').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch { $('#call-link-url').select(); toast('Select the link and copy it.', 'warn'); }
      });
      a.call_token_hash = 'made';
    }).then(() => { btn.textContent = 'Make a new open link'; });
  });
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

// The page itself is fga-call-page.js, shared with the open website page.
async function callPage(el, id) {
  const a = must(await db.from('fga_assessments').select('id, status, part_a, part_b, score_overrides, fga_clients(id, name)').eq('id', id).maybeSingle());
  if (!a) { render(el, html`<div class="panel">That assessment isn't available.</div>`); return; }
  const c = a.fga_clients;
  if (!['on_call', 'complete'].includes(a.status)) { location.replace(`#/fga/a/${a.id}`); return; }
  const me = must(await db.auth.getUser()).user;
  const profile = must(await db.from('profiles').select('full_name').eq('id', me.id).maybeSingle());
  const update = async (patch) => must(await db.from('fga_assessments').update(patch).eq('id', a.id));
  mountCall(el, {
    a: { ...a, organisation: c.name },
    top: crumbs([`#/fga/client/${c.id}`, c.name], [`#/fga/a/${a.id}`, 'Assessment'], [null, 'The call']),
    summaryHref: `#/fga/a/${a.id}/summary`,
    consultant: profile?.full_name || '',
    // The legal form lives in Part A, with the client's other answers.
    save: ({ legal_form: lf, ...patch }) => {
      if (lf === undefined) return update(patch);
      const partA = { ...(a.part_a || {}) };
      if (lf) partA.legal_form = lf; else delete partA.legal_form;
      a.part_a = partA;
      return update({ ...patch, part_a: partA });
    },
    setStatus: (status) => update({ status }),
  });
}
