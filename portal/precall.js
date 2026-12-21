// The client's pre-call form (Part A of the funding gap assessment), opened
// from a private link without signing in: /portal/precall.html#<code>.
// The code is in the part of the address after #, which browsers never
// send to a server. The database checks the code and every answer
// (public.fga_precall_open and fga_precall_save).
import { createClient } from './vendor/supabase-js-2.45.4.mjs';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { html, render, $, fmtDate, fmtDateTime } from './dom.js';
import { partAForm, readPartA, bindPartA } from './fga-form.js';
import { PART_A } from './fga-questions.js';

// Its own client: never signed in, and never touching a portal sign-in kept in this browser.
const db = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'shvft-precall' },
});
const main = /** @type {HTMLElement} */ ($('#main'));
const code = location.hash.replace(/^#/, '').trim().toLowerCase();
const SAVE_AFTER_MS = 1500;

const say = (title, text) => render(main, html`<section class="panel pub-note"><h1>${title}</h1><p>${text}</p>
  <p class="muted small">Questions? Reply to the email your link came in.</p></section>`);

// The database names a question by its id; show its label instead.
const LABELS = Object.fromEntries(PART_A.flatMap((s) => s.fields.map((f) => [f.id, `“${f.label.replace(/ \(.*\)$/, '')}”`])));
const message = (e) => String(e?.message || 'Something went wrong. Try again in a moment.').replace(/\b[a-z]+(?:_[a-z0-9]+)+\b/g, (id) => LABELS[id] || id);

async function start() {
  if (!/^[0-9a-f]{48}$/.test(code)) return say('This link isn’t complete', 'Open the link exactly as it was sent to you. If it still doesn’t work, ask Grow4mation for a new one.');
  const { data, error } = await db.rpc('fga_precall_open', { p_token: code });
  if (error) return say('The form didn’t load', 'Check your connection and try again in a moment.');
  if (data.status === 'invalid') return say('This link doesn’t work', 'It may have been replaced by a newer one. Ask Grow4mation for a new link.');
  if (data.status === 'expired') return say('This link has expired', 'Ask Grow4mation for a new one. Anything you saved before is kept.');
  if (data.status === 'closed') return say('This form is closed', `Your call with Grow4mation has started, so the form for ${data.organisation} can’t be changed here. Anything else can be added on the call.`);
  showForm(data);
}

function showForm(data) {
  let submitted = !!data.submitted_at;
  render(main, html`
    <div class="page-head"><div><span class="eyebrow">Before your call</span><h1>Funding gap assessment: ${data.organisation}</h1>
      <p class="muted">This helps us use the call well. Answer what you can: rough figures are fine, and you can leave anything blank.
      Your answers save as you go, so you can come back to this link until ${fmtDate(data.expires_at)}.</p></div></div>
    ${submitted ? html`<div class="banner ok" id="sent-note">You sent this to Grow4mation on ${fmtDate(data.submitted_at)}. You can still change it until your call.</div>` : ''}
    <form class="pub-form" id="precall" novalidate>
      ${partAForm(data.answers || {})}
      <section class="panel pub-send">
        <p class="small muted">Grow4mation uses these answers only to prepare for and run your funding gap assessment. Only Grow4mation's consultants can see them.
          Don’t include details of the people you support.</p>
        <div class="btns"><button class="btn" id="send">${submitted ? 'Send the changes' : 'Send to Grow4mation'}</button></div>
        <p class="small" id="save-state" aria-live="polite">${data.saved_at ? `Saved ${fmtDateTime(data.saved_at)}` : ''}</p>
      </section>
    </form>`);
  const form = /** @type {HTMLFormElement} */ ($('#precall'));
  const state = $('#save-state');
  let timer = 0; let saving = Promise.resolve(); let dirty = false;

  const save = (submit = false) => {
    clearTimeout(timer); dirty = false;
    // A refused save mustn't stop the next one.
    saving = saving.catch(() => {}).then(async () => {
      state.textContent = 'Saving…';
      const { error } = await db.rpc('fga_precall_save', { p_token: code, p_answers: readPartA(form), p_submit: submit });
      if (error) { state.textContent = `Not saved: ${message(error)}`; state.classList.add('bad-text'); throw error; }
      state.classList.remove('bad-text');
      state.textContent = `Saved ${fmtDateTime(new Date().toISOString())}`;
    });
    return saving;
  };
  bindPartA(form, () => { dirty = true; clearTimeout(timer); timer = window.setTimeout(() => save().catch(() => {}), SAVE_AFTER_MS); });
  window.addEventListener('beforeunload', (e) => { if (dirty) { save().catch(() => {}); e.preventDefault(); } });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = readPartA(form);
    const missing = [!a.org_name && 'your organisation’s name', !a.legal_form && 'its legal form'].filter(Boolean);
    if (missing.length) {
      state.textContent = `Before sending, give ${missing.join(' and ')}.`; state.classList.add('bad-text');
      $(`[name="${a.org_name ? 'legal_form' : 'org_name'}"]`, form)?.focus();
      return;
    }
    const btn = /** @type {HTMLButtonElement} */ ($('#send')); btn.disabled = true;
    try {
      await save(true);
      submitted = true;
      render(main, html`<section class="panel pub-note"><h1>Thank you</h1>
        <p>Your answers are with Grow4mation. We’ll go through them before your call.</p>
        <p>You can still change them from the same link until the call starts.</p>
        <div class="btns"><a class="btn secondary" href="" id="again">Look at my answers</a></div></section>`);
      $('#again').addEventListener('click', (ev) => { ev.preventDefault(); main.focus(); start(); });
      main.focus();
    } catch { btn.disabled = false; }
  });
}

// A different link pasted into the same tab: start again with it.
window.addEventListener('hashchange', () => location.reload());
start().catch(() => say('The form didn’t load', 'Check your connection and try again in a moment.'));
