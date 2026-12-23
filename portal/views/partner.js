// One partner on one page: its targets and how far it has got, who to
// contact, its documents and its risks. Grow4mation and the consortium lead
// open any partner; a partner opens its own. Without a partner named, a
// list to pick from.
import { loadVoice, drawVoice } from './voice.js';
import { db, html, render, $, $$, must, act, toast, pill, openDrawer, formData, fmtDate, uploadFile, openFile, isUs } from '../lib.js';
import { allowed } from '../nav.js';
import { waitingRuns, clearNames } from '../calc.js';
import { initials } from '../charts.js';
import { periodsOf, periodNow, inPeriod, periodLabel, periodPicker, targetBar, stateBar, tally } from './bars.js';
import { docRow, bindDocs } from './profile.js';
import { openRiskForm } from './risks.js';
import { ACCEPT, readingPanel, watchReading, uploadSheet, sendSheet, loadConfirming, queriesPanel, bindQueries, partnerConfirm, bindPartnerConfirm, myQueries } from './confirming.js';

// The partners, plus any organisation given Grow4mation's access by mistake.
const wrongTeam = (ctx, o) => o.relationship === 'shvft_team' && !isUs(ctx, o);
const isPartner = (ctx, o) => ['delivery_partner', 'lead_organisation'].includes(o.relationship) || wrongTeam(ctx, o);

// ------------------------------------------------------- where each one is

/** Sheets read but not live yet, with whose they are. Grow4mation only. */
export async function loadWaiting(ctx) {
  if (!ctx.manages) return [];
  const runs = must(await db.from('extraction_runs').select('id, status, source_document_ids, created_at, error').eq('consortium_id', ctx.consortium.id).order('created_at', { ascending: false }));
  const ids = runs.filter((r) => r.status === 'needs_review').map((r) => r.id);
  const items = ids.length ? must(await db.from('extracted_items').select('extraction_run_id, review_status, organisation_id, item_type').in('extraction_run_id', ids)) : [];
  return waitingRuns(runs, items);
}

/** One plain line and a colour for each partner, for the Dashboard, Targets and Partners pages. */
export function partnerLines(ctx, { commitments = [], status = [], waiting = [] }) {
  return Object.fromEntries(ctx.orgs.filter((o) => !o.removed_at && isPartner(ctx, o)).map((o) => {
    const own = commitments.filter((k) => k.organisation_id === o.id);
    const s = status.find((x) => x.organisation_id === o.id);
    const w = waiting.find((x) => x.orgs.length === 1 && x.orgs[0] === o.id);
    const t = tally(own); const n = own.length; const seen = n - t.none;
    const many = (x) => `${x} target${x === 1 ? '' : 's'}`;
    let line;
    if (wrongTeam(ctx, o) && ctx.manages) line = ['red', 'Has Grow4mation\'s access by mistake. Click to fix.'];
    else if (s?.open_queries) line = ['red', `${many(n)} · says something isn't right`];
    else if (w) line = w.left ? ['blue', `${w.left} of ${w.total} lines to check`] : ['amber', `${many(w.targets)} accepted · not sent yet`];
    else if (!n) line = ['grey', 'No targets yet'];
    else if (s && s.confirmed < s.targets) line = ['amber', `${many(n)} · ${s.admins ? 'waiting for them to confirm' : s.invited ? 'invited, not joined yet' : 'not invited yet'}`];
    else line = seen ? [t.red ? 'red' : t.amber ? 'amber' : 'green', `${t.green} of ${many(seen)} on track`] : ['green', `${many(n)} · reporting starts soon`];
    return [o.id, { tone: line[0], text: line[1], n, own, waiting: w }];
  }));
}

export async function loadLines(ctx, commitments) {
  const [{ status, queries }, waiting] = await Promise.all([ctx.seesAll ? loadConfirming(ctx) : { status: [], queries: [] }, loadWaiting(ctx)]);
  return { lines: partnerLines(ctx, { commitments, status, waiting }), queries, waiting, status };
}

/** Every partner in one line; click for its page. Used by Partners and Targets.
 * @param {any} ctx @param {any} lines @param {(l: any) => any} [extra] */
