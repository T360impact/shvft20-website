// Funding gap assessment: the gap summary, shared by the staff portal
// (#/fga/a/<id>/summary) and the open website page (the call link). One page
// that prints on one A4 sheet (Save as PDF in the browser's print dialog),
// with the answers as a CSV download. Everything on it comes from
// fga-score.js; the quick-win ticks and the follow-up date are saved as they
// change. The page that mounts it loads the assessment and says how to save;
// this module loads no database client of its own.
import { html, raw, render, $, $$, toast, act, fmtDate, fmtMoney, downloadCsv, today } from './dom.js';
import { FLAGS, LEGAL_FORMS } from './fga-questions.js';
import { summary } from './fga-score.js';
import { answerRows, csvName } from './fga-export.js';

const flagLabel = Object.fromEntries(FLAGS);
// The printable area of A4 with the 12mm margins set in portal.css, at 96 pixels an inch.
const PAGE_H_MM = 273;
const MM = 96 / 25.4;

const bar = (n) => html`<span class="fga-bar" role="img" aria-label="${n == null ? 'No score' : `${n} of 3`}">${raw([0, 1, 2].map((i) => `<i class="${n != null && i < n ? 'on' : ''}"></i>`).join(''))}</span>`;

/**
 * @typedef {object} SummaryAssessment
 * @property {string} organisation
 * @property {Record<string, any>} [part_a]
 * @property {Record<string, any>} [part_b]
 * @property {Record<string, any>} [score_overrides]
 * @property {Record<string, boolean>} [quick_wins]
 * @property {string | null} [follow_up_date]
 *
 * @typedef {object} SummaryOptions
 * @property {SummaryAssessment} a
 * @property {any} [top]           Above the heading: breadcrumbs or a note.
 * @property {string} callHref     Where "Back to the call" goes.
 * @property {(patch: { quick_wins?: Record<string, boolean>, follow_up_date?: string | null }) => Promise<unknown>} save
 *   Saves what changed; throws if it wasn't saved.
 */

