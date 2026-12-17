// Funding gap assessment: the call page (Part B), shared by the staff portal
// (#/fga/a/<id>/call) and the open website page (the call link). The page
// that mounts it loads the assessment and says how to save; this module
// draws the form, keeps the scores live and autosaves. It loads no database
// client of its own.
import { html, render, $, toast, act } from './dom.js';
import { callForm, readCall, applyLegalForm, bindJumps, paintScores, readOverrides } from './fga-call.js';

const SAVE_AFTER_MS = 800;

/**
 * @typedef {object} CallAssessment
 * @property {string} status
 * @property {string} organisation
 * @property {Record<string, any>} [part_a]
 * @property {Record<string, any>} [part_b]
 * @property {Record<string, { score: number, reason: string }>} [score_overrides]
 *
 * @typedef {object} CallOptions
 * @property {CallAssessment} a          Status on_call or complete.
 * @property {any} [top]                 Above the heading: breadcrumbs or a note.
 * @property {string} summaryHref        Where "Gap summary" goes.
 * @property {string} [consultant]       Filled in for "Consultant" when it's empty.
 * @property {(patch: { part_b?: object, score_overrides?: object, legal_form?: string | null }) => Promise<unknown>} save
 *   Saves what changed; throws if it wasn't saved.
 * @property {(status: 'on_call' | 'complete') => Promise<unknown>} setStatus
 */

/** @param {HTMLElement} el @param {CallOptions} o */
export function mountCall(el, o) {
  const { a } = o;
  let legalForm = a.part_a?.legal_form || null;
  render(el, html`
    ${o.top || ''}
    <div class="page-head"><div><span class="eyebrow">Funding gap assessment · on the call</span><h1>${a.organisation}</h1>
      <p class="small">Open with their goals, then go through the streams together. Everything saves as you go.</p></div>
      <div class="btns"><span class="fga-saved small muted" id="saved" aria-live="polite">Saved</span>
        <a class="btn secondary" href="${o.summaryHref}">Gap summary</a>
        <button class="btn secondary" id="done">${a.status === 'complete' ? 'Reopen the call' : 'Mark the call complete'}</button></div></div>
    <form class="pub-form fga-call" id="call" novalidate>${callForm(a.part_b || {}, { legalForm, consultant: o.consultant || '', overrides: a.score_overrides || {} })}</form>`);
  const form = /** @type {HTMLFormElement} */ ($('#call'));
  const saved = $('#saved');
  bindJumps(el);
  paintScores(form);
  let overridesSaved = JSON.stringify(a.score_overrides || {});
  let timer = 0; let dirty = false; let chain = Promise.resolve();

  const save = () => {
    clearTimeout(timer);
    if (!dirty) return chain;
    dirty = false;
    const { partB, legalForm: lf } = readCall(form);
    /** @type {{ part_b: object, score_overrides?: object, legal_form?: string | null }} */
    const patch = { part_b: partB };
    const ovr = readOverrides(form);
    if (JSON.stringify(ovr) !== overridesSaved) { patch.score_overrides = ovr; overridesSaved = JSON.stringify(ovr); }
    if (lf !== legalForm) { patch.legal_form = lf; legalForm = lf; }
    chain = chain.catch(() => {}).then(async () => {
      saved.textContent = 'Saving…'; saved.classList.remove('bad-text');
      try { await o.save(patch); } catch (error) {
        dirty = true; saved.textContent = 'Not saved. Check your connection; it will try again.'; saved.classList.add('bad-text');
        timer = window.setTimeout(save, 5000); throw error;
      }
      saved.textContent = `Saved ${new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date())}`;
    });
    return chain;
  };
  const changed = () => { paintScores(form); dirty = true; saved.textContent = 'Not saved yet'; clearTimeout(timer); timer = window.setTimeout(() => save().catch(() => {}), SAVE_AFTER_MS); };
  form.addEventListener('input', changed);
  form.addEventListener('change', (e) => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (t.name === 'legal_form') applyLegalForm(form, t.value);
    changed();
  });
  // Leaving the page: save first, and warn if a save is still owed.
  const leave = () => { save().catch(() => {}); };
  window.addEventListener('hashchange', leave, { once: true });
  const unload = (e) => { if (dirty) { leave(); e.preventDefault(); } };
  window.addEventListener('beforeunload', unload);
  window.addEventListener('hashchange', () => window.removeEventListener('beforeunload', unload), { once: true });

  const doneBtn = $('#done');
  const doneLabel = () => { doneBtn.textContent = a.status === 'complete' ? 'Reopen the call' : 'Mark the call complete'; };
  // act() puts the button's old label back when it finishes, so the new one is set after it.
  doneBtn.addEventListener('click', () => act(doneBtn, async () => {
    await save();
    const status = a.status === 'complete' ? 'on_call' : 'complete';
    await o.setStatus(status);
    a.status = status;
    toast(status === 'complete' ? 'Call marked complete.' : 'Call reopened.');
  }).then(doneLabel));
}
