// Home (no sidebar): a greeting and the applications the person can open:
// Athlete Lab, Consortium and Bids. Nothing from inside them shows here but
// a count. Consortium and Bids each have their own page: a button to start
// one (Grow4mation staff), a card for each the person can open, and what's
// waiting for them. Live consortia show the month of the programme, the next
// deadline, open tasks for me, the progress score and a status; bids show
// the deadline, readiness and items waiting for me. Search; demo workspaces
// can be hidden. Programme figures stay inside each workspace. A project's
// consortium lead (or Grow4mation staff) can archive it, or delete it after
// typing its name.
import { db, html, raw, render, $, $$, must, act, toast, icon, pill, duePill, statusPill, emptyState, openDrawer, fmtMonth, fmtDate, daysUntil, segControl, bindSegments, sectionGroup, ROLE_LABEL } from '../lib.js';
import { ring } from './profile.js';
import { adminCall } from './team.js';
import { runner, lanes, jump } from './brand-art.js';
import { scoreBand } from '../calc.js';
import { ukToday } from '../work.js';

const MODULE = {
  bids: { label: 'Bids', icon: 'bids', mod: 'bids' },
  returns: { label: 'Returns', icon: 'returns', mod: 'compliance' },
  finance: { label: 'Targets and budget', icon: 'finance', mod: 'finance' },
  risks: { label: 'Risks', icon: 'safeguarding', mod: 'compliance' },
};
const KEY = 'portal-home';
const remember = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify({ ...remember(), ...v })); } catch { /* per-device convenience only */ } };

const status = (w) => {
  if (w.tab === 'closed') return w.archived ? pill('grey', 'Archived') : statusPill(w.stage);
  if (w.stage === 'live') return { not_started: pill('grey', 'Not started'), on_track: pill('green', 'On track', 'approved'), concern: pill('amber', 'Some concern'), behind: pill('red', 'Behind', 'overdue') }[scoreBand(w.score)];
  return w.stage === 'submitted' ? pill('blue', 'Submitted', 'submitted') : pill('blue', 'In progress');
};
const countdown = (d) => { const n = daysUntil(d); return n == null ? '' : n < 0 ? pill('red', `${-n} day${n === -1 ? '' : 's'} ago`) : n === 0 ? pill('red', 'Today') : pill(n <= 7 ? 'amber' : 'grey', `${n} day${n === 1 ? '' : 's'} left`); };

const liveCard = (w) => html`<a class="ws-card" href="#/c/${w.id}">
  <div class="ws-card-head"><div><h3>${w.name}</h3><p class="small muted">${[w.funder, w.programme].filter(Boolean).join(' · ') || 'Consortium'}</p></div>
    ${w.score != null ? html`<span class="ws-ring" title="Progress score">${ring(w.score, 72)}</span>` : ''}</div>
  <dl class="ws-facts"><div><dt>Month</dt><dd>${w.month ? `${w.month} of ${w.months}` : '–'}</dd></div>
    <div><dt>Next deadline</dt><dd>${w.next_deadline ? html`${fmtDate(w.next_deadline.date)}<span class="small muted"> ${w.next_deadline.label}</span>` : '–'}</dd></div>
    <div><dt>Open tasks for you</dt><dd>${w.open_tasks || 0}</dd></div></dl>
  ${w.month && w.months ? html`<span class="ws-run" aria-hidden="true"><i style="width:${Math.min(100, Math.round(w.month / w.months * 100))}%"></i></span>` : ''}
  <p class="ws-pills">${status(w)}${w.is_demo ? pill('grey', 'Demo') : ''}${w.role ? html`<span class="small muted">${ROLE_LABEL[w.role] || w.role}${w.organisation ? ` · ${w.organisation}` : ''}</span>` : ''}</p></a>`;
const bidCard = (w) => html`<a class="ws-card" href="#/c/${w.id}">
  <div class="ws-card-head"><div><h3>${w.name}</h3><p class="small muted">${w.funder || 'Bid'}</p></div>
    ${w.readiness != null ? html`<span class="ws-ring" title="Mandatory items approved">${ring(w.readiness, 72)}</span>` : ''}</div>
  <dl class="ws-facts"><div><dt>Deadline</dt><dd>${w.deadline ? html`${fmtDate(w.deadline)} ${countdown(w.deadline)}` : '–'}</dd></div>
    <div><dt>Readiness</dt><dd>${w.readiness == null ? 'No required items yet' : `${w.readiness}% of required items approved`}</dd></div>
    <div><dt>Waiting for you</dt><dd>${w.awaiting_me || 0}</dd></div></dl>
  <p class="ws-pills">${status(w)}${w.is_demo ? pill('grey', 'Demo') : ''}${w.role ? html`<span class="small muted">${ROLE_LABEL[w.role] || w.role}${w.organisation ? ` · ${w.organisation}` : ''}</span>` : ''}</p></a>`;
