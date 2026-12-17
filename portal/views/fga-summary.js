// Funding gap assessment: the gap summary in the staff portal.
//   #/fga/a/<id>/summary
// The page itself is fga-summary-page.js, shared with the open website page.
import { db, html, render, must } from '../lib.js';
import { mountSummary } from '../fga-summary-page.js';

/** @param {HTMLElement} el @param {string} id @param {(...items: any[]) => any} crumbs */
export default async function summaryPage(el, id, crumbs) {
  const a = must(await db.from('fga_assessments')
    .select('id, status, part_a, part_b, score_overrides, quick_wins, follow_up_date, fga_clients(id, name)').eq('id', id).maybeSingle());
  if (!a) { render(el, html`<div class="panel">That assessment isn't available.</div>`); return; }
  const c = a.fga_clients;
  mountSummary(el, {
    a: { ...a, organisation: c.name },
    top: crumbs([`#/fga/client/${c.id}`, c.name], [`#/fga/a/${a.id}`, 'Assessment'], [null, 'Gap summary']),
    callHref: `#/fga/a/${a.id}/call`,
    save: async (patch) => must(await db.from('fga_assessments').update(patch).eq('id', a.id)),
  });
}
