// Programme (Grow4mation): the one place to set a programme up from its
// documents. Upload one sheet (Word, PDF or Excel) with the targets and who
// is responsible for each; the portal reads it straight away, then Grow4mation
// checks what it found and confirms. The detailed pages (Targets and budget,
// Programmes, Set-up checklist) are tabs beside this one.

import { db, html, render, $, toast, act, must, fmtDate, fmtDateTime, uploadFile } from '../lib.js';
import { current, targetTable } from './targets.js';
import setup from './setup.js';
import { editDetailsButton, bindEditDetails } from './details.js';

const ACCEPT = '.pdf,.docx,.xlsx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export default async function plan(ctx, el) {
  const c = ctx.consortium;
  const [docs, runs, [commit]] = await Promise.all([
    db.from('documents').select('id, title, file_name, kind, version, previous_id, created_at').eq('consortium_id', c.id)
      .in('kind', ['monitoring_framework', 'delivery_model', 'grant_agreement', 'application_form', 'submitted_bid', 'budget'])
      .order('created_at', { ascending: false }).then(must),
    db.from('extraction_runs').select('id, status, error, created_at, source_document_ids').eq('consortium_id', c.id)
      .order('created_at', { ascending: false }).limit(1).then(must),
    current(ctx, null),
  ]);
  const run = runs[0];
  const found = run && run.status === 'needs_review'
    ? must(await db.from('extracted_items').select('kind').eq('extraction_run_id', run.id)) : [];
  const targets = found.filter((i) => i.kind !== 'budget').length;
  const lines = found.length - targets;
  const partnerCount = new Set(commit.map((r) => r.organisation_id).filter(Boolean)).size;
  // Partners a sheet can belong to (never Grow4mation's own team).
  const partners = ctx.orgs.filter((o) => o.relationship !== 'shvft_team' && !o.removed_at);

  const status = !run ? null
    : run.status === 'running' ? html`<div class="banner info"><div><strong>Reading your sheet…</strong><p class="small muted">This usually takes one to three minutes. This page updates by itself.</p></div></div>`
    : run.status === 'needs_review' ? html`<div class="banner info"><div><strong>Ready to check: ${targets} target${targets === 1 ? '' : 's'}${lines ? ` and ${lines} budget line${lines === 1 ? '' : 's'}` : ''} found.</strong>
        <p class="small muted">Look over each one against the sheet, fix anything that's wrong, then confirm. Partners see them once you confirm.</p>
        <div class="btns"><a class="btn" href="#/c/${c.id}/targets/run/${run.id}">Check and confirm</a></div></div></div>`
    : run.status === 'confirmed' ? html`<p class="small muted">Last sheet read and confirmed ${fmtDateTime(run.created_at)}.</p>`
    : html`<div class="banner warn"><div><strong>The last reading didn't finish.</strong><p class="small">${run.error || 'Try uploading the sheet again.'}</p></div></div>`;

  render(el, html`
    <div class="page-head"><div><span class="eyebrow">Programme</span><h1>${c.name}</h1>
      <p class="muted">Upload the programme sheet. The portal reads the targets and who is responsible for each, and fills in each partner's targets for you to check.</p>
      <p class="small" style="margin-top:8px">${[c.funder, c.programme, c.start_date ? `${fmtDate(c.start_date)} to ${fmtDate(c.end_date)}` : ''].filter(Boolean).join(' · ')}</p></div>
      <div class="btns">${editDetailsButton(ctx)}</div></div>
    <div id="plan-setup" style="margin-bottom:20px"></div>

    <section class="panel"><h2>1. Upload a targets sheet</h2>
      <p class="small muted" style="margin-bottom:12px">For the whole programme, or for one partner. Upload as many as you need: one per partner is fine.</p>
      <form class="form" id="sheet">
        <label class="f">Whose targets are these?<select name="org">
          <option value="">The whole programme (the sheet says who does what)</option>
          ${partners.map((o) => html`<option value="${o.id}">${o.name} only</option>`)}</select></label>
        <label class="f">Your sheet<span class="hint">One Word, PDF or Excel file with the targets, KPIs and who does what. Don't include young people's names or details.</span>
          <input type="file" name="file" accept="${ACCEPT}" required></label>
        <div class="btns"><button class="btn">Upload and read it</button></div>
      </form>
      <p class="small muted" style="margin-top:8px">The text is sent to the Claude API to find the figures. Nothing changes until you confirm.</p>
    </section>

    <section class="panel" style="margin-top:20px"><h2>2. Check what it found</h2>
      ${status || html`<p class="empty">Nothing read yet. Upload a sheet above.</p>`}
    </section>

    <section class="panel" style="margin-top:20px"><header><h2>3. The programme's targets</h2>
      <span class="small muted">${commit.length} target${commit.length === 1 ? '' : 's'}${partnerCount ? ` across ${partnerCount} partner${partnerCount === 1 ? '' : 's'}` : ''}</span></header>
      ${commit.length ? targetTable(ctx, commit, true) : html`<p class="empty">No confirmed targets yet.</p>`}
    </section>

    ${docs.length ? html`<details class="panel" style="margin-top:20px"><summary><strong>Documents uploaded (${docs.length})</strong></summary>
      <ul class="plain" style="margin-top:10px">${docs.map((d) => html`<li class="small">${d.title} <span class="muted">· v${d.version} · ${fmtDate(d.created_at)}</span></li>`)}</ul>
      <p class="small" style="margin-top:8px"><a href="#/c/${c.id}/targets">Read several documents together, or a new version, under Targets and budget</a></p></details>` : ''}
    <p class="small muted" style="margin-top:20px"><a href="#/c/${c.id}/programmes">How weekly figures count towards each target</a> (set once, when partners start uploading)</p>`);

  bindEditDetails(ctx, el);
  // The set-up checklist sits here, folded once it's done (no separate tab).
  await setup(ctx, $('#plan-setup', el), [], { embedded: true });
  if (run?.status === 'running') setTimeout(() => { if (location.hash.endsWith('/plan')) plan(ctx, el); }, 6000);

  $('#sheet').addEventListener('submit', (e) => {
    e.preventDefault();
    act(e.submitter, async () => {
      const file = e.target.elements.file.files[0];
      if (!file || !/\.(pdf|docx|xlsx)$/i.test(file.name)) throw new Error('Choose a PDF, Word (.docx) or Excel (.xlsx) file.');
      const forOrg = e.target.elements.org.value || null;
      const title = `${forOrg ? `${ctx.org(forOrg)?.name}: ` : ''}${file.name.replace(/\.[^.]+$/, '')}`.slice(0, 200);
      const prev = docs.find((d) => d.kind === 'monitoring_framework' && d.title === title);
      const path = await uploadFile('documents', `${c.id}/shared`, file);
      const doc = must(await db.from('documents').insert({ consortium_id: c.id, kind: 'monitoring_framework', title, storage_path: path, file_name: file.name,
        mime_type: file.type || null, uploaded_by: ctx.user.id, version: prev ? prev.version + 1 : 1, previous_id: prev?.id ?? null }).select('id').single());
      const { error } = await db.functions.invoke('extract-programme-data', { body: { consortium_id: c.id, document_ids: [doc.id], organisation_id: forOrg } });
      if (error) {
        let message = error.message;
        try { message = (await error.context.json()).error || message; } catch { /* keep the generic message */ }
        throw new Error(`Uploaded, but reading didn't start: ${message}`);
      }
      toast(forOrg ? `Uploaded. Reading ${ctx.org(forOrg)?.name}'s targets now: this usually takes one to three minutes.` : 'Uploaded. Reading it now: this usually takes one to three minutes.');
      await plan(ctx, el);
    });
  });
}