const closedCard = (w) => html`<a class="ws-card" href="#/c/${w.id}"><div class="ws-card-head"><div><h3>${w.name}</h3><p class="small muted">${w.funder || ''}</p></div></div>
  <p class="ws-pills">${status(w)}${w.is_demo ? pill('grey', 'Demo') : ''}</p></a>`;

// Home's applications. A bid that is won becomes a consortium and moves across.
const isBid = (w) => ['bid', 'submitted', 'lost'].includes(w.stage);
const APPS = {
  consortium: { title: 'Consortium', icon: 'governance', art: lanes, href: '#/consortium', about: 'Funded programmes: partners, targets, returns, budgets and documents.', tab: 'live', tabName: 'Live', mine: (w) => !isBid(w), card: liveCard, kinds: ['returns', 'finance', 'risks'],
    count: (n) => (n ? `${n} live` : 'None live yet'), unit: 'live', due: (w) => w.next_deadline, none: 'No live consortia',
    start: ['#/new/consortium', 'Set up a consortium', 'From a won bid or from scratch: partners, documents, targets, then publish the Summary.'] },
  bids: { title: 'Bids', icon: 'bids', art: jump, href: '#/bids', about: 'Funding applications: deadlines, the form, documents and partners.', tab: 'bids', tabName: 'In progress', mine: isBid, card: bidCard, kinds: ['bids'],
    count: (n) => (n ? `${n} in progress` : 'None in progress'), unit: 'in progress', due: (w) => w.deadline && { date: w.deadline, label: 'Bid deadline' }, none: 'No bids in progress',
    start: ['#/new/bid', 'Start a bid', 'Funder profile, deadline, the application form and guidance, then invite partners.'] },
};
/** The applications someone can open: Athlete Lab once they are in it, the others once they are invited (or if they set them up). */
export const appsFor = (h, work) => [...(work ? ['lab'] : []), ...Object.keys(APPS).filter((k) => h.can_create || h.workspaces.some(APPS[k].mine))];

/** Home: the applications this person can open, and nothing from inside them but a count. */
export default async function home(main, state) {
  const h = must(await db.rpc('platform_home'));
  const apps = appsFor(h, state.work);
  if (apps.length === 1) { location.replace(apps[0] === 'lab' ? '#/work' : APPS[apps[0]].href); return; }
  const first = (state.profile.full_name || '').split(' ')[0];
  const hour = new Date().getHours();
  const tile = (k, a, count) => html`<a class="app-tile is-${k}" href="${a.href}">${a.art}
    <span class="app-words"><strong>${a.title}</strong><span>${a.about}</span></span>
    <span class="app-foot"><span>${count}</span><span data-wait="${k}"></span></span></a>`;
  render(main, html`
    <div class="land"><div class="home-head"><h1>${hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}${first ? html`, <span class="grad">${first}</span>` : ''}</h1>
      ${apps.length ? html`<p class="muted">Where would you like to go?</p>` : ''}</div>
    ${apps.length ? html`<div class="app-tiles has-${apps.length}">${apps.map((k) => (k === 'lab' ? tile(k, { title: 'Athlete Lab', art: runner, href: '#/work', about: 'Your tasks, routines, goals and performance.' }, 'Your day')
      : tile(k, APPS[k], APPS[k].count(h.workspaces.filter((w) => w.tab === APPS[k].tab && (!w.is_demo || h.workspaces.every((x) => x.is_demo))).length))))}</div>`
      : html`<section class="panel">${emptyState('partners', 'You\'re not part of a bid or consortium yet. Your consortium lead sends you an invitation.')}</section>`}</div>`);
  // How much is waiting in each. The page doesn't wait for it, or fail without it.
  const show = (k, n) => { const el = $(`[data-wait="${k}"]`, main); if (el && n) render(el, pill('amber', `${n} waiting for you`)); };
  if (h.workspaces.length) waitingFor(state, h.workspaces).then((t) => Object.keys(APPS).forEach((k) => show(k, APPS[k].kinds.reduce((n, m) => n + t[m].length, 0)))).catch(() => {});
  if (state.work) db.from('work_tasks').select('id', { count: 'exact', head: true }).eq('owner_id', state.user.id).in('status', ['todo', 'in_progress', 'blocked']).lte('due_date', ukToday()).then(({ count }) => show('lab', count), () => {});
}

