// Funding gap assessment, Part B: the form Grow4mation fills in on the call.
// Drawing it and reading it back; saving is in views/fga.js. The
// questions come from fga-questions.js.
//
// Part B is kept as { <question id>: answer, notes: { <section id>: text } }.
// One-tap answers are 'yes' | 'partly' | 'no' | 'not_sure'; tick lists are
// arrays of option ids.
import { html, raw, $, $$ } from './dom.js';
import { PART_B, LEGAL_FORMS, isCic } from './fga-questions.js';
import { tapGroup } from './fga-form.js';
import { areaScore } from './fga-score.js';

/** @typedef {Record<string, any>} PartB */

const v = (x) => (x == null ? '' : String(x));

const CHARITY_ONLY_NOTE = 'Greyed out for a CIC: not counted in the score.';
const SHORT = { b0: 'Start', b1: 'Opening', b2: 'Strategy', b3: 'Public giving', b4: 'Major donors', b5: 'Corporate', b6: 'Employee giving', b7: 'Earned income', b8: 'Readiness', b9: 'Growth', b10: 'Close' };

/** @param {import('./fga-questions.js').Question} q @param {PartB} b @param {boolean} cic */
function question(q, b, cic) {
  const hint = q.hint ? html`<span class="hint">${q.hint}</span>` : '';
  const off = !!(q.charityOnly && cic);
  if (q.kind === 'tap') {
    return html`<fieldset class="fga-q ${q.scored ? '' : 'fga-unscored'}" data-q="${q.id}" ${raw(q.charityOnly ? 'data-charity-only' : '')} ${raw(off ? 'disabled' : '')}>
      <legend>${q.label}</legend>${hint}
      ${tapGroup(q.id, b[q.id], { label: q.label })}
      ${q.charityOnly ? html`<p class="small muted fga-cic-note" ${raw(off ? '' : 'hidden')}>${CHARITY_ONLY_NOTE}</p>` : ''}
    </fieldset>`;
  }
  if (q.kind === 'multi' || q.kind === 'choice') {
    const type = q.kind === 'multi' ? 'checkbox' : 'radio';
    const chosen = q.kind === 'multi' ? (b[q.id] || []) : [b[q.id]];
    return html`<fieldset class="fga-q" data-q="${q.id}"><legend>${q.label}</legend>${hint}<div class="checks">
      ${q.options.map(([val, label]) => html`<label class="check"><input type="${type}" name="${q.id}" value="${val}" ${raw(chosen.includes(val) ? 'checked' : '')}> ${label}</label>`)}</div></fieldset>`;
  }
  const input = q.kind === 'longtext' ? html`<textarea name="${q.id}" rows="3" maxlength="8000">${v(b[q.id])}</textarea>`
    : q.kind === 'date' ? html`<input type="date" name="${q.id}" value="${v(b[q.id])}">`
      : q.kind === 'money' ? html`<input type="text" inputmode="decimal" name="${q.id}" value="${v(b[q.id])}">`
        : q.kind === 'count' ? html`<input type="number" min="0" step="1" name="${q.id}" value="${v(b[q.id])}">`
          : html`<input type="text" maxlength="300" name="${q.id}" value="${v(b[q.id])}">`;
  return html`<label class="f fga-q" data-q="${q.id}">${q.label}${hint}${input}</label>`;
}

/**
 * The whole call form. legalForm comes from Part A; it can be set here too
 * when the client didn't give it.
 * @param {PartB} b @param {{ legalForm?: string, consultant?: string, overrides?: Record<string, { score?: number, reason?: string }> }} o
 */
export function callForm(b = {}, o = {}) {
  const cic = isCic(o.legalForm);
  const answers = { consultant: o.consultant, ...b };
  return html`
    <nav class="fga-jump" aria-label="Sections">${PART_B.map((s) => html`<button type="button" class="seg-btn" data-jump="${s.id}">${SHORT[s.id] || s.title}</button>`)}</nav>
    ${PART_B.map((s, i) => html`<section class="panel fga-section" id="sec-${s.id}" aria-labelledby="h-${s.id}">
      <h2 id="h-${s.id}">${s.title}</h2>
      ${s.intro ? html`<p class="muted small">${s.intro}</p>` : ''}
      <div class="form">
        ${i === 0 ? html`<fieldset class="fga-q" data-q="legal_form"><legend>Legal form</legend>
          <span class="hint">From the client’s form. A CIC can’t use Gift Aid or payroll giving, so those questions are greyed out.</span>
          <div class="checks">${LEGAL_FORMS.map(([val, label]) => html`<label class="check"><input type="radio" name="legal_form" value="${val}" ${raw(o.legalForm === val ? 'checked' : '')}> ${label}</label>`)}</div></fieldset>` : ''}
        ${s.questions.map((q) => question(q, answers, cic))}
        ${s.notes ? html`<label class="f fga-notes">Notes<textarea name="notes_${s.id}" rows="3" maxlength="8000">${v(b.notes?.[s.id])}</textarea></label>` : ''}
        ${s.area ? scoreBox(s.area, o.overrides?.[s.area]) : ''}
      </div>
    </section>`)}`;
}