export const partnerRows = (ctx, lines, extra = (_l) => '') => html`<ul class="p-list">${ctx.orgs.filter((o) => lines[o.id]).map((o) => html`<li><a href="#/c/${ctx.consortium.id}/partner/${o.id}">
  <span class="avatar-sm" aria-hidden="true">${initials(o.name)}</span><span class="pl-main"><strong>${o.name}</strong><span class="small"><span class="g-dot tone-${lines[o.id].tone}"></span> ${lines[o.id].text}</span></span>${extra(lines[o.id])}<span class="p-go" aria-hidden="true">›</span></a></li>`)}</ul>`;

async function list(ctx, el) {
  const p = must(await db.rpc('consortium_progress', { p_consortium: ctx.consortium.id }));
  const { lines } = await loadLines(ctx, p.commitments || []);
  render(el, html`<div class="page-head"><div><span class="eyebrow">Partners</span><h1>Partners</h1><p class="muted">Click a partner to see its targets, contacts, documents and risks.</p></div>
      ${ctx.manages ? html`<div class="btns"><a class="btn" href="#/c/${ctx.consortium.id}/team">Invite someone</a></div>` : ''}</div>
    <section class="panel">${Object.keys(lines).length ? partnerRows(ctx, lines, (l) => (l.n ? stateBar(l.own) : '')) : html`<p class="empty">No partners yet.</p>`}</section>`);
}

// ---------------------------------------------------------------- one page