/** Inside Consortium or Bids: start one, then a card for each, then what's waiting. */
export async function projects(main, state, kind) {
  const h = must(await db.rpc('platform_home'));
  const a = APPS[kind];
  const all = h.workspaces.filter(a.mine);
  const realExists = all.some((w) => !w.is_demo);
  const pref = remember(), key = `tab-${kind}`;
  const now = all.filter((w) => w.tab === a.tab).length;
  const again = () => projects(main, state, kind);
  // The stage counts real projects (demo ones only if there are no others) and names the nearest deadline still to come.
  const counted = all.filter((w) => w.tab === a.tab && (!w.is_demo || !realExists));
  const next = counted.map((w) => ({ w, due: a.due(w) })).filter((x) => x.due && daysUntil(x.due.date) >= 0).sort((x, y) => x.due.date.localeCompare(y.due.date))[0];
  render(main, html`<div class="pj">
    ${appsFor(h, state.work).length > 1 ? html`<p class="small app-back"><a href="#/">← Home</a></p>` : ''}
    <section class="wh-hero pj-hero ${$('.pj-hero', main) ? '' : 'is-new'}">${a.art}
      <div class="wh-words"><h1>${a.title}</h1><p class="wh-say">${a.about}</p>
        ${h.can_create ? html`<div class="btns"><a class="btn" href="${a.start[0]}">${a.start[1]}</a></div><p class="pj-start">${a.start[2]}</p>` : ''}</div>
      ${all.length ? html`<div class="wh-figs"><p class="wh-fig"><b>${counted.length}</b><span>${a.unit}</span></p><p class="wh-fig"><b id="pj-wait">–</b><span>waiting for you</span></p></div>
        ${next ? html`<a class="wh-next" href="#/c/${next.w.id}"><span>${next.due.label}, ${fmtDate(next.due.date)}</span><b>${next.w.name}</b></a>` : ''}` : ''}</section>
    ${all.length ? html`<div class="home-tools">${segControl('htab', [[a.tab, `${a.tabName} (${now})`], ['closed', `Closed and archived (${all.length - now})`]], pref[key] === 'closed' ? 'closed' : a.tab)}
        <input type="search" id="ws-q" placeholder="Search by name" aria-label="Search by name">
        ${all.some((w) => w.is_demo) ? html`<label class="check small"><input type="checkbox" id="ws-demo" ${(pref.demo ?? !realExists) ? 'checked' : ''}> Show demo workspaces</label>` : ''}</div>
      <div id="ws-list"></div>`
      : h.can_create ? html`<p class="muted" style="margin-top:16px">${kind === 'bids' ? 'Start with a bid you\'re going for.' : 'Start with a consortium that\'s already funded.'} You can add partners, documents and targets as you go.</p>`
        : html`<section class="panel">${emptyState('partners', `You're not part of a ${kind === 'bids' ? 'bid' : 'consortium'} yet. Your consortium lead sends you an invitation.`)}</section>`}
    <div id="waiting"></div></div>`);

  const list = $('#ws-list', main);
  const paint = () => {
    if (!list) return;
    const tab = $('[data-seg-for="htab"] [aria-pressed="true"]', main)?.dataset.seg || a.tab;
    const q = ($('#ws-q', main)?.value || '').trim().toLowerCase();
    const demo = $('#ws-demo', main)?.checked ?? true;
    const ws = all.filter((w) => w.tab === tab && (demo || !w.is_demo) && (!q || w.name.toLowerCase().includes(q)));
    const card = tab === 'closed' ? closedCard : a.card;
    render(list, ws.length ? html`<div class="ws-grid ${ws.length === 1 ? 'is-one' : ''}">${ws.map((w) => html`<div class="ws-card-wrap ${w.can_delete ? 'can-manage' : ''}">${card(w)}
      ${w.can_delete ? html`<button type="button" class="ws-manage" data-manage="${w.id}" aria-label="Archive or delete ${w.name}" title="Archive or delete">${raw(icon('more', 18))}</button>` : ''}</div>`)}</div>`
      : html`<p class="muted" style="margin-top:12px">${q ? 'Nothing matches that name.' : tab === 'closed' ? 'Nothing closed or archived.' : `${a.none}${demo ? '' : ' (demo workspaces are hidden)'}.`}</p>`);
    $$('[data-manage]', list).forEach((b) => b.addEventListener('click', () => act(b, () => manage(all.find((w) => w.id === b.dataset.manage), again, !!state.profile.is_platform_owner, a.href))));
  };
  bindSegments(main);
  $$('[data-seg-for="htab"] [data-seg]', main).forEach((b) => b.addEventListener('click', () => { save({ [key]: b.dataset.seg }); paint(); }));
  $('#ws-q', main)?.addEventListener('input', paint);
  $('#ws-demo', main)?.addEventListener('change', (e) => { save({ demo: e.target.checked }); paint(); });
  paint();
  const tasks = await waitingFor(state, h.workspaces);
  const groups = a.kinds.filter((k) => tasks[k].length).map((k) => [k, tasks[k]]);
  // Bids count every item, as their cards do; the list below holds the ones due soon.
  if ($('#pj-wait', main)) render($('#pj-wait', main), html`${kind === 'bids' ? counted.reduce((n, w) => n + (w.awaiting_me || 0), 0) : groups.reduce((n, [, t]) => n + t.length, 0)}`);
  if (!groups.length) return;
  render($('#waiting', main), html`<div class="section"><h2>Waiting for you</h2>${groups.map(([k, t], i) => sectionGroup({ title: MODULE[k].label, meta: `${t.length}`, open: i === 0,
    body: html`<ul class="tasks">${t.map((x) => html`<li><a href="${x.href}"><span><strong>${x.title}</strong><span class="small muted">${x.where}</span></span>${x.pill}</a></li>`)}</ul>` }))}</div>`);
}

