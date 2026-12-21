// The open funding gap assessment (www.grow4mation.com/funding-gap/): no sign-in.
//   #                  start an assessment: the organisation's name
//   #<code>            the assessment: links, the client's answers, start the call
//   #<code>/call       the call (Part B): fga-call-page.js
//   #<code>/summary    the gap summary, PDF and CSV: fga-summary-page.js
// <code> is the call link's private code. It stays in the part of the address
// after #, which browsers never send to a server. The database lets the code
// open and change only its own assessment (fga_call_open, fga_call_save,
// migration 20261217100000 in the database repository). This page never
// loads lib.js, which starts the staff sign-in.
import { createClient } from './vendor/supabase-js-2.45.4.mjs';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { html, render, $, toast, act, fmtDate, fmtDateTime } from './dom.js';
import { STATUSES, LEGAL_FORMS } from './fga-questions.js';
import { partAAnswers } from './fga-form.js';
import { mountCall } from './fga-call-page.js';
import { mountSummary } from './fga-summary-page.js';

const db = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'shvft-fga-open' },
});
const main = /** @type {HTMLElement} */ ($('#main'));
const CODE = /^[0-9a-f]{48}$/;
const statusLabel = (s) => Object.fromEntries(STATUSES)[s] || s;
const callUrl = (code) => `${location.origin}${location.pathname}#${code}`;
const clientUrl = (code) => `${location.origin}/portal/precall.html#${code}`;

/** Call the database; throw its message (written for people) if it fails. */
async function rpc(fn, args) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw error;
  return data;
}

// Links shown once, just after they were made: { call?, client? }.
/** @type {{ call?: string, client?: string, clientExpires?: string }} */
let fresh = {};

const linkBox = (label, url, note, id) => html`<div class="fga-link-box"><p><strong>${label}</strong> ${note}</p>
  <p class="fga-link-row"><input type="text" readonly value="${url}" aria-label="${label}" id="${id}"><button type="button" class="btn small" data-copy="${id}">Copy</button></p></div>`;

function bindCopy(root) {
  root.addEventListener('click', async (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest('[data-copy]');
    if (!b) return;
    const input = /** @type {HTMLInputElement} */ ($(`#${b.getAttribute('data-copy')}`));
    try { await navigator.clipboard.writeText(input.value); toast('Link copied.'); } catch {
      if (input.type === 'hidden') toast('Copy this page’s address from the browser’s address bar.', 'warn');
      else { input.select(); toast('Select the link and copy it.', 'warn'); }
    }
  });
}
bindCopy(main);

// ------------------------------------------------------------ start

function startPage() {
  document.title = 'Funding gap assessment | Grow4mation';
  render(main, html`<section class="panel pub-intro">
      <span class="eyebrow">Grow4mation</span><h1>Funding gap assessment</h1>
      <p>Find where an organisation’s income is fragile and where it could grow: seven areas scored 0 to 3, red flags, the top three opportunities and quick wins, on one page you can save as a PDF.</p>
      <ol class="fga-steps">
        <li><b>Start</b> with the organisation’s name. You get two private links.</li>
        <li><b>Send the client their link.</b> They fill in a short form before the call, about 15 minutes, no sign-in.</li>
        <li><b>On the call</b>, open your link and tap through the questions together. Everything saves as you go.</li>
        <li><b>The gap summary</b> is ready the moment you finish: save it as a PDF, or download every answer.</li>
      </ol>
    </section>
    <section class="panel"><h2>Start an assessment</h2>
      <form id="start" class="form" novalidate>
        <label>Organisation’s name<input name="org" type="text" maxlength="200" required autocomplete="organization"></label>
        <p class="small muted">Your link is the only way back to the assessment, so keep it safe: anyone who has it can open and change it. There’s no sign-in and no list of assessments.</p>
        <div class="btns"><button class="btn" type="submit">Start</button></div>
      </form>
    </section>`);
  const form = /** @type {HTMLFormElement} */ ($('#start'));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = String(form.org.value).trim();
    if (!name) { toast('Give the organisation’s name.', 'warn'); form.org.focus(); return; }
    const btn = $('button[type="submit"]', form);
    act(btn, async () => {
      const r = await rpc('fga_start', { p_org_name: name });
      fresh = { call: r.call_token, client: r.client_token, clientExpires: r.client_link_expires_at };
      location.hash = `#${r.call_token}`;
    });
  });
}

// ------------------------------------------------------------ the assessment

const say = (title, text) => (document.title = 'Funding gap assessment | Grow4mation', render(main, html`<section class="panel pub-note"><h1>${title}</h1><p>${text}</p>
  <p><a class="btn secondary" href="#">Start a new assessment</a></p></section>`));

/** Load through the call link. Null (and a message shown) if it doesn't open. */
async function load(code) {
  const r = await rpc('fga_call_open', { p_token: code });
  if (r.status !== 'open') {
    say('This link doesn’t work', 'Check it was copied in full. If a newer link was made for this assessment, use that one. Grow4mation can make a new link if it’s lost.');
    return null;
  }
  return r.assessment;
}

/** Above every page of an assessment: a reminder to keep the link. */
const keepLink = (code) => html`<div class="banner info fga-keep no-print"><p class="small"><strong>Keep this page’s link.</strong> It’s the only way back to this assessment.</p>
  <button type="button" class="btn small secondary" data-copy="this-link">Copy my link</button><input type="hidden" id="this-link" value="${callUrl(code)}"></div>`;

