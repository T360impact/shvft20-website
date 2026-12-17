// Page helpers with no database client: HTML escaping, DOM lookups and
// formatting. The client's pre-call form (precall.js) uses these without
// loading lib.js, which starts the staff sign-in. lib.js re-exports them all.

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