// What's waiting for this person across their workspaces, grouped by module.
async function waitingFor(state, all) {
  const name = (id) => all.find((c) => c.id === id)?.name || '';
  const myOrgs = state.memberships.map((m) => m.organisation_id).filter(Boolean);
  const staff = !!state.profile.is_platform_admin;
  const leads = staff ? all.filter((w) => w.tab === 'live').map((w) => w.id) : state.memberships.filter((m) => m.role === 'lead').map((m) => m.consortium_id);
  const confirmers = state.memberships.filter((m) => m.role === 'partner_manager').map((m) => m.organisation_id);
  const soon = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
  const [items, myReturns, toReview, toConfirm] = await Promise.all([
    myOrgs.length ? db.from('bid_items').select('id, consortium_id, name, due_on, status, consortia(name, stage)')
      .in('organisation_id', myOrgs).in('status', ['requested', 'returned']).lte('due_on', soon).order('due_on').then(must) : [],
    myOrgs.length ? db.from('returns').select('id, consortium_id, period_month, status').in('organisation_id', myOrgs).in('status', ['draft', 'changes_requested']).then(must) : [],
    leads.length ? db.from('returns').select('id, consortium_id, organisation_id, period_month, organisations(name)').in('consortium_id', leads).eq('status', 'submitted').then(must) : [],
    confirmers.length ? db.from('allocations').select('consortium_id').in('organisation_id', confirmers).is('confirmed_by_partner_at', null).is('superseded_by', null).is('retired_at', null).then(must) : [],
  ]);
  const riskSets = await Promise.all(all.filter((c) => c.tab === 'live' && (staff || (c.role && c.role !== 'associate'))).map((c) => db.rpc('risk_reminders', { p_consortium: c.id }).then(({ data }) => ({ c, r: data || {} }))));
  return {
    bids: items.filter((t) => t.consortia?.stage === 'bid').map((t) => ({ href: `#/c/${t.consortium_id}/bid/${t.id}`, title: t.name, where: t.consortia?.name, pill: duePill(t.due_on) || statusPill(t.status) })),
    returns: [
      ...myReturns.map((r) => ({ href: `#/c/${r.consortium_id}/returns/${r.id}`, title: `${fmtMonth(r.period_month)} return`, where: name(r.consortium_id), pill: statusPill(r.status) })),
      ...toReview.map((r) => ({ href: `#/c/${r.consortium_id}/returns/${r.id}`, title: `Review ${r.organisations?.name}'s ${fmtMonth(r.period_month)} return`, where: name(r.consortium_id), pill: statusPill('submitted') })),
    ],
    finance: [...new Set(toConfirm.map((a) => a.consortium_id))].map((id) => ({ href: `#/c/${id}/partner`, title: 'Confirm your budget', where: name(id), pill: pill('amber', 'Waiting for you', 'due') })),
    risks: riskSets.flatMap(({ c, r }) => [
      ...(r.actions || []).map((a) => ({ href: `#/c/${c.id}/risks`, title: `${a.risk_ref}: ${a.description}`, where: c.name, pill: duePill(a.due_date) })),
      ...(r.review_due && daysUntil(r.review_due) <= 14 ? [{ href: `#/c/${c.id}/risks`, title: 'Review the risk register', where: c.name, pill: duePill(r.review_due) }] : []),
      ...(r.into_top_band || []).map((x) => ({ href: `#/c/${c.id}/risks`, title: `${x.risk_ref} moved into the highest band`, where: c.name, pill: pill('red', 'Rescored', 'overdue') })),
      ...(r.proposals ? [{ href: `#/c/${c.id}/risks`, title: `${r.proposals} risk proposal${r.proposals === 1 ? '' : 's'} to review`, where: c.name, pill: pill('blue', 'Waiting for you', 'submitted') }] : []),
    ]),
  };
}

