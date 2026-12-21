// Funding gap assessment: scores, red flags, pending bids, top
// opportunities and quick wins. Pure functions of the answers, with no
// page or database code, so every rule is unit tested
// (portal/tests/fga-score.test.mjs).
//
// partA: the client's pre-call answers. partB: the call's answers
// (fga-call.js). Numbers may arrive as numbers or as text the client typed.
import { AREAS, STREAMS, TAPS, QUESTIONS, QUICK_WINS, isCic } from './fga-questions.js';

/** @typedef {Record<string, any>} Answers */

const POINTS = Object.fromEntries(TAPS.map(([v, , p]) => [v, p]));

/** A number from an answer, or null. "£250,000" and " 45 " both count. */
export const num = (x) => {
  if (x == null || x === '') return null;
  if (typeof x === 'number') return Number.isFinite(x) ? x : null;
  const t = String(x).replace(/[£,%\s]/g, '');
  return t === '' || Number.isNaN(Number(t)) ? null : Number(t);
};

// ----------------------------------------------------------------- scores

/**
 * The 0 to 3 score for points out of the most they could be, rounding a
 * half down: 1.5 is 1, 2.5 is 2. Done in whole numbers so no rounding
 * error can tip it. score = 3p/m rounded half down = ceil(3p/m - 1/2)
 * = floor((6p + m - 1) / 2m).
 * @param {number} points @param {number} max
 */
export function scale(points, max) {
  if (!max) return null;
  const s = Math.floor((6 * points + max - 1) / (2 * max));
  return Math.max(0, Math.min(3, s));
}

/**
 * One area's calculated score. Yes 2, Partly 1, No 0; Not sure and
 * unanswered aren't counted; for a CIC, the charity-only questions aren't
 * either. Returns score null when nothing counted.
 * @param {string} area @param {Answers} partB @param {string | null | undefined} legalForm
 */
export function areaScore(area, partB = {}, legalForm = null) {
  const cic = isCic(legalForm);
  const qs = Object.values(QUESTIONS).filter((q) => q.area === area && q.scored);
  let points = 0; let counted = 0; const notCounted = { notSure: 0, unanswered: 0, charityOnly: 0 };
  for (const q of qs) {
    if (q.charityOnly && cic) { notCounted.charityOnly += 1; continue; }
    const a = partB[q.id];
    if (a == null || a === '') { notCounted.unanswered += 1; continue; }
    if (POINTS[a] == null) { notCounted.notSure += 1; continue; }
    points += POINTS[a]; counted += 1;
  }
  return { area, score: scale(points, counted * 2), points, max: counted * 2, counted, questions: qs.length, notCounted };
}

/**
 * Every area: the calculated score, any override Grow4mation set by hand, and
 * the score that counts (the override when there is one).
 * @param {Answers} partB @param {string | null | undefined} legalForm
 * @param {Record<string, { score?: number | null, reason?: string }>} [overrides]
 */
export function scores(partB = {}, legalForm = null, overrides = {}) {
  return AREAS.map(([area, label]) => {
    const calc = areaScore(area, partB, legalForm);
    const o = overrides?.[area];
    const override = o && Number.isInteger(o.score) && o.score >= 0 && o.score <= 3 ? o.score : null;
    return { ...calc, label, calculated: calc.score, override, reason: override == null ? null : (o.reason || ''), score: override ?? calc.score };
  });
}

// -------------------------------------------------------------- red flags

const dayWords = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shown = (pct) => Math.round(pct * 10) / 10;
const addMonths = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };

/**
 * The five red flags. Each is { id, on, why }: on is true or false, or
 * null when the answers don't say. asOf (YYYY-MM-DD) is the day the 12
 * months count from: the call date, or today.
 * @param {Answers} partA @param {Answers} partB @param {string} asOf
 */
export function flags(partA = {}, partB = {}, asOf = new Date().toISOString().slice(0, 10)) {
  const income = num(partA.annual_income);
  const funders = Array.isArray(partA.funders) ? partA.funders : [];
  const mix = partA.income_mix || {};
  const out = [];

  // 1. One funder gives over 40%: the client's own figure, or the biggest funder's amount against annual income.
  const stated = num(partA.biggest_funder_pct);
  const amounts = funders.map((f) => num(f.amount)).filter((n) => n != null);
  // Exact shares are compared; only the wording is rounded, so 40.04% still flags.
  const derived = income && amounts.length ? (Math.max(...amounts) / income) * 100 : null;
  const biggest = stated ?? derived;
  out.push({ id: 'one_funder', on: biggest == null ? null : biggest > 40,
    why: biggest == null ? 'Biggest funder’s share not given.' : `Biggest funder: ${shown(biggest)}% of income${stated == null ? ' (from the funders table)' : ''}.` });

  // 2. Contracts or grants end within 12 months: the client said so, or a funder's end date falls in the next 12 months.
  const until = addMonths(asOf, 12);
  const ending = funders.filter((f) => f.end_date && f.end_date >= asOf && f.end_date <= until);
  const said = partA.ending_12m;
  // Partly is read as "some of them do".
  const on2 = said === 'yes' || said === 'partly' || ending.length > 0 ? true : said === 'no' || funders.some((f) => f.end_date) ? false : null;
  out.push({ id: 'ending_12m', on: on2,
    why: ending.length ? `Ending: ${ending.map((f) => `${f.name || 'a funder'} (${dayWords(f.end_date)})`).join(', ')}.` : said === 'yes' || said === 'partly' ? 'The client said some end in the next 12 months.' : on2 === null ? 'Not answered.' : 'None ending in the next 12 months.' });

  // 3. 80% or more from contracts, bids and grants: the percentages, or failing those the amounts.
  const pct = (k) => num(mix[k]?.pct);
  const amt = (k) => num(mix[k]?.amount);
  const anyPct = Object.keys(mix).some((k) => pct(k) != null);
  let reliant = null;
  if (anyPct) reliant = (pct('contracts') || 0) + (pct('grants') || 0);
  else {
    const total = Object.keys(mix).reduce((s, k) => s + (amt(k) || 0), 0);
    if (total > 0) reliant = (((amt('contracts') || 0) + (amt('grants') || 0)) / total) * 100;
  }
  out.push({ id: 'bid_reliant', on: reliant == null ? null : reliant >= 80,
    why: reliant == null ? 'Income mix not given.' : `Contracts and grants: ${shown(reliant)}% of income.` });

  // 4. Under 20% unrestricted.
  const unres = num(partA.unrestricted_pct);
  out.push({ id: 'low_unrestricted', on: unres == null ? null : unres < 20,
    why: unres == null ? 'Unrestricted share not given.' : `Unrestricted: ${unres}% of income.` });

  // 5. Key-person risk: most relationships depend on the founders (Yes only).
  const kp = partB.b2_key_person;
  out.push({ id: 'key_person', on: kp == null || kp === 'not_sure' ? null : kp === 'yes',
    why: kp === 'yes' ? 'Key-person risk: answered Yes on the call.' : kp ? `Answered ${kp === 'partly' ? 'Partly' : kp === 'no' ? 'No' : 'Not sure'}.` : 'Not asked yet.' });
  return out;
}

