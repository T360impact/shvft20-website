// At a glance: the whole project on one simple screen, for everyone. Where
// we are in the programme, four big numbers, the main targets as progress
// bars, and each partner in one line. Figures come from consortium_progress() (counts only)
// and dashboard_extras().
import { db, html, render, must, fmtNum, fmtDate, fmtMonth, headline as shortLabel } from '../lib.js';
import { allowed } from '../nav.js';
import { percentOf } from '../calc.js';
import hub from './hub.js';
import { bindEditDetails } from './details.js';

const isPct = (k) => k.unit === '%' || k.measure === 'targeted_pct';
const fromReports = (p) => p.reported?.any && !p.totals.reached && !p.totals.sessions && !p.totals.attendances;
const figure = (p, k) => (fromReports(p) ? p.reported?.[k] : p.totals?.[k]);
const TONE = { green: 'On track', amber: 'Just under', red: 'Behind' };

export default async function glance(ctx, el) {
  const c = ctx.consortium;
  const mayConfirm = !ctx.seesAll && (ctx.role === 'partner_manager' || ctx.extraRoles.includes('org_admin'));
  const [p, x, mc, flags, mineLeft] = await Promise.all([
    db.rpc('consortium_progress', { p_consortium: c.id }).then(must),
    db.rpc('dashboard_extras', { p_consortium: c.id }).then(must),
    // Last month's additions; the page still works if this isn't available.
    db.rpc('month_change', { p_consortium: c.id }).then((r) => r.data || null, () => null),
    ctx.seesAll ? db.from('target_queries').select('organisation_id').eq('consortium_id', c.id).is('resolved_at', null).then((r) => r.data || [], () => []) : [],
    // A partner's own targets still to confirm.
    mayConfirm ? db.from('commitments').select('id').eq('organisation_id', ctx.orgId).is('superseded_by', null).is('retired_at', null).is('confirmed_by_partner_at', null).then((r) => (r.data || []).length, () => 0) : 0,
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const all = p.commitments || [];
  // This year's whole-programme targets; if none, the lifetime ones.
  const thisYear = all.filter((k) => !k.organisation_id && k.period === 'year' && k.year_start <= today && today < k.year_end);
  const main = (thisYear.length ? thisYear : all.filter((k) => !k.organisation_id && k.period === 'lifetime')).filter((k) => Number(k.target) > 0);
  const started = (k) => k.source && Number(k.actual) > 0;
  const onTrack = main.filter((k) => started(k) && k.rag === 'green').length;
  const reporting = main.filter(started).length;
  const shown = [...main].sort((a, b) => Number(started(b)) - Number(started(a)) || Number(a.kind === 'outcome') - Number(b.kind === 'outcome')).slice(0, 6);
  const t = x.timeline || {};
  const ret = x.returns || {};

  // Each partner: how many of its own targets are on track.
  const partners = ctx.orgs.filter((o) => ['delivery_partner', 'lead_organisation'].includes(o.relationship)).map((o) => {
    const mine = all.filter((k) => k.organisation_id === o.id || (k.links || []).includes(o.id));
    const live = mine.filter(started);
    return { o, n: mine.length, live: live.length, green: live.filter((k) => k.rag === 'green').length };
  }).filter((r) => r.n);

  // "+40 in November": from the same source as the total above it.
  const added = (k) => {
    if (!mc?.month) return '';
    const n = Number((fromReports(p) ? mc.reported : mc.weekly)?.[k] || 0);
    const month = new Date(`${mc.month}T12:00:00`).toLocaleDateString('en-GB', { month: 'long' });
    return n > 0 ? `+${fmtNum(n)} in ${month}` : `None added in ${month}`;
  };
  const big = (value, label, sub) => html`<div class="g-big"><span class="g-num">${value}</span><span class="g-lbl">${label}</span>${sub ? html`<span class="g-sub${String(sub).startsWith('+') ? ' up' : ''}">${sub}</span>` : ''}</div>`;
  const bar = (k) => {
    const s = Math.min(100, Math.round(percentOf(k.actual, k.target) || 0));
    const tone = started(k) ? k.rag || 'grey' : 'grey';
    return html`<li class="g-bar">
      <div class="g-bar-top"><span class="g-bar-name" title="${k.label}">${shortLabel(k.label, 10)}</span>
        <span class="g-bar-val">${started(k) ? html`<strong>${fmtNum(k.actual)}${isPct(k) ? '%' : ''}</strong> of ${fmtNum(k.target)}${isPct(k) ? '%' : ''}` : html`Target ${fmtNum(k.target)}${isPct(k) ? '%' : ''}`}</span></div>
      <span class="g-track"><span class="g-fill tone-${tone}" style="width:${s}%"></span></span>
      <span class="g-state small">${started(k) ? `${s}% of target` : 'Reporting starts soon'}<span class="g-word tone-${tone}">${started(k) ? TONE[k.rag] || 'Reported' : 'Not started'}</span></span></li>`;
  };

  // Needs you: what someone has to act on, most urgent first, each with one button.
  const go = (k) => `#/c/${c.id}/${k}`;
  const waitingSheets = Number(x.health?.extraction_to_review || 0);
  const needs = [
    ...(mineLeft ? [{ tone: 'amber', text: `Please check and confirm your ${mineLeft} target${mineLeft === 1 ? '' : 's'}`, btn: 'Check them', href: go('targets') }] : []),
    ...[...new Set(flags.map((f) => f.organisation_id))].map((o) => ({ tone: 'red', text: `${ctx.org(o)?.name || 'A partner'} says something isn't right with its targets`, btn: 'Open', href: go('targets') })),
    ...(waitingSheets && allowed('plan', ctx) ? [{ tone: 'blue', text: `${waitingSheets} targets sheet${waitingSheets === 1 ? ' is' : 's are'} waiting for you to check`, btn: 'Check', href: go('plan') }] : []),
    ...(x.returns_due || []).filter((r) => r.overdue).map((r) => ({ tone: 'red', text: `${r.organisation}: ${fmtMonth(r.period)} return is late`, btn: 'Open', href: go('returns') })),
    ...(ret.awaiting_review ? [{ tone: 'blue', text: `${ret.awaiting_review} monthly return${ret.awaiting_review === 1 ? ' is' : 's are'} waiting for your review`, btn: 'Review', href: go('returns') }] : []),
    ...(x.risk_actions?.overdue ? [{ tone: 'red', text: `${x.risk_actions.overdue} risk action${x.risk_actions.overdue === 1 ? ' is' : 's are'} overdue`, btn: 'Open', href: go('risks') }] : []),
    ...(x.returns_due || []).filter((r) => !r.overdue).map((r) => ({ tone: 'amber', text: `${r.organisation}: ${fmtMonth(r.period)} return due ${fmtDate(r.due_on)}`, btn: 'Open', href: go('returns') })),
    ...(x.compliance || []).map((d) => ({ tone: 'amber', text: `${d.organisation}: ${d.title} expires ${fmtDate(d.expires_on)}`, btn: 'Open', href: go('compliance') })),
  ];
  const moreHref = allowed('master', ctx) ? go('master') : go('returns');
  const share = reporting ? onTrack / reporting : null;
  const status = share === null ? 'Getting started' : share >= 0.75 ? 'On track' : share >= 0.5 ? 'Mostly on track' : 'Behind on some targets';
  const statusTone = share === null ? 'grey' : share >= 0.75 ? 'green' : share >= 0.5 ? 'amber' : 'red';
  const needLine = needs.length ? `${needs.length} thing${needs.length === 1 ? ' needs' : 's need'} you` : 'Nothing needs you today';

  render(el, html`
    <section class="g-hero">
      <span class="eyebrow">${['Dashboard', c.funder, c.programme].filter(Boolean).join(' · ')}</span><h1>${c.name}</h1>
      <p class="g-say"><span class="g-dot tone-${statusTone}"></span><strong>${status}.</strong> ${needLine}.</p>
      ${t.months ? html`<div class="g-clock"><strong>${t.month ? `Month ${t.month} of ${t.months}` : `Starts ${fmtDate(t.start)}`}</strong>
        <span class="g-track"><span class="g-fill tone-brand" style="width:${Math.min(100, (100 * (t.month || 0)) / t.months)}%"></span></span>
        <span class="small muted">${fmtDate(t.start)} to ${fmtDate(t.end)}</span></div>` : ''}
    </section>

    ${needs.length ? html`<section class="panel g-needs"><header><h2>Needs you</h2>${needs.length > 3 ? html`<a class="small" href="${moreHref}">See all ${needs.length}</a>` : ''}</header>
      <ul>${needs.slice(0, 3).map((n) => html`<li><span class="g-dot tone-${n.tone}"></span><span class="g-need-text">${n.text}</span><a class="btn secondary small" href="${n.href}">${n.btn}</a></li>`)}</ul></section>` : ''}

    <section class="g-bigs">
      ${big(fmtNum(figure(p, 'reached') || 0), 'Young people reached', added('reached') || 'Since the programme began')}
      ${big(fmtNum(figure(p, 'sessions') || 0), 'Sessions delivered', added('sessions') || 'Across every partner')}
      ${big(fmtNum(figure(p, 'attendances') || 0), 'Attendances', added('attendances') || 'Every visit counted once')}
      ${big(main.length ? `${onTrack} of ${main.length}` : '–', 'Targets on track', main.length && !reporting ? 'Reporting starts soon' : main.length ? 'This year' : '')}
    </section>

    <section class="panel g-panel"><header><h2>How we're doing</h2>${allowed('targets', ctx) ? html`<a class="small" href="#/c/${c.id}/targets">See every target</a>` : ''}</header>
      ${shown.length ? html`<ul class="g-bars">${shown.map(bar)}</ul>` : html`<p class="empty">The targets appear here once Grow4mation confirms the programme sheet.</p>`}
    </section>

    ${ret.due ? html`<p class="g-foot">${ret.on_time} of ${ret.due} monthly returns came in on time.</p>` : ''}
    <div id="g-summary"></div>`);
  // The summary (what the partnership is for, who does what, what we measure)
  // sits on the same page: no second click. Each partner shows its progress.
  const partnerLine = Object.fromEntries(partners.map((r) => [r.o.id,
    r.live ? `${r.green} of ${r.live} reported target${r.live === 1 ? '' : 's'} on track` : `${r.n} target${r.n === 1 ? '' : 's'} · reporting starts soon`]));
  bindEditDetails(ctx, el);
  const box = el.querySelector('#g-summary');
  if (box) await hub(ctx, box, [], { embedded: true, partnerLine });
}