/** @param {HTMLElement} el @param {SummaryOptions} o */
export function mountSummary(el, o) {
  const { a } = o;
  const A = a.part_a || {}; const B = a.part_b || {};
  const day = B.call_date || today();
  const s = summary(a, day);
  const raised = s.flags.filter((f) => f.on === true);
  const unknown = s.flags.filter((f) => f.on === null);
  const org = A.org_name || a.organisation;

  render(el, html`
    <div class="no-print">${o.top || ''}
      <div class="page-head"><div><span class="eyebrow">Funding gap assessment</span><h1>Gap summary</h1>
        <p class="small">Tick the quick wins to keep and set a follow-up date; both save as you go. The PDF is what you see below.</p></div>
        <div class="btns"><a class="btn secondary" href="${o.callHref}">Back to the call</a>
          <button class="btn secondary" id="csv">Download answers (CSV)</button>
          <button class="btn" id="pdf">Save as PDF</button></div></div>
      <p class="small muted" id="fit-note" hidden></p>
    </div>

    <article class="fga-paper" id="paper">
      <header class="fga-p-head">
        <div><span class="fga-p-brand">Grow4mation · Funding gap summary</span><h2>${org}</h2>
          <p class="small">${[Object.fromEntries(LEGAL_FORMS)[s.legalForm] || '', B.call_date ? `Call on ${fmtDate(B.call_date)}` : '', B.consultant ? `with ${B.consultant}` : ''].filter(Boolean).join(' · ')}</p></div>
        <dl class="fga-p-money">
          <div><dt>Pending bids</dt><dd>${fmtMoney(s.bids.total)}</dd><dd class="small">${s.bids.count} awaiting a decision</dd></div>
          <div><dt>2-year goal</dt><dd>${s.goal == null ? '–' : fmtMoney(s.goal)}</dd><dd class="small">new income a year</dd></div>
        </dl>
      </header>
      ${B.b1_goals ? html`<p class="fga-p-goals"><b>What they wanted from today:</b> ${B.b1_goals}</p>` : ''}

      <div class="fga-p-grid">
        <section><h3>Scores <span class="small muted">0 to 3</span></h3>
          <ul class="fga-scores">${s.scores.map((x) => html`<li><span>${x.label}${x.override != null ? html`<sup title="${`Set by Grow4mation${x.reason ? `: ${x.reason}` : ''}; worked out ${x.calculated ?? 'none'}`}">*</sup>` : ''}</span>
            ${bar(x.score)}<b>${x.score ?? '–'}</b></li>`)}</ul>
          ${s.scores.some((x) => x.override != null) ? html`<p class="small muted">* set by Grow4mation from what was heard on the call</p>` : ''}
          ${s.cic ? html`<p class="small muted">A CIC: Gift Aid and payroll giving aren’t counted.</p>` : ''}
        </section>
        <section><h3>Red flags</h3>
          ${raised.length ? html`<ul class="fga-flags">${raised.map((f) => html`<li><b>${flagLabel[f.id]}</b><span class="small">${f.why}</span></li>`)}</ul>`
            : html`<p class="small">None raised${unknown.length ? ' from what was given' : ''}.</p>`}
          ${unknown.length ? html`<p class="small muted">Not known yet: ${unknown.map((f) => flagLabel[f.id].replace(/^./, (m) => m.toLowerCase())).join('; ')}.</p>` : ''}
        </section>
      </div>

      <section><h3>Top 3 opportunities</h3>
        <ol class="fga-opps">${s.opportunities.map((o) => html`<li><b>${o.label}</b> <span class="small muted">${o.score == null ? 'not scored' : `${o.score} of 3`}</span>
          ${o.ready ? html`<span class="fga-ready">They feel most ready for this</span>` : ''}</li>`)}</ol>
        ${s.readyStream === 'not_sure' ? html`<p class="small muted">They weren’t sure yet which stream they felt most ready for.</p>` : ''}
      </section>

      <section><h3>Quick wins</h3>
        <ul class="fga-wins">${s.quickWins.map((w) => html`<li class="${w.chosen ? '' : 'fga-off'}"><label class="check"><input type="checkbox" class="no-print" data-win="${w.id}" ${raw(w.chosen ? 'checked' : '')}> ${w.text}</label>
          ${w.suggested ? '' : html`<span class="small muted no-print"> (not suggested by the answers)</span>`}</li>`)}</ul>
      </section>

      <section><h3>Next steps</h3>
        ${B.b10_next_steps ? html`<p class="fga-p-text">${B.b10_next_steps}</p>` : html`<p class="small muted">None noted on the call.</p>`}
        <p class="fga-follow"><label>Follow-up date <input type="date" id="follow" class="no-print" value="${a.follow_up_date || ''}"></label>
          <span class="fga-print-only" id="follow-text">${a.follow_up_date ? fmtDate(a.follow_up_date) : 'to be agreed'}</span></p>
      </section>
      <footer class="fga-p-foot small">Prepared ${fmtDate(today())} by Grow4mation for ${org}. Scores are a starting point for the conversation, not a judgement.</footer>
    </article>`);

  const paper = $('#paper');
  // Fit the page: measure it at A4 width and shrink the print if it runs long.
  const fit = () => {
    paper.classList.add('fga-measure');
    const h = paper.scrollHeight;
    paper.classList.remove('fga-measure');
    const scale = Math.floor(Math.max(0.6, Math.min(1, (PAGE_H_MM * MM) / h)) * 100) / 100;
    paper.style.setProperty('--fit', String(scale));
    const note = $('#fit-note');
    note.hidden = scale > 0.9;
    note.textContent = scale > 0.9 ? '' : `Long answers: the PDF prints at ${Math.round(scale * 100)}% to fit one page.${scale <= 0.6 ? ' Some may run onto a second page; shorten the next steps or notes if so.' : ''}`;
  };
  fit();
  window.addEventListener('beforeprint', fit);
  window.addEventListener('hashchange', () => window.removeEventListener('beforeprint', fit), { once: true });

  /** @type {Record<string, boolean>} */
  const ticks = Object.fromEntries(s.quickWins.map((w) => [w.id, w.chosen]));
  let saving = Promise.resolve();
  const save = (patch, what) => {
    saving = saving.catch(() => {}).then(async () => {
      try { await o.save(patch); } catch (error) { toast(`${what} wasn’t saved. Try again.`, 'error'); throw error; }
    });
  };
  for (const box of $$('[data-win]', paper)) {
    box.addEventListener('change', () => {
      ticks[box.getAttribute('data-win')] = box.checked;
      box.closest('li').classList.toggle('fga-off', !box.checked);
      save({ quick_wins: { ...ticks } }, 'The quick win');
      fit();
    });
  }
  $('#follow').addEventListener('change', (e) => {
    const v = /** @type {HTMLInputElement} */ (e.target).value || null;
    a.follow_up_date = v;
    $('#follow-text').textContent = v ? fmtDate(v) : 'to be agreed';
    save({ follow_up_date: v }, 'The follow-up date');
  });
  $('#pdf').addEventListener('click', () => { fit(); window.print(); });
  $('#csv').addEventListener('click', (e) => act(/** @type {HTMLElement} */ (e.currentTarget), async () => {
    await saving.catch(() => {});
    downloadCsv(csvName(org, day), answerRows({ ...a, quick_wins: ticks }, day));
  }));
}