// ------------------------------------------------------------ the summary

/** Bids awaiting a decision: how many, and their total. @param {Answers} partA */
export function pendingBids(partA = {}) {
  const bids = Array.isArray(partA.pending_bids) ? partA.pending_bids : [];
  return { count: bids.length, total: bids.reduce((s, b) => s + (num(b.amount) || 0), 0) };
}

/** @type {string[]} */
const STREAM_IDS = STREAMS.map(([id]) => id).filter((id) => id !== 'not_sure');

/**
 * The top three opportunities: the income streams with the lowest scores
 * first (ties in the form's order; streams with no score after the scored
 * ones), with the stream the client feels most ready to try moved to the top.
 * @param {ReturnType<typeof scores>} areaScores @param {string | null | undefined} readyStream
 */
export function opportunities(areaScores, readyStream) {
  const byArea = Object.fromEntries(areaScores.map((s) => [s.area, s]));
  const ranked = STREAM_IDS.map((id, i) => ({ ...byArea[id], i }))
    .sort((a, b) => Number(a.score == null) - Number(b.score == null) || (a.score ?? 0) - (b.score ?? 0) || a.i - b.i)
    .map(({ i, ...s }) => ({ ...s, ready: false }));
  const ready = STREAM_IDS.includes(readyStream) ? ranked.find((s) => s.area === readyStream) : null;
  const list = ready ? [{ ...ready, ready: true }, ...ranked.filter((s) => s.area !== readyStream)] : ranked;
  return list.slice(0, 3);
}

/**
 * The quick wins the answers point to, each { id, text, suggested, chosen }.
 * suggested comes from the answers; chosen is Grow4mation's tick, which wins
 * when set. A CIC isn't offered Gift Aid, payroll giving or a trading
 * subsidiary, and gets the wording without them.
 * @param {Answers} partB @param {string | null | undefined} legalForm @param {Record<string, boolean>} [ticks]
 */
export function quickWins(partB = {}, legalForm = null, ticks = {}) {
  const cic = isCic(legalForm);
  const notYes = (id) => partB[id] != null && partB[id] !== 'yes';
  const keen = (id) => partB[id] === 'yes' || partB[id] === 'partly';
  const rules = {
    donate_button: notYes('b3_donate'),
    monthly_gift_aid: notYes('b3_monthly') || (!cic && notYes('b3_gift_aid')),
    platform: notYes('b3_platform'),
    introductions: notYes('b4_trustees') || notYes('b4_profile') || notYes('b4_legacy'),
    partnership_offer: notYes('b5_offer'),
    flagship_event: keen('b5_event'),
    payroll_coty: notYes('b6_coty') || (!cic && notYes('b6_payroll')),
    pricing: notYes('b7_full_cost'),
    subsidiary: !cic && keen('b7_appetite') && notYes('b7_subsidiary'),
    case_studies: notYes('b8_impact') || notYes('b8_crm'),
  };
  return QUICK_WINS.filter((w) => !(cic && w.id === 'subsidiary')).map((w) => {
    const suggested = !!rules[w.id];
    const tick = ticks?.[w.id];
    return { id: w.id, text: cic && w.cicText ? w.cicText : w.text, suggested, chosen: typeof tick === 'boolean' ? tick : suggested };
  });
}

/**
 * Everything the gap summary shows, from one assessment row.
 * @param {{ part_a?: Answers, part_b?: Answers, score_overrides?: any, quick_wins?: any }} a
 * @param {string} [asOf] YYYY-MM-DD; defaults to the call date, then today
 */
export function summary(a, asOf) {
  const partA = a.part_a || {}; const partB = a.part_b || {};
  const legalForm = partA.legal_form || null;
  const day = asOf || partB.call_date || new Date().toISOString().slice(0, 10);
  const areaScores = scores(partB, legalForm, a.score_overrides || {});
  return {
    legalForm, cic: isCic(legalForm),
    scores: areaScores,
    flags: flags(partA, partB, day),
    bids: pendingBids(partA),
    goal: num(partB.b10_goal),
    readyStream: partB.b10_ready_stream || null,
    opportunities: opportunities(areaScores, partB.b10_ready_stream),
    quickWins: quickWins(partB, legalForm, a.quick_wins || {}),
  };
}