async function home(code) {
  const a = await load(code);
  if (!a) return;
  document.title = `${a.organisation} | Funding gap assessment`;
  const open = ['draft', 'sent', 'client_replied'].includes(a.status);
  const just = fresh.call === code ? fresh : {};
  fresh = {};
  const expires = a.client_link_expires_at;
  const clientState = a.part_a_submitted_at ? `Sent back ${fmtDateTime(a.part_a_submitted_at)}.`
    : a.part_a_saved_at ? `Started by the client, last saved ${fmtDateTime(a.part_a_saved_at)}. Not sent back yet.` : 'Not started by the client yet.';
  render(main, html`
    ${just.call ? html`<section class="panel fga-new"><h2>Your assessment is ready</h2>
      <p>Save both links now. There’s no sign-in, so your link is the only way back here. The client’s link isn’t shown again; you can make a new one if it’s lost.</p>
      ${linkBox('Your link', callUrl(code), 'Opens this assessment: the call, the scores and the summary. Keep it to yourself.', 'call-url')}
      ${linkBox('The client’s link', clientUrl(just.client), `For the client’s pre-call form. Send it to them; it works until ${fmtDate(just.clientExpires)}.`, 'client-url')}
    </section>` : keepLink(code)}
    <div class="page-head"><div><span class="eyebrow">Funding gap assessment</span><h1>${a.organisation}</h1>
      <p class="small"><span class="pill tone-grey">${statusLabel(a.status)}</span>
        ${a.part_a?.legal_form ? html` <span class="muted">${Object.fromEntries(LEGAL_FORMS)[a.part_a.legal_form]}</span>` : ''}</p></div></div>
    <section class="panel"><h2>The client’s pre-call form</h2>
      <p class="small muted">${clientState} ${open ? (expires ? `Their link works until ${fmtDate(expires)}.` : '') : 'Closed: the call has started.'}</p>
      ${open ? html`<div class="btns" style="margin-top:12px"><button class="btn secondary" id="new-client-link">Make a new client link</button></div><div id="client-out"></div>` : ''}
      <details class="fga-answers-box" ${a.part_a_submitted_at ? 'open' : ''}><summary>Their answers</summary>
        ${partAAnswers(a.part_a || {}, 'Nothing yet. Send the client their link.')}</details>
    </section>
    <section class="panel"><h2>On the call</h2>
      ${open ? html`<p class="small muted">Starting the call closes the client’s form, so their answers can’t change under you.</p>
        <div class="btns" style="margin-top:12px"><button class="btn" id="start-call">Start the call</button></div>`
      : html`<p class="small muted">${a.status === 'complete' ? 'The call is marked complete.' : 'The call is under way.'}</p>
        <div class="btns" style="margin-top:12px"><a class="btn" href="#${code}/call">Open the call form</a>
          <a class="btn secondary" href="#${code}/summary">Gap summary</a></div>`}
    </section>`);

  $('#start-call')?.addEventListener('click', (e) => {
    if (a.status !== 'client_replied' && !confirm('The client hasn’t sent their form back. Start the call anyway? Their form closes.')) return;
    act(e.currentTarget, async () => {
      await rpc('fga_call_save', { p_token: code, p_changes: { status: 'on_call' } });
      location.hash = `#${code}/call`;
    });
  });
  $('#new-client-link')?.addEventListener('click', (e) => {
    if (!confirm('Make a new client link? The old one stops working straight away.')) return;
    const btn = e.currentTarget;
    act(btn, async () => {
      const r = await rpc('fga_call_new_client_link', { p_token: code });
      render($('#client-out'), linkBox('The client’s new link', clientUrl(r.client_token), `Copy it now: it isn’t shown again. It works until ${fmtDate(r.client_link_expires_at)}.`, 'client-url'));
    });
  });
}

/** Save through the call link, keeping the page's copy up to date. */
const saver = (code) => async (patch) => rpc('fga_call_save', { p_token: code, p_changes: patch });

async function call(code) {
  const a = await load(code);
  if (!a) return;
  if (!['on_call', 'complete'].includes(a.status)) { location.replace(`#${code}`); return; }
  document.title = `The call: ${a.organisation} | Funding gap assessment`;
  const save = saver(code);
  mountCall(main, {
    a, top: html`${keepLink(code)}<nav class="crumbs small" aria-label="Breadcrumb"><a href="#${code}">${a.organisation}</a> › The call</nav>`,
    summaryHref: `#${code}/summary`,
    save, setStatus: (status) => save({ status }),
  });
}

async function summaryView(code) {
  const a = await load(code);
  if (!a) return;
  document.title = `Gap summary: ${a.organisation} | Funding gap assessment`;
  mountSummary(main, {
    a, top: html`${keepLink(code)}<nav class="crumbs small" aria-label="Breadcrumb"><a href="#${code}">${a.organisation}</a> › Gap summary</nav>`,
    callHref: ['on_call', 'complete'].includes(a.status) ? `#${code}/call` : `#${code}`,
    save: saver(code),
  });
}

// ------------------------------------------------------------ routing

async function route() {
  const [code, view] = location.hash.replace(/^#/, '').trim().toLowerCase().split('/');
  window.scrollTo(0, 0);
  try {
    if (!code) return startPage();
    if (!CODE.test(code)) return say('This link isn’t complete', 'Open the link exactly as it was saved. Grow4mation can make a new link if it’s lost.');
    if (view === 'call') return await call(code);
    if (view === 'summary') return await summaryView(code);
    return await home(code);
  } catch (e) {
    say('This didn’t load', String(e?.message || 'Check your connection and try again in a moment.'));
  }
}
window.addEventListener('hashchange', route);
route();
