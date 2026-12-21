// Funding gap assessment: every answer as rows for the CSV download, and the
// words the summary uses for answers. Pure (portal/tests/fga-export.test.mjs);
// csv.js makes the cells safe to open in a spreadsheet.
import { PART_A, PART_B, TAPS, LEGAL_FORMS, INCOME_SOURCES, RESTRICTIONS, FLAGS } from './fga-questions.js';
import { summary, num } from './fga-score.js';

const label = (list, v) => (list.find(([id]) => id === v) || [])[1] ?? (v == null ? '' : String(v));
const money = (n) => (num(n) == null ? '' : `£${num(n).toLocaleString('en-GB', { maximumFractionDigits: 2 })}`);
const pct = (n) => (num(n) == null ? '' : `${num(n)}%`);

/** An answer in words. @param {{ kind: string, options?: ReadonlyArray<readonly [string, string]> }} q @param {any} v */
export function answerText(q, v) {
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '';
  if (q.kind === 'tap') return label(TAPS, v);
  if (q.kind === 'multi') return v.map((x) => label(q.options || [], x)).join('; ');
  if (q.kind === 'choice') return label(q.options || [], v);
  if (q.kind === 'money') return money(v);
  if (q.kind === 'pct') return pct(v);
  return String(v);
}

/**
 * The rows of the CSV: Part, Section, Question, Answer. Every question
 * gets a row, answered or not, then the scores, flags and chosen quick wins.
 * @param {{ part_a?: any, part_b?: any, score_overrides?: any, quick_wins?: any, follow_up_date?: string | null }} a
 * @param {string} [asOf]
 */
export function answerRows(a, asOf) {
  const A = a.part_a || {}; const B = a.part_b || {};
  /** @type {Array<{ Part: string, Section: string, Question: string, Answer: string }>} */
  const rows = [];
  const add = (Part, Section, Question, Answer) => rows.push({ Part, Section, Question, Answer: Answer ?? '' });

  for (const s of PART_A) {
    for (const f of s.fields) {
      if (f.kind === 'income') {
        for (const [k, name] of INCOME_SOURCES) {
          const m = A.income_mix?.[k] || {};
          add('A', s.title, `Income from ${name}`, [pct(m.pct), money(m.amount)].filter(Boolean).join(', '));
        }
      } else if (f.kind === 'funders') {
        const list = A.funders || [];
        if (!list.length) add('A', s.title, f.label, '');
        list.forEach((r, i) => add('A', s.title, `Funder ${i + 1}`,
          [r.name, label(RESTRICTIONS, r.restriction), money(r.amount), r.end_date && `ends ${r.end_date}`].filter(Boolean).join(', ')));
      } else if (f.kind === 'bids') {
        const list = A.pending_bids || [];
        if (!list.length) add('A', s.title, f.label, '');
        list.forEach((r, i) => add('A', s.title, `Bid ${i + 1}`,
          [r.funder, r.project, money(r.amount), r.decision_date && `decision ${r.decision_date}`].filter(Boolean).join(', ')));
      } else {
        add('A', s.title, f.label, answerText(f.id === 'legal_form' ? { kind: 'choice', options: LEGAL_FORMS } : f, A[f.id]));
      }
    }
  }
  for (const s of PART_B) {
    for (const q of s.questions) add('B', s.title, q.label, answerText(q, B[q.id]));
    if (s.notes) add('B', s.title, 'Notes', B.notes?.[s.id] || '');
  }

  const sum = summary(a, asOf);
  for (const sc of sum.scores) {
    add('Summary', 'Scores', sc.label, sc.score == null ? 'No score'
      : `${sc.score} of 3${sc.override != null ? ` (set by Grow4mation; worked out ${sc.calculated ?? 'none'}${sc.reason ? `: ${sc.reason}` : ''})` : ''}`);
  }
  for (const f of sum.flags) add('Summary', 'Red flags', label(FLAGS, f.id), `${f.on === true ? 'Yes' : f.on === false ? 'No' : 'Not known'}. ${f.why}`);
  add('Summary', 'Pending bids', 'Total awaiting a decision', `${money(sum.bids.total) || '£0'} (${sum.bids.count} bid${sum.bids.count === 1 ? '' : 's'})`);
  sum.opportunities.forEach((o, i) => add('Summary', 'Top opportunities', `${i + 1}`, `${o.label}${o.score == null ? '' : `, ${o.score} of 3`}${o.ready ? ', the stream they feel most ready for' : ''}`));
  for (const w of sum.quickWins.filter((x) => x.chosen)) add('Summary', 'Quick wins', w.text, 'Chosen');
  add('Summary', 'Next steps', 'Follow-up date', a.follow_up_date || '');
  return rows;
}

/** A file name for the download: the organisation and the day, safe on any computer. @param {string} org @param {string} day */
export const csvName = (org, day) => `funding-gap-${String(org || 'assessment').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'assessment'}-${day}.csv`;
