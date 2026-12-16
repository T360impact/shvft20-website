// Funding gap assessment: drawing the Part A form and reading it back. Used
// by the client's pre-call page (precall.js) and by Shvft's own view of an
// assessment. The questions come from fga-questions.js.
import { html, raw, render, $, $$ } from './lib.js';
import { PART_A, INCOME_SOURCES, TABLES, RESTRICTIONS, TAPS } from './fga-questions.js';

/** @typedef {Record<string, any>} Answers */

const v = (x) => (x == null ? '' : String(x));

/** A one-tap question: Yes / Partly / No / Not sure, as radio buttons.
 * @param {string} name @param {string | undefined} value @param {{ disabled?: boolean, label?: string }} [o] */
export const tapGroup = (name, value, o = {}) => html`<div class="taps" role="radiogroup" ${raw(o.label ? `aria-label="${o.label.replace(/"/g, '&quot;')}"` : '')}>
  ${TAPS.map(([val, label]) => html`<label class="tap tap-${val}"><input type="radio" name="${name}" value="${val}" ${raw(value === val ? 'checked' : '')} ${raw(o.disabled ? 'disabled' : '')}><span>${label}</span></label>`)}
</div>`;

const inputFor = (f, val) => {
  switch (f.kind) {
    case 'longtext': return html`<textarea name="${f.id}" maxlength="4000" rows="3">${v(val)}</textarea>`;
    case 'date': return html`<input type="date" name="${f.id}" value="${v(val)}">`;
    case 'money': return html`<input type="text" inputmode="decimal" name="${f.id}" value="${v(val)}" autocomplete="off">`;
    case 'count': return html`<input type="number" name="${f.id}" min="0" step="1" value="${v(val)}">`;
    case 'pct': return html`<input type="number" name="${f.id}" min="0" max="100" step="any" value="${v(val)}">`;
    default: return html`<input type="text" name="${f.id}" maxlength="300" value="${v(val)}" ${raw(f.id === 'contact_name' ? 'autocomplete="name"' : f.id === 'org_name' ? 'autocomplete="organization"' : '')}>`;
  }
};

const incomeTable = (mix = {}) => html`<div class="table-wrap"><table class="fga-income">
  <thead><tr><th scope="col">Income source</th><th scope="col" class="num">% of income</th><th scope="col" class="num">£ a year (optional)</th></tr></thead>
  <tbody>${INCOME_SOURCES.map(([k, label]) => html`<tr><th scope="row">${label}</th>
    <td class="num" data-label="% of income"><input type="number" min="0" max="100" step="any" name="mix_${k}_pct" value="${v(mix[k]?.pct)}" aria-label="${label}: % of income"></td>
    <td class="num" data-label="£ a year"><input type="text" inputmode="decimal" name="mix_${k}_amount" value="${v(mix[k]?.amount)}" aria-label="${label}: pounds a year"></td></tr>`)}</tbody>
  <tfoot><tr><th scope="row">Total</th><td class="num" data-label="%"><output id="mix-total">–</output></td><td class="num" data-label="£"><output id="mix-total-amount"></output></td></tr></tfoot>
</table></div><p class="small muted" id="mix-note" aria-live="polite"></p>`;

const rowCard = (kind, r = {}, i = 0) => html`<fieldset class="fga-row" data-row="${kind}">
  <legend>${kind === 'funders' ? 'Funder or contract' : 'Bid'} ${i + 1}</legend>
  <div class="fields">${TABLES[kind].columns.map(([k, label, type]) => html`<label class="f">${label}${
    type === 'choice' ? html`<select name="${k}"><option value="">Choose</option>${RESTRICTIONS.map(([o, l]) => html`<option value="${o}" ${raw(r[k] === o ? 'selected' : '')}>${l}</option>`)}</select>`
    : type === 'date' ? html`<input type="date" name="${k}" value="${v(r[k])}">`
    : type === 'money' ? html`<input type="text" inputmode="decimal" name="${k}" value="${v(r[k])}">`
    : html`<input type="text" maxlength="300" name="${k}" value="${v(r[k])}">`}</label>`)}</div>
  <div class="btns"><button type="button" class="linkbtn small" data-remove-row>Remove</button></div>
