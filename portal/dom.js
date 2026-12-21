// Page helpers with no database client: HTML escaping, DOM lookups,
// formatting, messages, button actions and CSV download. The client's pre-call form (precall.js) uses these without
// loading lib.js, which starts the staff sign-in. lib.js re-exports them all.
import { csvText } from './csv.js';

// Tagged template that escapes every interpolated value unless it is
// wrapped in raw().
const RAW = Symbol('raw');
/** Markup that is already safe: html`` output, icons. @typedef {{ [RAW]: string }} Html */
/** Anything a template or a text slot accepts: plain text (escaped) or markup. @typedef {string | number | Html | null | undefined | false | Array<any>} Content */
/** @param {unknown} s @returns {Html} */
export const raw = (s) => ({ [RAW]: String(s) });
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** @param {any} v @returns {string} */
export const part = (v) => (v && v[RAW] !== undefined ? v[RAW] : Array.isArray(v) ? v.map(part).join('') : esc(v));
/** @param {TemplateStringsArray} strings @param {...any} values @returns {Html} */
export function html(strings, ...values) {
  return raw(strings.reduce((out, s, i) => out + s + (i < values.length ? part(values[i]) : ''), ''));
}
/** @param {Element} el @param {Content} view */
export const render = (el, view) => { el.innerHTML = part(view); };

// DOM lookups. They return any: the pages read .value, .checked, .elements
// and the like straight off what they find.
/** @param {string} sel @param {ParentNode} [root] @returns {any} */
export const $ = (sel, root = document) => root.querySelector(sel);
/** @param {string} sel @param {ParentNode} [root] @returns {any[]} */
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const dtFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const fmtDate = (d) => (d ? dateFmt.format(new Date(String(d).length === 10 ? `${d}T12:00:00` : d)) : '');
export const fmtMonth = (d) => (d ? monthFmt.format(new Date(`${String(d).slice(0, 10)}T12:00:00`)) : '');
export const fmtDateTime = (d) => (d ? dtFmt.format(new Date(d)) : '');
export const fmtMoney = (n) => (n == null ? '' : new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(n));
export const fmtNum = (n) => (n == null ? '–' : new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }).format(n));
export const today = () => new Date().toISOString().slice(0, 10);

// Supabase errors carry the database's own message, which our functions
// write for people. Constraint failures get a plainer line.
export function errorText(error) {
  const m = error?.message || String(error || 'Something went wrong.');
  if (/duplicate key/i.test(m)) return 'That already exists.';
  if (/row-level security|permission denied/i.test(m)) return 'You don\'t have permission to do that.';
  if (/AAL2|insufficient_aal/i.test(m) || error?.code === 'insufficient_aal') return 'Enter the 6-digit code from your authenticator app first.';
  if (/Invalid TOTP|mfa_verification_failed/i.test(m)) return 'That code didn\'t work. Check your authenticator app and try the newest code.';
  if (/JWT|session/i.test(m)) return 'Your sign-in has expired. Please sign in again.';
  return m;
}

let toastTimer;
/** @param {string} message @param {string} [kind] */
export function toast(message, kind = 'ok') {
  const el = $('#toast');
  el.textContent = message;
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, kind === 'error' ? 6000 : 3200);
}

// Run an async action from a form or button, showing errors inline.
/** @param {any} button @param {() => Promise<unknown> | unknown} fn */
export async function act(button, fn) {
  const label = button?.textContent;
  if (button) { button.disabled = true; button.textContent = 'Working…'; }
  try {
    await fn();
  } catch (e) {
    toast(errorText(e), 'error');
  } finally {
    if (button) { button.disabled = false; button.textContent = label; }
  }
}

// Throw on a Supabase error so act() can show it.
export const must = ({ data, error }) => { if (error) throw error; return data; };

export function downloadCsv(filename, rows) {
  if (!rows.length) { toast('Nothing to export yet.'); return; }
  const csv = csvText(rows);
  const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
