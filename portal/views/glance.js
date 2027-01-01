// At a glance: the whole project on one simple screen, for everyone. Where
// we are in the programme, four big numbers, the main targets as progress
// bars, and each partner in one line. Figures come from consortium_progress() (counts only)
// and dashboard_extras().
import { db, html, render, must, fmtNum, fmtDate, fmtMonth, isUs } from '../lib.js';
import { allowed } from '../nav.js';
import hub from './hub.js';
import { bindEditDetails } from './details.js';
import { targetBar, started, stateBar, periodNow, inPeriod } from './bars.js';
import { clearNames } from '../calc.js';
import { loadLines, partnerRows } from './partner.js';
import { loadVoice, drawVoice } from './voice.js';
import { lanes } from './brand-art.js';

const fromReports = (p) => p.reported?.any && !p.totals.reached && !p.totals.sessions && !p.totals.attendances;
const figure = (p, k) => (fromReports(p) ? p.reported?.[k] : p.totals?.[k]);

export default async function glance(ctx, el) {
  const c = ctx.consortium;
  const mayConfirm = !ctx.seesAll && (ctx.role === 'partner_manager' || ctx.extraRoles.includes('org_admin'));
  const [p, x, mc, mineLeft, voice] = await Promise.all([
    db.rpc('consortium_progress', { p_consortium: c.id }).then(must),
    db.rpc('dashboard_extras', { p_consortium: c.id }).then(must),
    // Last month's additions; the page still works if this isn't available.
    db.rpc('month_change', { p_consortium: c.id }).then((r) => r.data || null, () => null),
    // A partner's own targets still to confirm.
    mayConfirm ? db.from('commitments').select('id').eq('organisation_id', ctx.orgId).is('superseded_by', null).is('retired_at', null).is('confirmed_by_partner_at', null).then((r) => (r.data || []).length, () => 0) : 0,
    loadVoice(ctx),
  ]);
  const all = clearNames(p.commitments || []);
  const { lines, queries: flags, waiting } = await loadLines(ctx, all);
  // This year's targets (year 1 before it starts): the consortium's own, or every partner's if it has none.
  const now = inPeriod(all, periodNow(all)).filter((k) => Number(k.target) > 0);
  const whole = now.filter((k) => !k.organisation_id);
  const main = whole.length ? whole : now;
  const onTrack = main.filter((k) => started(k) && k.rag === 'green').length;
  const reporting = main.filter(started).length;
  const shown = [...whole].sort((a, b) => Number(started(b)) - Number(started(a)) || Number(a.kind === 'outcome') - Number(b.kind === 'outcome')).slice(0, 6);
  const t = x.timeline || {};
  const ret = x.returns || {};

  // "+40 in November": from the same source as the total above it.
  const added = (k) => {
    if (!mc?.month) return '';
    const n = Number((fromReports(p) ? mc.reported : mc.weekly)?.[k] || 0);
    const month = new Date(`${mc.month}T12:00:00`).toLocaleDateString('en-GB', { month: 'long' });
    return n > 0 ? `+${fmtNum(n)} in ${month}` : `None added in ${month}`;
  };
  const big = (value, label, sub) => html`<div class="g-big"><span class="g-num">${value}</span><span class="g-lbl">${label}</span>${sub ? html`<span class="g-sub${String(sub).startsWith('+') ? ' up' : ''}">${sub}</span>` : ''}</div>`;
  // Needs you: what someone has to act on, most urgent first, each with one button.
  const go = (k) => `#/c/${c.id}/${k}`;
  const nameOf = (w) => (w.orgs.length === 1 && ctx.org(w.orgs[0])?.name) || 'The whole programme';
  const needs = [
    ...(mineLeft ? [{ tone: 'amber', text: `Please check and confirm your ${mineLeft} target${mineLeft === 1 ? '' : 's'}`, btn: 'Check them', href: go('partner') }] : []),
    ...[...new Set(flags.map((f) => f.organisation_id))].map((o) => ({ tone: 'red', text: `${ctx.org(o)?.name || 'A partner'} says something isn't right with its targets`, btn: 'Open', href: go(`partner/${o}`) })),
    ...(ctx.manages ? ctx.orgs.filter((o) => o.relationship === 'shvft_team' && !o.removed_at && !isUs(ctx, o)).map((o) => ({ tone: 'red', text: `${o.name} has Grow4mation's access by mistake`, btn: 'Fix', href: go(`partner/${o.id}`) })) : []),
    ...waiting.map((w) => (w.left ? { tone: 'blue', text: `${nameOf(w)}: ${w.left} of ${w.total} lines to check`, btn: 'Check them', href: go(`targets/run/${w.id}`) }
      : { tone: 'amber', text: `${nameOf(w)}: all ${w.total} lines accepted, but not sent yet`, btn: 'Send', href: w.orgs.length === 1 && w.orgs[0] ? go(`partner/${w.orgs[0]}`) : go('plan') })),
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
    <section class="g-hero wh-hero in-stage ${el.querySelector('.in-stage') ? '' : 'is-new'}">${lanes}<div class="wh-words">
      <span class="eyebrow">${['Dashboard', c.funder, c.programme].filter(Boolean).join(' · ')}</span><h1>${c.name}</h1>
      <p class="g-say"><span class="g-dot tone-${statusTone}"></span><strong>${status}.</strong> ${needLine}.</p>
      ${t.months ? html`<div class="g-clock"><strong>${t.month ? `Month ${t.month} of ${t.months}` : `Starts ${fmtDate(t.start)}`}</strong>
        <span class="g-track"><span class="g-fill tone-brand" style="width:${Math.min(100, (100 * (t.month || 0)) / t.months)}%"></span></span>
        <span class="small muted">${fmtDate(t.start)} to ${fmtDate(t.end)}</span></div>` : ''}</div>
    </section>

    ${needs.length ? html`<section class="panel g-needs"><header><h2>Needs you</h2>${needs.length > 3 ? html`<a class="small" href="${moreHref}">See all ${needs.length}</a>` : ''}</header>
      <ul>${needs.slice(0, 3).map((n) => html`<li><span class="g-dot tone-${n.tone}"></span><span class="g-need-text">${n.text}</span><a class="btn secondary small" href="${n.href}">${n.btn}</a></li>`)}</ul></section>` : ''}

    <section class="g-bigs">
      ${big(fmtNum(figure(p, 'reached') || 0), 'Young people reached', added('reached') || 'Since the programme began')}
      ${big(fmtNum(figure(p, 'sessions') || 0), 'Sessions delivered', added('sessions') || 'Across every partner')}
      ${big(fmtNum(figure(p, 'attendances') || 0), 'Attendances', added('attendances') || 'Every visit counted once')}
      ${big(main.length ? `${onTrack} of ${main.length}` : '–', 'Targets on track', main.length && !reporting ? 'Reporting starts soon' : main.length ? 'This year' : '')}
    </section>

    <section class="panel g-panel"><header><h2>How we're doing</h2>${allowed('results', ctx) ? html`<a class="small" href="#/c/${c.id}/results">See the detail</a>` : ''}</header>
      ${shown.length ? html`<ul class="g-bars">${shown.map((k) => targetBar(k))}</ul>` : now.length ? html`<p class="small muted">${now.length} partner target${now.length === 1 ? '' : 's'} this year.${reporting ? '' : ' The bars fill in as partners send their figures.'}</p>` : html`<p class="empty">Targets appear here once a partner's sheet is confirmed.</p>`}
    </section>

    <div id="g-voice"></div>

    <section class="panel g-panel"><header><h2>Partners</h2>${ctx.seesAll ? html`<span class="small muted">Click one to see everything about it</span>` : ''}</header>
      ${ctx.seesAll ? partnerRows(ctx, lines, (l) => (l.n ? stateBar(inPeriod(l.own, periodNow(all))) : '')) : html`<ul class="pl">${ctx.orgs.filter((o) => lines[o.id]).map((o) => html`<li><span class="pl-main"><strong>${o.name}</strong></span>${o.id === ctx.orgId && allowed('partner', ctx) ? html`<a class="btn secondary small" href="${go('partner')}">Open our page</a>` : ''}</li>`)}</ul>`}</section>

    ${ret.due ? html`<p class="g-foot">${ret.on_time} of ${ret.due} monthly returns came in on time.</p>` : ''}
    <div id="g-summary"></div>
    ${ctx.seesAll ? html`<p class="g-more small">${allowed('master', ctx) ? html`<a href="${go('master')}">Everything to do</a>` : ''}${allowed('programme', ctx) ? html`<a href="${go('programme')}">Delivery and money by partner</a>` : ''}</p>` : ''}`);
  // The summary (what the partnership is for, who does what, what we measure)
  // sits on the same page: no second click.
  bindEditDetails(ctx, el);
  drawVoice(ctx, el.querySelector('#g-voice'), voice);
  const box = el.querySelector('#g-summary');
  if (box) await hub(ctx, box, [], { embedded: true });
}
