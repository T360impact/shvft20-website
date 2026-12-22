// Targets, after a sheet is read: the "reading" panel, and what happens once
// Grow4mation confirms a sheet. Each partner is asked to confirm its targets
// or flag what is wrong; Grow4mation and the consortium lead see where each
// partner is and answer flags.
import { db, html, $, $$, act, must, toast, pill, fmtDate, fmtDateTime, uploadFile } from '../lib.js';

const secondsSince = (at) => Math.max(0, Math.round((Date.now() - +new Date(at)) / 1000));

// The logo breathing while Claude reads. The count shows it is alive.
export const readingPanel = (title, startedAt, sub = 'Most sheets take under a minute. You can leave this page; it carries on.') => html`<section class="panel reading" role="status">
  <span class="reading-mark"><img src="/assets/brand/logo-mark.svg" alt="" width="68" height="56"></span>
  <div class="reading-text"><h2>${title}</h2>
    <p class="muted">${sub}</p>
    <span class="reading-bar" aria-hidden="true"><i></i></span>
    ${startedAt ? html`<p class="small muted" aria-hidden="true"><span data-since="${startedAt}">${secondsSince(startedAt)}</span> seconds so far</p>` : ''}</div></section>`;

// Ask every two seconds whether these readings have finished, then redraw
// once. Nothing is redrawn while waiting, so a form being filled in is safe.
export function watchReading(ids, el, done) {
  if (!ids.length) return;
  const here = location.hash;
  const tick = setInterval(async () => {
    if (location.hash !== here || !el.isConnected || !el.querySelector('.reading')) { clearInterval(tick); return; }
    el.querySelectorAll('[data-since]').forEach((s) => { s.textContent = String(secondsSince(s.dataset.since)); });
    if (secondsSince(started) % 2) return;
    const { data } = await db.from('extraction_runs').select('id, status').in('id', ids);
    if (data && data.some((r) => r.status !== 'running') && location.hash === here) { clearInterval(tick); done(); }
  }, 1000);
  const started = Date.now();
}

// ------------------------------------------- Grow4mation and consortium lead

export async function loadConfirming(ctx) {
  const c = ctx.consortium.id;
  const [status, queries] = await Promise.all([
    db.rpc('partner_target_status', { p_consortium: c }).then((r) => r.data || [], () => []),
    db.from('target_queries').select('*').eq('consortium_id', c).is('resolved_at', null).order('created_at').then((r) => r.data || [], () => []),
  ]);
  return { status, queries };
}

export const queriesPanel = (ctx, queries) => (queries.length ? html`<section class="panel tq"><h2>Something isn't right</h2>
  <p class="small muted">If they're right, open the partner and edit the target. Then reply, so they can confirm.</p>
  <ul>${queries.map((q) => html`<li><p><a href="#/c/${ctx.consortium.id}/partner/${q.organisation_id}"><strong>${ctx.org(q.organisation_id)?.name || 'A partner'}</strong></a> <span class="small muted">· ${fmtDate(q.created_at)}</span></p>
    <p class="tq-msg">${q.message}</p>
    <form class="tq-reply" data-query="${q.id}"><input name="reply" required minlength="2" maxlength="2000" placeholder="Your reply" aria-label="Your reply"><button class="btn small">Reply and close</button></form></li>`)}</ul></section>` : '');

export function bindQueries(el, again) {
  $$('[data-query]', el).forEach((f) => f.addEventListener('submit', (e) => {
    e.preventDefault();
    act(e.submitter, async () => {
      must(await db.rpc('answer_target_query', { p_query: f.dataset.query, p_reply: f.elements.reply.value }));
      toast('Sent. They have been told.'); again();
    });
  }));
}

// Partners with targets, and whether each has confirmed them.
export const confirmList = (ctx, status) => {
  const rows = status.filter((s) => s.targets);
  if (!rows.length) return html`<p class="empty">Once you confirm a sheet, its partner is asked to check and confirm.</p>`;
  return html`<ul class="pl">${rows.map((s) => html`<li><span class="pl-main"><a href="#/c/${ctx.consortium.id}/partner/${s.organisation_id}"><strong>${s.name}</strong></a><span class="small muted">${s.targets} target${s.targets === 1 ? '' : 's'}${s.confirmed_at && s.confirmed === s.targets ? ` · ${fmtDateTime(s.confirmed_at)}` : ''}</span></span>
    ${s.open_queries ? pill('amber', 'Flagged a problem') : s.confirmed === s.targets ? pill('green', 'Confirmed') : s.admins ? pill('blue', s.confirmed ? `${s.confirmed} of ${s.targets} confirmed` : 'Asked to confirm') : pill('grey', 'Will be asked when they join')}</li>`)}</ul>`;
};

