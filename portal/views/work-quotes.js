// The quote of the day, and the owner's list of them (in People and projects).
// The database chooses each day's quote and lets only the platform's owner
// change the list (migration 20270108090000).
import { db, html, render, $, $$, formData, act, must, toast, pill, openDrawer, sectionGroup, fmtDate } from '../lib.js';

/** The day's quote, with who said it and where. Nothing if there isn't one. @param {any} w */
export const dayQuote = (w) => (w.quote ? html`<figure class="wk-daily"><h2>Today's quote</h2><blockquote>“${w.quote.words}”</blockquote><figcaption><b>${w.quote.who}</b><span>${w.quote.role}</span><span>${w.quote.source}</span></figcaption>${w.owner ? html`<button type="button" class="linkbtn small" data-addquote>Add a quote</button>` : ''}</figure>` : '');
/** @param {any} el */
export const wireQuote = (el) => $('[data-addquote]', el)?.addEventListener('click', () => editQuote(null, () => {}));

/** Add or change a quote. @param {any} q @param {() => void} done */
export function editQuote(q, done) {
  const d = openDrawer(q ? 'Change this quote' : 'Add a quote', html`<form class="form" id="wk-q">
    <label class="f">The quote<textarea name="words" rows="4" maxlength="300" required>${q?.words || ''}</textarea><span class="hint">Short ones work best. Quotation marks are added for you.</span></label>
    <label class="f">Who said it<input name="who" maxlength="100" required value="${q?.who || ''}" placeholder="For example: Kobe Bryant"></label>
    <label class="f">Who they are<input name="role" maxlength="120" required value="${q?.role || ''}" placeholder="For example: Basketball champion"></label>
    <label class="f">Where it's from<input name="source" maxlength="160" required value="${q?.source || ''}" placeholder="The book, interview or speech, and the year"><span class="hint">Check it there first. Many well-known quotes were never said by the person named.</span></label>
    <div class="btns"><button class="btn">${q ? 'Save' : 'Add quote'}</button></div></form>`);
  $('textarea', d).focus();
  $('#wk-q', d).addEventListener('submit', (e) => {
    e.preventDefault();
    act(e.submitter, async () => {
      must(await db.rpc('work_save_quote', { p_id: q?.id ?? null, p: formData(e.target) }));
      toast(q ? 'Saved.' : 'Added. New quotes are shown next, one a day.'); d.close(); done();
    });
  });
}

/** The owner's list. @param {any} box */
export async function quotesList(box) {
  let rows;
  try { rows = must(await db.rpc('work_quotes')); } catch (e) { render(box, html`<p class="muted">The quotes didn't load: ${e.message}</p>`); return; }
  if (!box.isConnected) return;
  const open = !!$('details', box)?.open, again = () => { quotesList(box); };
  const row = (q) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${q.words}</strong><span class="muted small">${[q.who, q.role, q.source, q.on_show && (q.shown_on ? `Last shown ${fmtDate(q.shown_on)}` : 'Not shown yet')].filter(Boolean).join(' · ')}</span></span>
    <span class="lw-row-tags">${q.on_show ? '' : pill('grey', 'Taken out')}<button type="button" class="btn secondary small" data-q="${q.id}" aria-label="Change the quote from ${q.who}">Change</button><button type="button" class="linkbtn small" data-qshow="${q.id}" aria-label="${q.on_show ? 'Take out' : 'Put back'} the quote from ${q.who}">${q.on_show ? 'Take out' : 'Put back'}</button></span></li>`;
  const on = rows.filter((q) => q.on_show), mine = on.filter((q) => !q.starter), out = rows.filter((q) => !q.on_show);
  // One line for each person, so the starter list stays short.
  const people = [...new Set(on.filter((q) => q.starter).map((q) => q.who))].sort((a, b) => a.localeCompare(b));
  render(box, html`${sectionGroup({ title: 'Daily quotes', meta: `${on.length} in turn`, open, body: html`<div class="wk-pad"><p class="small muted">Everyone in Athlete Lab sees the same quote each day. New ones are shown next, and none repeats until all have had a turn. Only you can see this list.</p><div class="btns"><button type="button" class="btn secondary small" id="wk-q-add">Add a quote</button></div></div>
    ${mine.length ? html`<h3 class="wk-q-h">Added by you (${mine.length})</h3><ul class="lw-list">${mine.map(row)}</ul>` : ''}
    <div class="wk-pad">${people.length ? html`<details class="p-det"><summary><strong class="pl-main">Starter quotes (${on.length - mine.length}, from ${people.length} people)</strong></summary>${people.map((p) => { const l = on.filter((q) => q.starter && q.who === p); return html`<details class="p-det"><summary><strong class="pl-main">${p} (${l.length})</strong></summary><ul class="lw-list">${l.map(row)}</ul></details>`; })}</details>` : ''}
      ${out.length ? html`<details class="p-det"><summary><strong class="pl-main">Taken out (${out.length})</strong></summary><ul class="lw-list">${out.map(row)}</ul></details>` : ''}</div>` })}`);
  $('#wk-q-add', box).addEventListener('click', () => editQuote(null, again));
  $$('[data-q]', box).forEach((b) => b.addEventListener('click', () => editQuote(rows.find((q) => `${q.id}` === b.dataset.q), again)));
  $$('[data-qshow]', box).forEach((b) => b.addEventListener('click', () => act(b, async () => {
    const q = rows.find((x) => `${x.id}` === b.dataset.qshow);
    must(await db.rpc('work_show_quote', { p_id: q.id, p_on: !q.on_show }));
    toast(q.on_show ? 'Taken out.' : 'Put back.'); again();
  })));
}
