// Programmes: the consortium's programmes, and how each target fills from
// the weekly uploads (also under Dashboard, Settings).
// Grow4mation sets programmes up; everyone else sees a read-only list.
import { db, html, render, $, must, pill } from '../lib.js';
import { weeklySettings } from './mine.js';

const KIND = { universal: 'Universal', targeted: 'Targeted', specialist: 'Specialist' };

export default async function programmes(ctx, el) {
  render(el, html`<div class="page-head"><div><span class="eyebrow">Delivery</span><h1>Programmes</h1>
    <p class="muted">${ctx.manages ? 'Each programme partners report weekly figures against, and which target each weekly figure counts towards.'
      : 'The programmes in this project. Your weekly figures are reported against them.'}</p></div></div><div id="prog-body"></div>`);
  if (ctx.manages) { await weeklySettings(ctx, $('#prog-body', el)); return; }
  const progs = must(await db.from('programmes').select('name, kind').eq('consortium_id', ctx.consortium.id).order('name'));
  render($('#prog-body', el), progs.length
    ? html`<section class="panel"><ul class="lw-list">${progs.map((p) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${p.name}</strong></span>
        <span class="lw-row-tags">${pill(p.kind === 'universal' ? 'blue' : 'grey', KIND[p.kind] || p.kind)}</span></li>`)}</ul></section>`
    : html`<p class="empty">Grow4mation hasn't added the programmes yet.</p>`);
}