// Archive (reversible) or delete (for good) a project. Deleting shows what
// goes, then asks "are you sure" with the project's name typed in. Deleting
// for good is for the project's consortium lead or an owner; staff admins
// can archive (the database enforces this too).
async function manage(w, again, owner = false, back = '#/') {
  const mayDelete = owner || w.role === 'lead';
  const p = must(await db.rpc('workspace_delete_preview', { p_consortium: w.id }));
  const k = p.counts;
  const what = [[k.organisations, 'organisation'], [k.people, 'person\'s access', 'people\'s access'], [k.targets, 'target'], [k.returns, 'monthly return'], [k.weekly, 'week of figures', 'weeks of figures'],
    [k.documents, 'document'], [k.risks, 'risk'], [k.bid_items, 'bid checklist item'], [k.tasks, 'Lead Workspace task']]
    .filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many || `${one}s`}`);
  const d = openDrawer(p.name, html`
    <section><h3 class="small-head">${p.archived ? 'Restore' : 'Archive'}</h3>
      <p class="small muted">${p.archived ? 'Moves it back from Closed and archived.' : 'Moves it to Closed and archived. Nothing is deleted, and you can restore it any time.'}</p>
      <div class="btns"><button type="button" class="btn secondary" id="arch">${p.archived ? 'Restore it' : 'Archive it'}</button></div></section>
    ${mayDelete ? '' : html`<section style="margin-top:24px"><h3 class="small-head">Delete permanently</h3>
      <p class="small muted">Only an owner or the project's consortium lead can delete it for good.</p></section>`}
    ${mayDelete ? html`<section style="margin-top:24px"><h3 class="small-head">Delete permanently</h3>
      <p class="small">This deletes ${p.name} and everything in it${what.length ? `: ${what.join(', ')}` : ''}, and its uploaded files. Partners' own profiles and documents are kept, as they're shared with other projects.</p>
      <p class="small"><strong>It can't be undone.</strong></p>
      ${p.stage === 'live' && !p.is_demo ? html`<div class="banner warn small">This is a live consortium. If the programme has finished, archiving keeps its records for audit and the funder.</div>` : ''}
      <div id="del-step" style="margin-top:12px"><div class="btns"><button type="button" class="btn danger" id="del-1">Delete this project…</button></div></div></section>` : ''}`);
  $('#arch', d).addEventListener('click', (e) => act(e.currentTarget, async () => {
    must(await db.rpc('archive_workspace', { p_consortium: w.id, p_archive: !p.archived }));
    d.close(); toast(p.archived ? `${p.name} restored.` : `${p.name} archived. It's under Closed and archived.`); again();
  }));
  $('#del-1', d)?.addEventListener('click', () => {
    const step = $('#del-step', d);
    render(step, html`<div class="banner bad"><div><strong>Are you sure?</strong> ${p.name} and everything in it will be deleted for everyone, permanently.</div></div>
      <label class="f" style="margin-top:12px">Type <strong>${p.name}</strong> to confirm<input id="del-name" autocomplete="off" spellcheck="false"></label>
      <div class="btns"><button type="button" class="btn danger" id="del-2" disabled>Delete permanently</button><button type="button" class="btn secondary" id="del-no">Keep it</button></div>`);
    const input = $('#del-name', step); const go = $('#del-2', step);
    input.focus();
    input.addEventListener('input', () => { go.disabled = input.value.trim().toLowerCase() !== p.name.trim().toLowerCase(); });
    $('#del-no', step).addEventListener('click', () => d.close());
    go.addEventListener('click', () => act(go, async () => {
      const res = await adminCall({ action: 'delete_workspace', consortium_id: w.id, confirm: input.value });
      d.close();
      toast(res.files_left ? `${p.name} deleted. Some files couldn't be removed; Grow4mation staff have a record.` : `${p.name} deleted.`);
      // The person's list of workspaces has changed: start afresh.
      setTimeout(() => { location.hash = back; location.reload(); }, 900);
    }));
  });
}