/** @param {any} ctx @param {HTMLElement} el @param {string[]} [parts] */
export default async function partner(ctx, el, [orgId] = []) {
  if (!orgId && ctx.seesAll) return list(ctx, el);
  const c = ctx.consortium;
  const id = ctx.seesAll ? orgId : ctx.orgId;
  const o = ctx.org(id);
  if (!o) { render(el, html`<div class="panel">That partner isn't in this project.</div>`); return; }
  const mine = id === ctx.orgId;
  const canConfirm = mine && (ctx.role === 'partner_manager' || ctx.extraRoles.includes('org_admin'));
  const again = () => partner(ctx, el, [orgId]);
  const go = (k) => `#/c/${c.id}/${k}`;
  const [p, rows, alloc, profile, reg, files, runs, more, own] = await Promise.all([
    db.rpc('consortium_progress', { p_consortium: c.id }).then(must),
    db.from('commitments').select('id, confirmed_by_partner_at').eq('organisation_id', id).is('superseded_by', null).is('retired_at', null).then((r) => r.data || []),
    db.from('allocations').select('id, confirmed_by_partner_at').eq('organisation_id', id).is('superseded_by', null).is('retired_at', null).then((r) => r.data || []),
    db.rpc('org_profile', { p_consortium: c.id, p_org: id }).then((r) => r.data || null),
    db.rpc('risk_register', { p_consortium: c.id }).then((r) => r.data || null),
    db.from('documents').select('id, title, kind, version, previous_id, storage_path, created_at').eq('organisation_id', id).order('created_at', { ascending: false }).then((r) => r.data || []),
    ctx.manages ? db.from('extraction_runs').select('id, status, source_document_ids, created_at').eq('consortium_id', c.id).eq('status', 'running').then((r) => r.data || []) : [],
    loadLines(ctx, []),
    canConfirm ? db.from('target_queries').select('*').eq('organisation_id', id).order('created_at', { ascending: false }).limit(10).then((r) => r.data || []) : [],
  ]);
  const targets = (p.commitments || []).filter((k) => k.organisation_id === id);
  const linked = clearNames(p.commitments || []).filter((k) => k.organisation_id !== id && (k.links || []).includes(id));
  const s = more.status.find((x) => x.organisation_id === id);
  const waiting = more.waiting.filter((x) => x.orgs.length === 1 && x.orgs[0] === id);
  const reading = runs.filter((r) => Date.now() - +new Date(r.created_at) < 600000 && r.source_document_ids.some((x) => files.some((f) => f.id === x)));
  const unconfirmed = [...rows, ...alloc].filter((r) => !r.confirmed_by_partner_at).length;
  const contacts = Object.entries({ main: 'Main contact', safeguarding: 'Safeguarding lead', finance: 'Finance', data_protection: 'Data protection' })
    .map(([k, label]) => ({ label, ...(profile?.contacts?.[k] || {}) })).filter((x) => x.name);
  if (o.contact_name && !contacts.some((x) => x.name === o.contact_name)) contacts.unshift({ label: 'Key contact', name: o.contact_name, email: o.contact_email });
  const required = (profile?.documents || []).filter((d) => d.required);
  const others = (profile?.documents || []).filter((d) => !d.required);
  const have = required.filter((d) => d.current && !['expired', 'needs_changes'].includes(d.current.status)).length;
  const risks = (reg?.risks || []).filter((r) => r.status !== 'closed' && ([r.owner_organisation_id, r.raised_org].includes(id) || r.raised_org === o.name || (r.actions || []).some((a) => a.owner_organisation_id === id)));
  const bandTone = (r) => { const b = (reg.settings?.bands || []).find((x) => x.name === r.band)?.colour; return ['green', 'amber', 'red'].includes(b) ? b : 'grey'; };
  const replaced = new Set(files.map((f) => f.previous_id));
  const latest = files.filter((f) => !replaced.has(f.id));

  // The one thing to do next, for whoever is looking.
  const next = () => {
    if (!ctx.manages) return '';
    if (wrongTeam(ctx, o)) return html`<div class="p-next"><span><strong>${o.name} is set up as part of Grow4mation's own team.</strong> Anyone invited there would see and change everything. What is it?</span><span class="btns">${ctx.orgs.some((x) => x.relationship === 'lead_organisation' && !x.removed_at) ? '' : html`<button type="button" class="btn" data-rel="lead_organisation">The consortium lead</button>`}<button type="button" class="btn secondary" data-rel="delivery_partner">A delivery partner</button></span></div>`;
    if (waiting.length) return waiting.map((w) => (w.left ? html`<div class="p-next"><span><strong>${w.left} of ${w.total} lines still to check.</strong> Then they can be sent to ${o.name}.</span><a class="btn" href="${go(`targets/run/${w.id}`)}">Check them</a></div>`
      : html`<div class="p-next"><span><strong>All ${w.total} lines are accepted.</strong> They go live, and ${o.name} is asked to confirm, when you send them.</span><span class="btns"><button type="button" class="btn" data-send-run="${w.id}">Send to ${o.name}</button><a class="btn secondary" href="${go(`targets/run/${w.id}`)}">Look again</a></span></div>`));
    if (!s || !unconfirmed) return '';
    if (!s.admins) return html`<div class="p-next"><span><strong>${s.invited ? `${o.name} has been invited but hasn't joined yet.` : `${o.name} hasn't been invited yet.`}</strong> They're emailed these targets to confirm as soon as they join.</span><a class="btn" href="${go(`team/invite/${id}`)}">${s.invited ? 'Invite again' : `Invite ${o.name}`}</a></div>`;
    return html`<div class="p-next"><span><strong>Waiting for ${o.name} to confirm.</strong> If you've changed something, or want to remind them, send the targets again.</span><button type="button" class="btn" id="resend">Email them to confirm</button></div>`;
  };

  render(el, html`${ctx.seesAll ? html`<p class="small" style="margin-bottom:10px"><a href="${go('partner')}">← Partners</a></p>` : ''}
    <div class="page-head"><div class="org-head"><span class="avatar-sm p-face" aria-hidden="true">${initials(o.name)}</span><div><span class="eyebrow">${mine ? 'My organisation' : 'Partner'}</span><h1>${o.name}</h1>
      ${targets.length ? html`<p style="margin-top:8px">${unconfirmed ? pill('amber', 'Targets not confirmed yet') : pill('green', 'Targets confirmed')}</p>` : ''}</div></div>
      ${mine && (allowed('returns', ctx) || allowed('progress', ctx)) ? html`<div class="btns"><a class="btn" href="${go(allowed('returns', ctx) ? 'returns' : 'progress')}">Send in our figures</a></div>` : ''}</div>
    <div id="p-reading">${reading.length ? readingPanel(`Reading ${o.name}'s sheet…`, reading[0].created_at) : ''}</div>
    ${next()}
    ${ctx.seesAll ? queriesPanel(ctx, more.queries.filter((q) => q.organisation_id === id)) : ''}
    ${canConfirm && unconfirmed ? partnerConfirm(ctx, unconfirmed) : ''}${canConfirm && alloc.some((r) => !r.confirmed_by_partner_at) && allowed('budget', ctx) ? html`<p class="small" style="margin:-8px 0 20px">This includes your budget. <a href="${go('budget')}">Check your budget</a> before you confirm.</p>` : ''}${canConfirm ? myQueries(own) : ''}

    <section class="panel g-panel" id="p-targets"></section>
    <div id="p-voice"></div>

    <div class="p-two">
      <section class="panel"><header><h2>Key contacts</h2>${ctx.manages ? html`<button type="button" class="btn secondary small" id="contact">${o.contact_name ? 'Edit' : 'Add'}</button>` : profile?.can_edit ? html`<a class="btn secondary small" href="${go('profile')}">Edit</a>` : ''}</header>
        ${contacts.length ? html`<ul class="pl">${contacts.map((x) => html`<li><span class="pl-main"><strong>${x.name}</strong><span class="small muted">${[x.label, x.role].filter(Boolean).join(' · ')}</span>
          ${x.email ? html`<a class="small" href="mailto:${x.email}">${x.email}</a>` : ''}</span></li>`)}</ul>` : html`<p class="empty">No contacts yet.</p>`}</section>
      <section class="panel"><header><h2>Risks</h2>${reg && (reg.editable || reg.can_raise) ? html`<button type="button" class="btn secondary small" id="add-risk">Add a risk</button>` : ''}</header>
        ${risks.length ? html`<ul class="pl">${risks.slice(0, 5).map((r) => html`<li><span class="pl-main"><strong>${r.title}</strong><span class="small muted">${r.ref}${r.review_status === 'awaiting_review' ? ' · awaiting review' : ''}</span></span>${r.band ? pill(bandTone(r), r.band) : ''}</li>`)}</ul>
          ${risks.length > 5 && !allowed('risks', ctx) ? html`<details><summary class="small">The other ${risks.length - 5}</summary><ul class="pl">${risks.slice(5).map((r) => html`<li><span class="pl-main"><strong>${r.title}</strong></span></li>`)}</ul></details>` : ''}` : html`<p class="empty">No risks for ${mine ? 'your organisation' : o.name}.</p>`}
        ${allowed('risks', ctx) ? html`<p class="small"><a href="${go('risks')}">See the whole risk register</a></p>` : ''}</section>
    </div>

    ${profile?.documents && profile.full ? html`<section class="panel" style="margin-top:20px"><header><h2>Compliance documents</h2>${required.length ? html`<span class="small muted">${have} of ${required.length} in place</span>` : ''}</header>
      ${required.length ? html`<ul class="lw-list ticks">${required.map((d) => docRow({ ...d, required: false }, profile))}</ul>`
        : html`<p class="small muted">${ctx.manages ? html`You haven't chosen which documents partners must provide. <a href="${go('compliance')}">Tick the ones you need</a>.` : 'Nothing has been asked for yet. You can still upload below.'}</p>`}
      ${others.length ? html`<details style="margin-top:12px"><summary class="small">${required.length ? 'Other documents' : 'Documents that can be uploaded'} (${others.filter((d) => d.current).length} uploaded)</summary><ul class="lw-list">${others.map((d) => docRow(d, profile))}</ul></details>` : ''}</section>` : ''}

    ${ctx.seesAll || latest.length ? html`<section class="panel" style="margin-top:20px"><header><h2>Targets sheets and agreements</h2>${ctx.manages ? html`<button type="button" class="btn secondary small" id="add-doc">Upload</button>` : ''}</header>
      ${latest.length ? html`<ul class="pl">${latest.map((f) => html`<li><span class="pl-main"><strong>${f.title.startsWith(`${o.name}: `) ? f.title.slice(o.name.length + 2) : f.title}</strong><span class="small muted">${fmtDate(f.created_at)}${f.version > 1 ? ` · version ${f.version}` : ''}</span></span>
        ${f.storage_path ? html`<button type="button" class="btn secondary small" data-file="${f.storage_path}">Open</button>` : ''}</li>`)}</ul>` : html`<p class="empty">None yet.</p>`}</section>` : ''}`);

  // ------------------------------------------------------------- targets
  const box = $('#p-targets', el);
  let period = periodNow(targets);
  const drawTargets = () => {
    const here = inPeriod(targets, period);
    const t = tally(here);
    const suggest = canConfirm && unconfirmed;
    const btn = (k) => (ctx.manages ? html`<button type="button" class="btn secondary small" data-target="${k.id}">Edit</button>` : suggest ? html`<button type="button" class="btn secondary small" data-target="${k.id}">Suggest a change</button>` : '');
    render(box, html`<header><div><h2>Targets</h2>${here.length ? html`<p class="small muted">${t.none === here.length ? `${here.length} for ${periodLabel(period).toLowerCase()}, nothing reported yet` : `${t.green} of ${here.length} on track`}</p>` : ''}</div>${targets.length ? periodPicker(periodsOf(targets), period) : ''}</header>
      ${here.length ? html`<ul class="g-bars">${here.map((k) => targetBar(k, btn(k)))}</ul>` : html`<p class="empty">${waiting.length ? 'They show here once you send them.' : `No targets for ${o.name} yet.`}</p>`}
      ${linked.length ? html`<details><summary class="small">Consortium targets ${mine ? 'we help' : `${o.name} helps`} deliver (${inPeriod(linked, period).length})</summary><ul class="g-bars">${inPeriod(linked, period).map((k) => targetBar(k))}</ul></details>` : ''}`);
    $$('[data-period]', box).forEach((b) => b.addEventListener('click', () => { period = b.dataset.period; drawTargets(); }));
    $$('[data-target]', box).forEach((b) => b.addEventListener('click', () => editTarget(targets.find((k) => k.id === b.dataset.target))));
  };
  // Grow4mation changes a target; a partner says what it should be.
  const editTarget = (k) => {
    const d = openDrawer(ctx.manages ? 'Edit target' : 'Suggest a change', html`<form class="form" id="tf"><p class="small muted">${periodLabel(period)}</p>
      <label class="f">What it says<textarea name="label" rows="3" required maxlength="500" ${ctx.manages ? '' : 'readonly'}>${k.label}</textarea></label>
      <label class="f">${ctx.manages ? 'Target' : `It says ${k.target}. What should it be?`}<input type="number" name="target" min="0" step="any" required value="${k.target}"></label>
      ${ctx.manages ? html`<p class="small muted">${o.name} will need to confirm the new figure. The old one is kept in the history.</p>` : html`<label class="f">Why<input name="why" maxlength="500" placeholder="For example, our agreement says…"></label>`}
      <div class="btns"><button class="btn">${ctx.manages ? 'Save' : 'Send'}</button></div></form>`);
    $('#tf', d).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => {
      const f = formData(e.target);
      if (ctx.manages) must(await db.rpc('revise_commitment', { p_commitment: k.id, p_label: f.label, p_target: Number(f.target) }));
      else must(await db.rpc('raise_target_query', { p_consortium: c.id, p_message: `${periodLabel(period)}, "${k.label}": should be ${f.target}, not ${k.target}.${f.why ? ` ${f.why}` : ''}` }));
      d.close(); toast(ctx.manages ? `Saved. Email ${o.name} to confirm when you've finished editing.` : 'Sent to Grow4mation and the consortium lead.'); again();
    }); });
  };
  drawTargets();
  // Drawn when it arrives, so the page never waits for it.
  loadVoice(ctx).then((v) => drawVoice(ctx, $('#p-voice', el), v, { org: id, name: o.name }));

  // ------------------------------------------------------------- the rest
  bindQueries(el, again);
  bindPartnerConfirm(ctx, el, again);
  if (profile?.documents && profile.full) bindDocs(el, profile, again);
  watchReading(reading.map((r) => r.id), el, again);
  $$('[data-file]', el).forEach((b) => b.addEventListener('click', () => openFile(b, 'documents', b.dataset.file)));
  $$('[data-send-run]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => { await sendSheet(ctx, b.dataset.sendRun, [id]); again(); })));
  $$('[data-rel]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => {
    must(await db.rpc('set_relationship', { p_org: id, p_relationship: b.dataset.rel }));
    toast(`${o.name} is now ${b.dataset.rel === 'delivery_partner' ? 'a delivery partner' : 'the consortium lead'}.`); await ctx.reload();
  })));
  $('#resend', el)?.addEventListener('click', (e) => act(e.currentTarget, async () => {
    const n = must(await db.rpc('send_targets_to_partner', { p_consortium: c.id, p_org: id }));
    toast(`Sent to ${n} ${n === 1 ? 'person' : 'people'} at ${o.name}. The email arrives within ten minutes.`);
  }));
  $('#add-risk', el)?.addEventListener('click', (e) => act(e.currentTarget, () => openRiskForm(ctx, reg, again, id)));
  $('#contact', el)?.addEventListener('click', () => {
    const d = openDrawer('Key contact', html`<form class="form" id="cf"><label class="f">Name<input name="contact_name" required maxlength="200" value="${o.contact_name || ''}"></label>
      <label class="f">Work email<input type="email" name="contact_email" value="${o.contact_email || ''}"></label><p class="small muted">This doesn't give them access. Invite them to do that.</p><div class="btns"><button class="btn">Save</button></div></form>`);
    $('#cf', d).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => {
      const f = formData(e.target);
      must(await db.from('organisations').update({ contact_name: f.contact_name, contact_email: f.contact_email || null }).eq('id', id));
      Object.assign(o, { contact_name: f.contact_name, contact_email: f.contact_email || null });
      d.close(); toast('Saved.'); again();
    }); });
  });
  $('#add-doc', el)?.addEventListener('click', () => {
    const sheets = latest.filter((f) => f.kind === 'monitoring_framework');
    const d = openDrawer(`Upload for ${o.name}`, html`<form class="form" id="uf"><label class="f">What is it?<select name="kind"><option value="monitoring_framework">Targets sheet (we read the targets from it)</option><option value="partner_schedule">Partner agreement</option><option value="other">Something else</option></select></label>
      ${sheets.length ? html`<label class="f" id="uf-prev">Is it a new version of an earlier sheet?<select name="prev"><option value="">No, it's a separate sheet</option>${sheets.map((f) => html`<option value="${f.id}">Yes, it replaces ${f.title}</option>`)}</select></label>` : ''}
      <label class="f">File<span class="hint">PDF, Word or Excel. Don't include young people's names or details.</span><input type="file" name="file" required accept="${ACCEPT}"></label>
      <p class="small muted">A targets sheet or agreement can be opened by ${o.name}'s admin and finance people. Other partners never see it.</p><div class="btns"><button class="btn">Upload</button></div></form>`);
    const f = $('#uf', d);
    f.elements.kind.addEventListener('change', () => { const x = $('#uf-prev', d); if (x) x.hidden = f.elements.kind.value !== 'monitoring_framework'; });
    f.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => {
      const file = f.elements.file.files[0]; const kind = f.elements.kind.value;
      if (kind === 'monitoring_framework') {
        const prev = sheets.find((x) => x.id === f.elements.prev?.value);
        const send = uploadSheet(ctx, file, id, prev);
        d.close(); render($('#p-reading', el), readingPanel(`Reading ${o.name}'s sheet…`, null)); $('#p-reading', el).scrollIntoView({ block: 'center', behavior: 'smooth' });
        try { await send; } finally { await again(); }
        return;
      }
      const path = await uploadFile('documents', `${c.id}/shared`, file);
      must(await db.from('documents').insert({ consortium_id: c.id, organisation_id: id, kind, title: file.name.replace(/\.[^.]+$/, '').slice(0, 200), storage_path: path, file_name: file.name, mime_type: file.type || null, uploaded_by: ctx.user.id }));
      d.close(); toast('Uploaded.'); again();
    }); });
  });
}