/** The score at the end of a scored section: worked out live, with Grow4mation's own score beside it.
 * @param {string} area @param {{ score?: number, reason?: string } | undefined} o */
function scoreBox(area, o) {
  const set = Number.isInteger(o?.score);
  return html`<div class="fga-score" data-area="${area}">
    <div class="fga-score-calc" aria-live="polite"></div>
    <details class="fga-ovr" ${raw(set ? 'open' : '')}><summary>Set the score yourself</summary>
      <div class="fga-ovr-body">
        <label class="f">Your score<select name="ovr_${area}">
          <option value="">Use the worked-out score</option>
          ${[0, 1, 2, 3].map((n) => html`<option value="${n}" ${raw(o?.score === n ? 'selected' : '')}>${n} of 3</option>`)}
        </select></label>
        <label class="f">Why<input type="text" name="ovr_reason_${area}" maxlength="300" value="${v(o?.reason)}" placeholder="What you saw on the call that the answers miss"></label>
      </div>
    </details>
  </div>`;
}

const pips = (n) => [0, 1, 2].map((i) => `<span class="pip${n != null && i < n ? ' on' : ''}"></span>`).join('');

/** Fill in each section's score from the answers as they stand.
 * @param {HTMLFormElement} form */
export function paintScores(form) {
  const { partB, legalForm } = readCall(form);
  const overrides = readOverrides(form);
  for (const box of $$('.fga-score', form)) {
    const area = box.getAttribute('data-area');
    const r = areaScore(area, partB, legalForm);
    const o = overrides[area];
    const left = [r.notCounted.notSure && `${r.notCounted.notSure} Not sure`, r.notCounted.unanswered && `${r.notCounted.unanswered} not answered`, r.notCounted.charityOnly && 'Gift Aid / payroll left out for a CIC'].filter(Boolean);
    const shown = o ? o.score : r.score;
    $('.fga-score-calc', box).innerHTML = `<span class="pips" aria-hidden="true">${pips(shown)}</span>`
      + `<strong>${shown == null ? 'No score yet' : `Score ${shown} of 3`}</strong>`
      + (o ? ` <span class="small muted">set by you; worked out: ${r.score == null ? 'none' : r.score}</span>`
        : r.score == null ? '' : ` <span class="small muted">${r.points} of ${r.max} points</span>`)
      + (left.length ? ` <span class="small muted">· ${left.join(', ')}</span>` : '');
  }
}

/** Grow4mation's own scores, as { area: { score, reason } }. Areas left on the worked-out score are left out.
 * @param {HTMLFormElement} form @returns {Record<string, { score: number, reason: string }>} */
export function readOverrides(form) {
  /** @type {Record<string, { score: number, reason: string }>} */
  const out = {};
  for (const sel of $$('select[name^="ovr_"]', form)) {
    if (sel.value === '') continue;
    const area = sel.name.slice(4);
    out[area] = { score: Number(sel.value), reason: String($(`[name="ovr_reason_${area}"]`, form)?.value ?? '').trim() };
  }
  return out;
}

/** Read Part B back from the form. Unanswered questions are left out.
 * @param {HTMLFormElement} form @returns {{ partB: PartB, legalForm: string | null }} */
export function readCall(form) {
  /** @type {PartB} */
  const out = {};
  for (const s of PART_B) {
    for (const q of s.questions) {
      if (q.kind === 'multi') {
        const ticked = $$(`[name="${q.id}"]:checked`, form).map((el) => el.value);
        if (ticked.length) out[q.id] = ticked;
      } else if (q.kind === 'tap' || q.kind === 'choice') {
        const el = $(`[name="${q.id}"]:checked`, form);
        if (el) out[q.id] = el.value;
      } else {
        const x = String($(`[name="${q.id}"]`, form)?.value ?? '').trim();
        if (x) out[q.id] = x;
      }
    }
    const note = String($(`[name="notes_${s.id}"]`, form)?.value ?? '').trim();
    if (note) (out.notes ||= {})[s.id] = note;
  }
  return { partB: out, legalForm: $('[name="legal_form"]:checked', form)?.value || null };
}

/** Grey out (or bring back) the charity-only questions as the legal form changes.
 * A greyed-out question keeps its answer: it just isn't counted.
 * @param {HTMLFormElement} form @param {string | null} legalForm */
export function applyLegalForm(form, legalForm) {
  const cic = isCic(legalForm);
  for (const fs of $$('[data-charity-only]', form)) {
    fs.disabled = cic;
    const note = $('.fga-cic-note', fs); if (note) note.hidden = !cic;
  }
}

/** Jump buttons scroll to a section (the address bar is the router's). @param {HTMLElement} root */
export function bindJumps(root) {
  root.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest('[data-jump]');
    if (!b) return;
    const sec = $(`#sec-${b.getAttribute('data-jump')}`, root);
    sec?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    sec?.querySelector('input, textarea')?.focus({ preventScroll: true });
  });
}