// ------------------------------------------------------------------ partner

// Confirm, or say what is wrong. Only the organisation's admin sees this.
export const partnerConfirm = (ctx, waiting) => html`<section class="panel pc"><h2>Please confirm your targets</h2>
  <p>Check that your KPIs, targets and outputs match the agreement you signed with the lead organisation, and that every number is right.</p>
  <p class="small"><a href="#/c/${ctx.consortium.id}/agreements">Open your agreements</a></p>
  <div class="btns"><button type="button" class="btn" id="pc-yes">Yes, they're all correct</button>
    <button type="button" class="btn secondary" id="pc-no" aria-expanded="false" aria-controls="pc-form">Something isn't right</button></div>
  <p class="small muted">Confirming covers ${waiting} item${waiting === 1 ? '' : 's'}, on behalf of ${ctx.orgName}.</p>
  <form class="form" id="pc-form" hidden><label class="f">What doesn't look right?<span class="hint">Say which target, and what it should be.</span>
    <textarea name="message" rows="3" required minlength="5" maxlength="2000"></textarea></label>
    <div class="btns"><button class="btn">Send</button></div></form></section>`;

export const myQueries = (queries) => (queries.length ? html`<section class="panel tq"><h2>What you've flagged</h2>
  <ul>${queries.map((q) => html`<li><p class="tq-msg">${q.message}</p><p class="small muted">Sent ${fmtDate(q.created_at)}${q.resolved_at ? '' : ' · Waiting for a reply'}</p>
    ${q.reply ? html`<p><strong>Reply:</strong> ${q.reply}</p>` : ''}</li>`)}</ul></section>` : '');

export function bindPartnerConfirm(ctx, el, again) {
  const form = $('#pc-form', el);
  $('#pc-no', el)?.addEventListener('click', (e) => {
    form.hidden = !form.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) form.elements.message.focus();
  });
  $('#pc-yes', el)?.addEventListener('click', (e) => act(e.currentTarget, async () => {
    must(await db.rpc('confirm_partner_allocation', { p_consortium: ctx.consortium.id }));
    toast('Thank you. Your targets are confirmed.'); again();
  }));
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    act(e.submitter, async () => {
      must(await db.rpc('raise_target_query', { p_consortium: ctx.consortium.id, p_message: form.elements.message.value }));
      toast('Sent to Grow4mation and the consortium lead.'); again();
    });
  });
}

// ------------------------------------------------------------------ sheets

export const ACCEPT = '.pdf,.docx,.xlsx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Start reading a sheet; the database links what it finds to the partner. */
export async function startReading(ctx, docId, orgId) {
  const { error } = await db.functions.invoke('extract-programme-data', { body: { consortium_id: ctx.consortium.id, document_ids: [docId], organisation_id: orgId || null } });
  if (error) {
    let message = error.message;
    try { message = (await error.context.json()).error || message; } catch { /* keep the generic message */ }
    throw new Error(`Reading didn't start: ${message}`);
  }
}

/** Upload a targets sheet for a partner (or the whole programme) and read it. */
export async function uploadSheet(ctx, file, orgId, prev) {
  if (!file || !/\.(pdf|docx|xlsx)$/i.test(file.name)) throw new Error('Choose a PDF, Word (.docx) or Excel (.xlsx) file.');
  const c = ctx.consortium.id;
  const title = `${orgId ? `${ctx.org(orgId)?.name}: ` : ''}${file.name.replace(/\.[^.]+$/, '')}`.slice(0, 200);
  const path = await uploadFile('documents', `${c}/shared`, file);
  const doc = must(await db.from('documents').insert({ consortium_id: c, organisation_id: orgId || null, kind: 'monitoring_framework', title, storage_path: path, file_name: file.name,
    mime_type: file.type || null, uploaded_by: ctx.user.id, version: prev ? prev.version + 1 : 1, previous_id: prev?.id ?? null }).select('id').single());
  await startReading(ctx, doc.id, orgId);
}

/** Make a checked sheet live and ask its partners to confirm. */
export async function sendSheet(ctx, runId, orgs) {
  must(await db.rpc('confirm_extraction', { p_run: runId }));
  const { status } = await loadConfirming(ctx);
  const names = orgs.map((x) => ctx.org(x)?.name).filter(Boolean).join(' and ');
  const out = status.filter((s) => orgs.includes(s.organisation_id) && !s.admins).map((s) => s.name);
  toast(out.length ? `These targets are live. ${out.join(' and ')} will be emailed to confirm once they join.` : names ? `These targets are live. ${names} will be emailed to confirm.` : 'These targets are live.');
}
