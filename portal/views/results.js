// Reporting: where we are, where we need to be, and the gaps. The whole
// consortium as one ring, its own targets as bars, then each partner.
import { db, html, render, $$, must, act, downloadCsv } from '../lib.js';
import { periodsOf, periodNow, inPeriod, periodLabel, periodPicker, stateRing, stateBar, targetBar, tally, stateOf, stateWord } from './bars.js';
import { clearNames } from '../calc.js';
import { loadVoice, drawVoice } from './voice.js';

export default async function results(ctx, el) {
  const c = ctx.consortium;
  const [p, voice] = await Promise.all([db.rpc('consortium_progress', { p_consortium: c.id }).then(must), loadVoice(ctx)]);
  const all = clearNames((p.commitments || []).filter((k) => Number(k.target) > 0));
  let period = periodNow(all);
  const draw = () => {
    const rows = inPeriod(all, period);
    const whole = rows.filter((k) => !k.organisation_id);
    const partners = ctx.orgs.map((o) => ({ o, own: rows.filter((k) => k.organisation_id === o.id) })).filter((x) => x.own.length);
    const t = tally(rows);
    const behind = t.red + t.amber;
    render(el, html`<div class="page-head"><div><span class="eyebrow">Reporting</span><h1>Where we are</h1>
        <p class="muted">${!rows.length ? 'Targets appear here once a partner\'s sheet is confirmed.' : t.none === rows.length ? 'Nothing has been reported yet. This fills in as partners send their figures.'
          : behind ? `${behind} target${behind === 1 ? ' is' : 's are'} short of where they should be by now.` : 'Everything reported so far is on track.'}</p></div>
        <div class="btns">${periodPicker(periodsOf(all), period)}</div></div>
      ${rows.length ? html`<section class="panel"><h2>${ctx.seesAll ? 'The whole consortium' : 'Your targets and the consortium\'s'}</h2>${stateRing(rows)}</section>
        ${whole.length ? html`<section class="panel g-panel"><header><h2>Consortium targets</h2><span class="small muted">The mark shows where we should be by now</span></header>
          <ul class="g-bars">${whole.slice(0, 8).map((k) => targetBar(k))}</ul>
          ${whole.length > 8 ? html`<details><summary class="small">The other ${whole.length - 8}</summary><ul class="g-bars">${whole.slice(8).map((k) => targetBar(k))}</ul></details>` : ''}</section>` : ''}
        ${partners.length ? html`<section class="panel g-panel"><h2>Each partner</h2><p class="small muted">Open one to see each target. The mark on a bar shows where it should be by now.</p>
          ${partners.map(({ o, own }) => { const n = tally(own); return html`<details class="p-det"><summary><span class="pl-main"><strong>${o.name}</strong>
              <span class="small muted">${n.none === own.length ? `${own.length} target${own.length === 1 ? '' : 's'}, nothing reported yet` : `${n.green} of ${own.length} on track${n.red + n.amber ? `, ${n.red + n.amber} short` : ''}`}</span></span>${stateBar(own)}</summary>
            <ul class="g-bars">${own.map((k) => targetBar(k))}</ul>${ctx.seesAll ? html`<p><a class="btn secondary small" href="#/c/${c.id}/partner/${o.id}">Open ${o.name}</a></p>` : ''}</details>`; })}</section>` : ''}
        <p><button type="button" class="btn secondary small" id="csv">Download as a spreadsheet</button></p>` : ''}<div id="r-voice"></div>`);
    drawVoice(ctx, el.querySelector('#r-voice'), voice, { pick: ctx.seesAll });
    $$('[data-period]', el).forEach((b) => b.addEventListener('click', () => { period = b.dataset.period; draw(); }));
    el.querySelector('#csv')?.addEventListener('click', (e) => act(e.currentTarget, async () => {
      downloadCsv(`${c.name} ${periodLabel(period)} progress.csv`, [['Organisation', 'Target', 'Period', 'Done so far', 'Expected by now', 'Target figure', 'Gap to now', 'Status'],
        ...rows.map((k) => [k.organisation || 'Whole consortium', k.label, periodLabel(period), k.actual, k.expected, k.target, Math.max(0, Number(k.expected || 0) - Number(k.actual || 0)), stateWord(stateOf(k))])]);
    }));
  };
  draw();
}
