// Which consortium target each partner's target counts towards (Grow4mation
// only). One choice covers every year the target runs. From then on the
// partner reports its figure once and it fills both.
import { db, html, render, $, $$, act, must, toast, pill, fmtNum, sectionGroup } from '../lib.js';
import { isPct } from './bars.js';
import { targetGroups, looksLike } from '../calc.js';

const figures = (g) => g.rows.map((k) => fmtNum(k.target)).join(', ');

const years = (g) => {
  const ys = g.rows.map((k) => k.year);
  return g.rows[0].period === 'lifetime' ? 'Whole programme' : ys.length > 1 ? `Years ${ys[0]} to ${ys[ys.length - 1]}` : `Year ${ys[0]}`;
};

/** @param {any} ctx @param {HTMLElement} el @param {any[]} all */
export function linkTargets(ctx, el, all) {
  const groups = targetGroups(all.filter((k) => !isPct(k)));
  const whole = groups.filter((g) => !g.org);
  const partners = ctx.orgs.map((o) => ({ o, own: groups.filter((g) => g.org === o.id) })).filter((x) => x.own.length);
  if (!whole.length || !partners.length) return;
  const sections = [...new Set(whole.map((g) => g.section || 'Consortium targets'))];
  const towards = (g) => whole.find((w) => w.rows.some((k) => g.rows.some((r) => r.counts_towards === k.id)));

  const draw = (open = '') => {
    const row = (g) => {
      const now = towards(g);
      const like = now ? null : looksLike(g, whole);
      const id = g.rows[0].id;
      return html`<li><span class="pl-main"><strong>${g.label}</strong><span class="small muted">${years(g)}: ${figures(g)}</span></span>
        <span class="lk-pick"><label class="sr-only" for="lk-${id}">${g.label} counts towards</label><select id="lk-${id}" data-link="${id}"><option value="">Its own target only</option>
          ${sections.map((s) => html`<optgroup label="${s}">${whole.filter((w) => (w.section || 'Consortium targets') === s).map((w) => html`<option value="${w.rows[0].id}" ${w === now ? 'selected' : ''}>${w.label} (${figures(w)})</option>`)}</optgroup>`)}</select>
          ${like ? html`<button type="button" class="linkbtn small" data-use="${id}" data-to="${like.rows[0].id}">Same figures as "${like.label}". Link them</button>` : ''}</span></li>`;
    };
    render(el, html`<section class="panel" style="margin-top:20px"><h2>What counts towards the consortium's targets</h2>
      <p class="small muted" style="margin-bottom:12px">Link a partner's target to the consortium target it's part of. The partner then reports it once, and it fills both. People who go to two partners are counted at each.</p>
      ${partners.map(({ o, own }) => { const n = own.filter(towards).length;
        return sectionGroup({ title: o.name, open: open === o.id, meta: n ? `${n} of ${own.length} linked` : `${own.length} target${own.length === 1 ? '' : 's'}`,
          aside: n === own.length ? pill('green', 'All linked') : n ? '' : pill('grey', 'None linked yet'), body: html`<ul class="pl lk-list">${own.map(row)}</ul>` }); })}</section>`);
    const save = (from, id, to) => act(from, async () => {
      const g = groups.find((x) => x.rows.some((r) => r.id === id));
      try { must(await db.rpc('link_target', { p_commitment: id, p_towards: to || null })); } catch (e) { draw(g.org); throw e; }
      const w = whole.find((x) => x.rows.some((r) => r.id === to));
      for (const r of g.rows) r.counts_towards = w?.rows.find((k) => k.period === 'lifetime' || k.year === r.year)?.id || null;
      toast(w ? 'Linked, in every year they share.' : 'No longer linked.');
      draw(g.org);
      $(`#lk-${id}`, el)?.focus();
    });
    $$('[data-link]', el).forEach((s) => s.addEventListener('change', () => save(null, s.dataset.link, s.value)));
    $$('[data-use]', el).forEach((b) => b.addEventListener('click', () => save(b, b.dataset.use, b.dataset.to)));
  };
  draw();
}
