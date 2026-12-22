// Documents for the whole consortium: the grant agreement, the consortium
// agreement, policies. Grow4mation and the consortium lead keep them here; a
// partner's own documents live on that partner's page.
import { db, html, render, $, $$, must, act, toast, pill, openDrawer, formData, fmtDate, uploadFile, openFile } from '../lib.js';
import { ACCEPT } from './confirming.js';

const KIND = { grant_agreement: 'Grant agreement or offer letter', consortium_agreement: 'Consortium agreement', submitted_bid: 'Submitted bid', application_form: 'Application form', budget: 'Budget',
  delivery_model: 'Delivery model', monitoring_framework: 'Targets and outcomes', policy: 'Policy', risk_register: 'Risk register', other: 'Something else' };

export default async function consortiumDocs(ctx, el) {
  const c = ctx.consortium;
  const all = must(await db.from('documents').select('id, title, kind, version, previous_id, storage_path, shared, created_at').eq('consortium_id', c.id).is('organisation_id', null).order('created_at', { ascending: false }));
  const replaced = new Set(all.map((d) => d.previous_id));
  const rows = all.filter((d) => !replaced.has(d.id));
  const again = () => consortiumDocs(ctx, el);
  render(el, html`<section class="panel"><header><div><h2>Consortium documents</h2><p class="small muted">For the whole project, such as the grant agreement. A partner's own documents are on its page.</p></div><button type="button" class="btn" id="cd-add">Add a document</button></header>
    ${rows.length ? html`<ul class="pl">${rows.map((d) => html`<li><span class="pl-main"><strong>${d.title}</strong><span class="small muted">${KIND[d.kind] || 'Document'} · ${fmtDate(d.created_at)}${d.version > 1 ? ` · version ${d.version}` : ''}</span></span>
      ${d.shared ? pill('blue', 'Everyone can see it') : pill('grey', 'Grow4mation and consortium lead')}
      ${d.storage_path ? html`<button type="button" class="btn small" data-file="${d.storage_path}">Open</button>` : ''}<button type="button" class="btn secondary small" data-more="${d.id}">Change</button></li>`)}</ul>` : html`<p class="empty">No documents yet. Add the grant agreement to start.</p>`}</section>`);
  $$('[data-file]', el).forEach((b) => b.addEventListener('click', () => openFile(b, 'documents', b.dataset.file)));
  const who = (shared) => html`<label class="f">Who can see it<select name="shared"><option value="">Only Grow4mation and the consortium lead</option><option value="1" ${shared ? 'selected' : ''}>Everyone in the project</option></select></label>`;
  const put = async (file, f, prev) => {
    const path = await uploadFile('documents', `${c.id}/shared`, file);
    must(await db.from('documents').insert({ consortium_id: c.id, kind: f.kind || prev.kind, title: f.title, shared: !!f.shared, storage_path: path, file_name: file.name, mime_type: file.type || null, uploaded_by: ctx.user.id,
      version: prev ? prev.version + 1 : 1, previous_id: prev?.id ?? null }));
  };
  $('#cd-add', el).addEventListener('click', () => {
    const d = openDrawer('Add a document', html`<form class="form" id="cd"><label class="f">What is it?<select name="kind">${Object.entries(KIND).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></label>
      <label class="f">Name<input name="title" required maxlength="200" placeholder="For example, GLA grant agreement"></label>
      <label class="f">File<input type="file" name="file" required accept="${ACCEPT}"></label>${who(false)}<div class="btns"><button class="btn">Add</button></div></form>`);
    $('#cd', d).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { await put(e.target.elements.file.files[0], formData(e.target), null); d.close(); toast('Added.'); again(); }); });
  });
  $$('[data-more]', el).forEach((b) => b.addEventListener('click', () => {
    const x = rows.find((r) => r.id === b.dataset.more);
    const d = openDrawer(x.title, html`<form class="form" id="cd"><label class="f">Name<input name="title" required maxlength="200" value="${x.title}"></label>${who(x.shared)}
      <label class="f">New version<span class="hint">Leave empty to keep the current file.</span><input type="file" name="file" accept="${ACCEPT}"></label><div class="btns"><button class="btn">Save</button></div></form>`);
    $('#cd', d).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => {
      const f = formData(e.target); const file = e.target.elements.file.files[0];
      if (file) await put(file, f, x); else must(await db.from('documents').update({ title: f.title, shared: !!f.shared }).eq('id', x.id));
      d.close(); toast('Saved.'); again();
    }); });
  }));
}
