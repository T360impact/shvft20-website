// Programme (Grow4mation): the one place to set a programme up from its
// documents. Upload one sheet (Word, PDF or Excel) with the targets and who
// is responsible for each; the portal reads it straight away, then Grow4mation
// checks what it found and confirms. The detailed pages (Targets and budget,
// Programmes, Set-up checklist) are tabs beside this one.

import { db, html, render, $, $$, act, must, pill, fmtDate, fmtDateTime, uploadFile } from '../lib.js';
import { current, targetTable } from './targets.js';
import setup from './setup.js';
import { editDetailsButton, bindEditDetails } from './details.js';
import { readingPanel, watchReading, loadConfirming, queriesPanel, bindQueries, confirmList } from './confirming.js';

const ACCEPT = '.pdf,.docx,.xlsx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export default async function plan(ctx, el) {
  const c = ctx.consortium;
  const [docs, runs, [commit], confirming] = await Promise.all([
    db.from('documents').select('id, title, file_name, kind, version, previous_id, created_at').eq('consortium_id', c.id)
      .in('kind', ['monitoring_framework', 'delivery_model', 'grant_agreement', 'application_form', 'submitted_bid', 'budget'])
      .order('created_at', { ascending: false }).then(must),
    db.from('extraction_runs').select('id, status, error, created_at, source_document_ids').eq('consortium_id', c.id)
      .order('created_at', { ascending: false }).then(must),
    current(ctx, null),
    loadConfirming(ctx),
  ]);
  // Every sheet keeps its own place until it's dealt with, however many are
  // uploaded after it. A reading stuck for ten minutes counts as failed.
  const stuck = (r) => r.status === 'running' && Date.now() - +new Date(r.created_at) > 600000;
  const running = runs.filter((r) => r.status === 'running' && !stuck(r));
  const toCheck = runs.filter((r) => r.status === 'needs_review');
  const finished = runs.filter((r) => r.status === 'confirmed');
  const lines = toCheck.length ? must(await db.from('extracted_items').select('extraction_run_id, review_status').in('extraction_run_id', toCheck.map((r) => r.id)).limit(5000)) : [];
  // Sheets with nothing usable read from them: never read, or the last try failed.
  const good = new Set(runs.filter((r) => ['needs_review', 'confirmed'].includes(r.status) || running.includes(r)).flatMap((r) => r.source_document_ids));
  const replaced = new Set(docs.map((d) => d.previous_id).filter(Boolean));
  const unread = docs.filter((d) => !good.has(d.id) && !replaced.has(d.id));
  const lastError = (d) => runs.find((r) => r.source_document_ids.includes(d.id))?.error;
  const partnerCount = new Set(commit.map((r) => r.organisation_id).filter(Boolean)).size;
  // Partners a sheet can belong to (never Grow4mation's own team).
  const partners = ctx.orgs.filter((o) => o.relationship !== 'shvft_team' && !o.removed_at);

  // "Collage Arts: KPIs" belongs to Collage Arts; the rest is the sheet's name.
  const ownerOf = (d) => partners.find((o) => d?.title.startsWith(`${o.name}: `));
  const nameOf = (d) => { const o = ownerOf(d); return o ? d.title.slice(o.name.length + 2) : d?.title || 'A sheet'; };
  const docsOf = (r) => r.source_document_ids.map((x) => docs.find((d) => d.id === x)).filter(Boolean);
  const whose = (ds) => { const os = [...new Set(ds.map((d) => ownerOf(d)?.name || ''))]; return os.length === 1 && os[0] ? os[0] : 'Whole programme'; };
  const sheet = (r) => { const ds = docsOf(r); return { who: whose(ds), what: ds.length > 1 ? `${ds.length} documents read together` : nameOf(ds[0]) }; };
  const waitingRow = (r) => {
    const own = lines.filter((l) => l.extraction_run_id === r.id);
    const left = own.filter((l) => l.review_status === 'proposed').length;
    const { who, what } = sheet(r);
    return html`<li><span class="pl-main"><strong>${who}</strong><span class="small muted">${what} · read ${fmtDateTime(r.created_at)}</span></span>
      ${left === own.length ? pill('blue', `${own.length} to check`) : left ? pill('amber', `${left} of ${own.length} left`) : pill('green', 'All checked, not confirmed yet')}
      <a class="btn small" href="#/c/${c.id}/targets/run/${r.id}">${left === own.length ? 'Check and confirm' : left ? 'Carry on' : 'Confirm'}</a></li>`;
  };
  const unreadRow = (d) => html`<li><span class="pl-main"><strong>${whose([d])}</strong><span class="small muted">${nameOf(d)} · uploaded ${fmtDate(d.created_at)}${lastError(d) ? html`<br><span class="warn-text">${lastError(d)}</span>` : ''}</span></span>
      ${pill('grey', 'Not read yet')}<button type="button" class="btn small" data-read="${d.id}">Read it now</button></li>`;

  // Step 1: who can get in.
  const access = confirming.status;
  const out = access.filter((x) => !x.admins);
  const readTitle = running.length === 1 ? `Reading ${sheet(running[0]).who === 'Whole programme' ? 'your sheet' : `${sheet(running[0]).who}'s sheet`}…` : `Reading ${running.length} sheets…`;

  render(el, html`
    <div class="page-head"><div><span class="eyebrow">Programme</span><h1>${c.name}</h1>
      <p class="muted">Upload the programme sheet. The portal reads the targets and who is responsible for each, and fills in each partner's targets for you to check.</p>
      <p class="small" style="margin-top:8px">${[c.funder, c.programme, c.start_date ? `${fmtDate(c.start_date)} to ${fmtDate(c.end_date)}` : ''].filter(Boolean).join(' · ')}</p></div>
      <div class="btns">${editDetailsButton(ctx)}</div></div>
    <div id="plan-reading">${running.length ? readingPanel(readTitle, running[running.length - 1].created_at) : ''}</div>
    ${queriesPanel(ctx, confirming.queries)}
    ${access.length ? html`<section class="panel" style="margin-bottom:20px"><h2>1. Invite your partners</h2>
      ${out.length ? html`<p class="small muted">Do this first. Once a partner has joined, it's asked to confirm its targets as soon as you accept them.</p>
        <ul class="pl">${access.map((x) => html`<li><span class="pl-main"><strong>${x.name}</strong></span>${x.admins ? pill('green', 'Joined') : x.invited ? pill('amber', 'Invited, not joined yet') : html`${pill('grey', 'Not invited')}<a class="btn small" href="#/c/${c.id}/team">Invite</a>`}</li>`)}</ul>`
      : html`<p class="small muted">All ${access.length} partners have joined.</p>`}</section>` : ''}

    <section class="panel"><h2>2. Upload a targets sheet</h2>
      <p class="small muted" style="margin-bottom:12px">For the whole programme, or for one partner. Upload as many as you need: one per partner is fine.</p>
      <form class="form" id="sheet">
        <label class="f">Whose targets are these?<select name="org">
          <option value="">The whole programme (the sheet says who does what)</option>
          ${partners.map((o) => html`<option value="${o.id}">${o.name} only</option>`)}</select></label>
        <p class="small" id="org-hint" hidden></p>
        <label class="f" id="prev-box" hidden>Is it a new version of an earlier sheet?<select name="prev"></select></label>
        <label class="f">Your sheet<span class="hint">One Word, PDF or Excel file with the targets, KPIs and who does what. Don't include young people's names or details.</span>
          <input type="file" name="file" accept="${ACCEPT}" required></label>
        <div class="btns"><button class="btn">Upload and read it</button></div>
      </form>
      <p class="small muted" style="margin-top:8px">The text is sent to the Claude API to find the figures. Nothing changes until you confirm.</p>
    </section>

    <section class="panel" style="margin-top:20px" id="to-check"><h2>3. Check what it found</h2>
      ${toCheck.length || unread.length ? html`<p class="small muted">Each sheet waits here until you've dealt with it, in any order.</p>
        <ul class="pl">${toCheck.map(waitingRow)}${unread.map(unreadRow)}</ul>` : html`<p class="empty">${finished.length ? 'Every sheet has been checked and confirmed.' : 'Nothing read yet. Upload a sheet above.'}</p>`}
      ${finished.length ? html`<details style="margin-top:12px"><summary class="small">Confirmed sheets (${finished.length})</summary>
        <ul class="pl">${finished.map((r) => html`<li><span class="pl-main"><strong>${sheet(r).who}</strong><span class="small muted">${sheet(r).what} · read ${fmtDateTime(r.created_at)}</span></span>${pill('green', 'Confirmed')}<a class="btn secondary small" href="#/c/${c.id}/targets/run/${r.id}">View</a></li>`)}</ul></details>` : ''}
    </section>

    <section class="panel" style="margin-top:20px"><h2>4. Partners confirm</h2>${confirmList(ctx, access)}</section>

    <div id="plan-setup" style="margin-top:20px"></div>

    <section class="panel" style="margin-top:20px"><header><h2>The programme's targets</h2>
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
  const again = () => plan(ctx, el);
  bindQueries(el, again);
  watchReading(running.map((r) => r.id), el, () => {
    // Don't wipe a file already chosen for the next upload.
    if (!$('#sheet', el)?.elements.file.files.length) { again(); return; }
    render($('#plan-reading', el), html`<div class="banner info" style="margin-bottom:20px"><div><strong>A sheet is ready to check.</strong>
      <p class="small muted">It will be listed under "Check what it found" after this upload.</p></div></div>`);
  });

  const form = $('#sheet', el);
  const sheets = docs.filter((d) => d.kind === 'monitoring_framework' && !replaced.has(d.id));
  const choose = () => {
    const org = form.elements.org.value;
    const earlier = sheets.filter((d) => (ownerOf(d)?.id || '') === org);
    $('#prev-box', el).hidden = !earlier.length;
    render(form.elements.prev, html`<option value="">No, it's a separate sheet</option>${earlier.map((d) => html`<option value="${d.id}">Yes, it replaces ${nameOf(d)}</option>`)}`);
    const x = access.find((y) => y.organisation_id === org);
    const hint = $('#org-hint', el);
    hint.hidden = !x || x.admins > 0;
    if (x) hint.textContent = x.invited ? `${x.name} hasn't joined yet. You can still upload: they'll be asked to confirm when they join.` : `${x.name} hasn't been invited yet. You can still upload, but invite them so they can confirm.`;
  };
  form.elements.org.addEventListener('change', choose);
  choose();

  // Start a reading and say so straight away, where it can't be missed.
  const showReading = (title, sub) => {
    render($('#plan-reading', el), readingPanel(title, null, sub));
    $('#plan-reading', el).scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const startReading = async (docId, forOrg) => {
    const { error } = await db.functions.invoke('extract-programme-data', { body: { consortium_id: c.id, document_ids: [docId], organisation_id: forOrg } });
    if (error) {
      let message = error.message;
      try { message = (await error.context.json()).error || message; } catch { /* keep the generic message */ }
      throw new Error(`Reading didn't start: ${message}`);
    }
  };
  $$('[data-read]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => {
    const d = docs.find((x) => x.id === b.dataset.read);
    showReading(`Reading ${nameOf(d)}…`);
    try { await startReading(d.id, ownerOf(d)?.id || null); } finally { await again(); }
  })));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    act(e.submitter, async () => {
      const file = e.target.elements.file.files[0];
      if (!file || !/\.(pdf|docx|xlsx)$/i.test(file.name)) throw new Error('Choose a PDF, Word (.docx) or Excel (.xlsx) file.');
      const forOrg = e.target.elements.org.value || null;
      const title = `${forOrg ? `${ctx.org(forOrg)?.name}: ` : ''}${file.name.replace(/\.[^.]+$/, '')}`.slice(0, 200);
      const prev = docs.find((d) => d.id === e.target.elements.prev.value) || sheets.find((d) => d.title === title);
      showReading('Uploading your sheet…', 'Reading starts as soon as it arrives.');
      try {
        const path = await uploadFile('documents', `${c.id}/shared`, file);
        const doc = must(await db.from('documents').insert({ consortium_id: c.id, kind: 'monitoring_framework', title, storage_path: path, file_name: file.name,
          mime_type: file.type || null, uploaded_by: ctx.user.id, version: prev ? prev.version + 1 : 1, previous_id: prev?.id ?? null }).select('id').single());
        await startReading(doc.id, forOrg);
      } finally { await again(); }
    });
  });
}
