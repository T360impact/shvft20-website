// Targets drawn the same way everywhere: a bar with where we are, a mark for
// where we should be by now, and one plain word. Figures come from
// consortium_progress() (counts only).
import { html, fmtNum, headline } from '../lib.js';
import { percentOf } from '../calc.js';

export const isPct = (k) => k.unit === '%' || k.measure === 'targeted_pct';
export const started = (k) => !!k.source && Number(k.actual) > 0;
/** On track, just under, behind, or nothing reported yet. */
export const stateOf = (k) => (started(k) && ['green', 'amber', 'red'].includes(k.rag) ? k.rag : 'none');
export const STATES = [['green', 'On track'], ['amber', 'Just under'], ['red', 'Behind'], ['none', 'Not started']];
export const stateWord = (s) => STATES.find(([k]) => k === s)[1];
export const tally = (rows) => Object.fromEntries(STATES.map(([k]) => [k, rows.filter((r) => stateOf(r) === k).length]));

// The years a set of targets covers, and the one to show first: this year,
// or the first year if the programme hasn't begun.
export const periodsOf = (rows) => [...new Set(rows.map((k) => (k.period === 'lifetime' ? 'lifetime' : String(k.year))))].sort();
export function periodNow(rows) {
  const today = new Date().toISOString().slice(0, 10);
  const years = rows.filter((k) => k.period === 'year').sort((a, b) => a.year - b.year);
  const now = years.find((k) => !k.year_end || today < k.year_end) || years[years.length - 1];
  return now ? String(now.year) : 'lifetime';
}
export const inPeriod = (rows, p) => rows.filter((k) => (k.period === 'lifetime' ? 'lifetime' : String(k.year)) === p);
export const periodLabel = (p) => (p === 'lifetime' ? 'Whole programme' : `Year ${p}`);
const unit = (k) => (isPct(k) ? '%' : '');

/** One target. `aside` holds a button, if any. @param {any} k @param {any} [aside] */
export const targetBar = (k, aside = '') => {
  const s = stateOf(k);
  const pct = Math.min(100, Math.round(percentOf(k.actual, k.target) || 0));
  const due = !isPct(k) && Number(k.expected) > 0 ? Math.min(100, percentOf(k.expected, k.target)) : null;
  const gap = due != null ? Number(k.expected) - Number(k.actual || 0) : 0;
  return html`<li class="g-bar">
    <div class="g-bar-top"><span class="g-bar-name" title="${k.label}">${headline(k.label, 14)}</span>
      <span class="g-bar-val">${started(k) ? html`<strong>${fmtNum(k.actual)}${unit(k)}</strong> of ${fmtNum(k.target)}${unit(k)}` : html`Target <strong>${fmtNum(k.target)}${unit(k)}</strong>`}</span>${aside}</div>
    <span class="g-track has-mark" title="${due != null ? `${fmtNum(k.actual || 0)} so far; ${fmtNum(k.expected)} expected by now; ${fmtNum(k.target)} in all` : ''}"><span class="g-fill tone-${s === 'none' ? 'grey' : s}" style="width:${pct}%"></span>${due ? html`<i style="left:${due}%"></i>` : ''}</span>
    <span class="g-state small"><span>${started(k) ? `${pct}% done${gap > 0 ? ` · ${fmtNum(gap)} short of where we should be by now` : ''}` : due ? `Nothing reported yet · ${fmtNum(k.expected)} expected by now` : 'Reporting starts soon'}</span>
      <span class="g-word tone-${s === 'none' ? 'grey' : s}">${stateWord(s)}</span></span></li>`;
};

/** How many targets are in each state, as one thin bar. */
export const stateBar = (rows) => {
  const t = tally(rows);
  return html`<span class="s-bar" role="img" aria-label="${STATES.filter(([k]) => t[k]).map(([k, w]) => `${t[k]} ${w.toLowerCase()}`).join(', ')}">${STATES.filter(([k]) => t[k]).map(([k, w]) => html`<i class="s-${k}" style="flex:${t[k]}" title="${t[k]} ${w.toLowerCase()}"></i>`)}</span>`;
};

/** The whole picture as a ring, with its key beside it. */
export function stateRing(rows, size = 190) {
  const t = tally(rows); const n = rows.length; const stroke = 26; const r = (size - stroke) / 2; const len = 2 * Math.PI * r;
  const parts = STATES.filter(([k]) => t[k]); const gap = parts.length > 1 ? 3 : 0; let at = 0;
  return html`<div class="s-ring"><div class="s-ring-pic" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${parts.map(([k, w]) => `${t[k]} ${w.toLowerCase()}`).join(', ')}">
      <g transform="rotate(-90 ${size / 2} ${size / 2})">${parts.map(([k, w]) => {
        const l = (len * t[k]) / n; const from = at; at += l;
        return html`<circle class="s-${k}" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}" stroke-dasharray="${Math.max(1, l - gap)} ${len}" stroke-dashoffset="${-from}"><title>${t[k]} ${w.toLowerCase()}</title></circle>`;
      })}</g></svg><span class="s-ring-mid"><b>${t.green} of ${n}</b><span>on track</span></span></div>
    <ul class="s-key">${STATES.map(([k, w]) => html`<li><i class="s-${k}"></i><span>${w}</span><b>${t[k]}</b></li>`)}</ul></div>`;
}

export const periodPicker = (periods, now) => (periods.length > 1 ? html`<div class="seg" role="group" aria-label="Period">${periods.map((p) => html`<button type="button" class="seg-btn" data-period="${p}" aria-pressed="${p === now}">${periodLabel(p)}</button>`)}</div>` : html`<span class="small muted">${periodLabel(now)}</span>`);