</fieldset>`;

const rowsField = (kind, rows = []) => html`<div class="fga-rows" data-rows="${kind}">${(rows.length ? rows : [{}]).map((r, i) => rowCard(kind, r, i))}</div>
  <div class="btns"><button type="button" class="btn secondary small" data-add-row="${kind}">Add another</button></div>`;

/** The whole of Part A, filled in with the answers so far.
 * @param {Answers} a */
export const partAForm = (a = {}) => html`${PART_A.map((s) => html`<section class="panel fga-section" aria-labelledby="h-${s.id}">
  <h2 id="h-${s.id}">${s.title}</h2>
  <div class="form">${s.fields.map((f) => fieldHtml(f, a))}</div>
</section>`)}`;

function fieldHtml(f, a) {
  const hint = f.hint ? html`<span class="hint">${f.hint}</span>` : '';
  const req = f.required ? html` <span class="req">(needed)</span>` : '';
  if (f.kind === 'income') return html`<div class="f-block"><p class="f-label">${f.label}</p>${hint}${incomeTable(a.income_mix)}</div>`;
  if (f.kind === 'funders') return html`<div class="f-block"><p class="f-label">${f.label}</p>${hint}${rowsField('funders', a.funders)}</div>`;
  if (f.kind === 'bids') return html`<div class="f-block"><p class="f-label">${f.label}</p>${hint}${rowsField('bids', a.pending_bids)}</div>`;
  if (f.kind === 'choice') return html`<fieldset><legend>${f.label}${req}</legend><div class="checks">
    ${f.options.map(([val, label]) => html`<label class="check"><input type="radio" name="${f.id}" value="${val}" ${raw(a[f.id] === val ? 'checked' : '')}> ${label}</label>`)}</div></fieldset>`;
  if (f.kind === 'tap') return html`<fieldset><legend>${f.label}</legend>${hint}${tapGroup(f.id, a[f.id], { label: f.label })}</fieldset>`;
  return html`<label class="f" ${raw(f.id === 'legal_form_other' ? `data-other-only ${a.legal_form === 'other' ? '' : 'hidden'}` : '')}>${f.label}${req}${hint}${inputFor(f, a[f.id])}</label>`;
}

const num = (s) => { const t = String(s ?? '').replace(/[£,\s]/g, ''); return t === '' || Number.isNaN(Number(t)) ? null : Number(t); };

/** Read Part A back from the form, in the shape the database expects.
 * Values are sent as typed; the database checks and cleans them.
 * @param {HTMLFormElement} form @returns {Answers} */
export function readPartA(form) {
  /** @type {Answers} */
  const out = {};
  const val = (n) => { const el = form.elements.namedItem(n); if (!el) return ''; return /** @type {any} */ (el).value ?? ''; };
  for (const s of PART_A) for (const f of s.fields) {
    if (f.kind === 'income') {
      const mix = {};
      for (const [k] of INCOME_SOURCES) {
        const pct = val(`mix_${k}_pct`).trim(); const amount = val(`mix_${k}_amount`).trim();
        if (pct || amount) mix[k] = { ...(pct ? { pct } : {}), ...(amount ? { amount } : {}) };
      }
      if (Object.keys(mix).length) out.income_mix = mix;
    } else if (f.kind === 'funders' || f.kind === 'bids') {
      const rows = $$(`[data-row="${f.kind}"]`, form).map((row) => Object.fromEntries(TABLES[f.kind].columns
        .map(([k]) => [k, String($(`[name="${k}"]`, row)?.value ?? '').trim()]).filter(([, x]) => x !== '')))
        .filter((r) => Object.keys(r).length);
      if (rows.length) out[f.id] = rows;
    } else {
      const x = String(val(f.id)).trim();
      if (x !== '') out[f.id] = x;
    }
  }
  return out;
}

/** The income mix's total, and a note when it's far from 100%.
 * @param {Answers['income_mix']} mix */
export function mixTotal(mix = {}) {
  const pcts = Object.values(mix).map((m) => num(m?.pct)).filter((n) => n != null);
  const amounts = Object.values(mix).map((m) => num(m?.amount)).filter((n) => n != null);
  const pct = pcts.length ? Math.round(pcts.reduce((s, n) => s + n, 0) * 10) / 10 : null;
  const amount = amounts.length ? amounts.reduce((s, n) => s + n, 0) : null;
  const note = pct == null ? '' : pct < 90 ? `These add up to ${pct}%. Is a source missing?` : pct > 110 ? `These add up to ${pct}%: more than all your income.` : '';
  return { pct, amount, note };
}

/** Wire up the form: adding and removing rows, the legal-form "other"
 * box, the income total. onChange runs after any change.
 * @param {HTMLFormElement} form @param {() => void} onChange */
export function bindPartA(form, onChange) {
  const renumber = (kind) => $$(`[data-row="${kind}"]`, form).forEach((row, i) => { $('legend', row).textContent = `${kind === 'funders' ? 'Funder or contract' : 'Bid'} ${i + 1}`; });
  const totals = () => {
    const { pct, amount, note } = mixTotal(readPartA(form).income_mix);
    const t = $('#mix-total', form); if (t) t.textContent = pct == null ? '–' : `${pct}%`;
    const ta = $('#mix-total-amount', form); if (ta) ta.textContent = amount == null ? '' : `£${amount.toLocaleString('en-GB')}`;
    const n = $('#mix-note', form); if (n) n.textContent = note;
  };
  form.addEventListener('click', (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    const add = t.closest('[data-add-row]');
    if (add) {
      const kind = add.getAttribute('data-add-row'); const list = $(`[data-rows="${kind}"]`, form);
      if ($$('[data-row]', list).length >= TABLES[kind].max) return;
      const holder = document.createElement('div');
      render(holder, rowCard(kind, {}, $$('[data-row]', list).length));
      list.append(...holder.children);
      $('[data-row]:last-child input', list)?.focus();
      onChange();
    }
    const rm = t.closest('[data-remove-row]');
    if (rm) {
      const row = rm.closest('[data-row]'); const kind = row.getAttribute('data-row'); const list = row.parentElement;
      if ($$('[data-row]', list).length > 1) row.remove(); else $$('input, select', row).forEach((el) => { el.value = ''; });
      renumber(kind); onChange();
    }
  });
  form.addEventListener('input', () => { totals(); onChange(); });
  form.addEventListener('change', (e) => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (t.name === 'legal_form') { const o = $('[data-other-only]', form); if (o) o.hidden = t.value !== 'other'; }
    totals(); onChange();
  });
  totals();
}
