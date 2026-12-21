// Funding gap assessment: scoring, red flags, opportunities and quick wins (portal/fga-score.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS, AREAS } from '../fga-questions.js';
import { num, scale, areaScore, scores, flags, pendingBids, opportunities, quickWins, summary } from '../fga-score.js';

const scoredIn = (area) => Object.values(QUESTIONS).filter((q) => q.area === area && q.scored).map((q) => q.id);
const all = (area, answer) => Object.fromEntries(scoredIn(area).map((id) => [id, answer]));
const flag = (list, id) => list.find((f) => f.id === id);

// ------------------------------------------------------------------ scale

test('scale: every points/max pair matches 3p/m rounded half down', () => {
  for (let m = 2; m <= 20; m += 2) {
    for (let p = 0; p <= m; p += 1) {
      // Exact reference in whole numbers: the largest s with s <= 3p/m, bumped up only when 3p/m - s > 1/2.
      const s = Math.floor((3 * p) / m);
      const over = 2 * (3 * p - s * m); // compare (3p/m - s) with 1/2, times 2m
      const want = over > m ? s + 1 : s;
      assert.equal(scale(p, m), want, `${p}/${m}`);
    }
  }
});

test('scale: halves round down', () => {
  assert.equal(scale(1, 2), 1); // 1.5
  assert.equal(scale(5, 6), 2); // 2.5
  assert.equal(scale(1, 6), 0); // 0.5
  assert.equal(scale(4, 8), 1); // 1.5
});

test('scale: just over a half rounds up', () => {
  assert.equal(scale(1, 4), 1); // 0.75
  assert.equal(scale(3, 8), 1); // 1.125, rounds to 1
  assert.equal(scale(7, 8), 3); // 2.625
});

test('scale: ends and nothing counted', () => {
  assert.equal(scale(0, 8), 0);
  assert.equal(scale(8, 8), 3);
  assert.equal(scale(0, 0), null);
});

// ------------------------------------------------------------ area scores

test('all Yes scores 3 and all No scores 0, in every area', () => {
  for (const [area] of AREAS) {
    assert.equal(areaScore(area, all(area, 'yes')).score, 3, area);
    assert.equal(areaScore(area, all(area, 'no')).score, 0, area);
  }
});

test('all Partly scores 1 (exactly 1.5 rounds down)', () => {
  for (const [area] of AREAS) assert.equal(areaScore(area, all(area, 'partly')).score, 1, area);
});

test('all Not sure gives no score, not zero', () => {
  const r = areaScore('strategy', all('strategy', 'not_sure'));
  assert.equal(r.score, null);
  assert.equal(r.counted, 0);
  assert.equal(r.notCounted.notSure, scoredIn('strategy').length);
});

test('nothing answered gives no score', () => {
  const r = areaScore('public', {});
  assert.equal(r.score, null);
  assert.equal(r.notCounted.unanswered, scoredIn('public').length);
});

test('Not sure is left out, not counted as No', () => {
  // Strategy: Yes, Yes, Not sure, Not sure → 4 of 4 → 3. Counted as No it would be 4 of 8 → 1.
  const [a, b, c, d] = scoredIn('strategy');
  const r = areaScore('strategy', { [a]: 'yes', [b]: 'yes', [c]: 'not_sure', [d]: 'not_sure' });
  assert.equal(r.score, 3);
  assert.equal(r.max, 4);
});

test('a mixed area: Yes, Partly, No, No is 3 of 8 → 1', () => {
  const [a, b, c, d] = scoredIn('strategy');
  assert.equal(areaScore('strategy', { [a]: 'yes', [b]: 'partly', [c]: 'no', [d]: 'no' }).score, 1);
});

test('unscored questions never move a score', () => {
  const base = all('corporate', 'no');
  assert.equal(areaScore('corporate', { ...base, b5_event: 'yes' }).score, 0);
  assert.equal(areaScore('earned', { ...all('earned', 'no'), b7_appetite: 'yes' }).score, 0);
  assert.equal(areaScore('strategy', { ...all('strategy', 'no'), b2_key_person: 'no' }).score, 0);
});

test('CIC: Gift Aid and payroll giving are left out of the score', () => {
  // Public giving, everything Yes except Gift Aid No.
  const pub = { ...all('public', 'yes'), b3_gift_aid: 'no' };
  assert.equal(areaScore('public', pub, 'cio').score, 2); // 8 of 10 → 2.4
  const cic = areaScore('public', pub, 'cic');
  assert.equal(cic.score, 3); // 8 of 8
  assert.equal(cic.notCounted.charityOnly, 1);
  // Employee giving, payroll No, the rest Yes.
  const emp = { ...all('employee', 'yes'), b6_payroll: 'no' };
  assert.equal(areaScore('employee', emp, 'charity').score, 2); // 6 of 8 → 2.25
  assert.equal(areaScore('employee', emp, 'cic').score, 3);
});

test('CIC: only the charity-only questions are dropped', () => {
  const r = areaScore('public', all('public', 'yes'), 'cic');
  assert.equal(r.counted, scoredIn('public').length - 1);
  assert.equal(areaScore('strategy', all('strategy', 'yes'), 'cic').counted, scoredIn('strategy').length);
});

test('an unknown answer is not counted as points', () => {
  const [a, b] = scoredIn('readiness');
  const r = areaScore('readiness', { [a]: 'yes', [b]: 'maybe' });
  assert.equal(r.max, 2);
  assert.equal(r.score, 3);
});

// -------------------------------------------------------------- overrides

test('an override replaces the score and keeps the calculated one', () => {
  const s = scores(all('strategy', 'no'), null, { strategy: { score: 2, reason: 'Strategy is being written now' } });
  const st = s.find((x) => x.area === 'strategy');
  assert.equal(st.score, 2);
  assert.equal(st.calculated, 0);
  assert.equal(st.override, 2);
  assert.equal(st.reason, 'Strategy is being written now');
});

test('an override can set a score where nothing was answered, and can be 0', () => {
  const s = scores({}, null, { major: { score: 0 }, corporate: { score: 3 } });
  assert.equal(s.find((x) => x.area === 'major').score, 0);
  assert.equal(s.find((x) => x.area === 'corporate').score, 3);
  assert.equal(s.find((x) => x.area === 'public').score, null);
});

test('a bad override is ignored', () => {
  for (const bad of [4, -1, 1.5, '2', null]) {
    const s = scores(all('public', 'yes'), null, { public: { score: bad } });
    const p = s.find((x) => x.area === 'public');
    assert.equal(p.score, 3, String(bad));
    assert.equal(p.override, null);
  }
});

test('scores lists all seven areas in form order', () => {
  assert.deepEqual(scores({}).map((s) => s.area), AREAS.map(([a]) => a));
});

// -------------------------------------------------------------- red flags

const DAY = '2026-12-16';

test('one funder: over 40% flags, exactly 40% does not', () => {
  assert.equal(flag(flags({ biggest_funder_pct: 40.1 }, {}, DAY), 'one_funder').on, true);
  assert.equal(flag(flags({ biggest_funder_pct: 40 }, {}, DAY), 'one_funder').on, false);
  assert.equal(flag(flags({ biggest_funder_pct: '40' }, {}, DAY), 'one_funder').on, false);
  assert.equal(flag(flags({}, {}, DAY), 'one_funder').on, null);
});

test('one funder: worked out from the funders table when the share is not given', () => {
  const partA = { annual_income: '£200,000', funders: [{ name: 'Council', amount: '90,000' }, { name: 'Trust', amount: 20000 }] };
  const f = flag(flags(partA, {}, DAY), 'one_funder');
  assert.equal(f.on, true); // 45%
  assert.match(f.why, /45%/);
  assert.equal(flag(flags({ annual_income: 200000, funders: [{ amount: 80000 }] }, {}, DAY), 'one_funder').on, false); // exactly 40%
  assert.equal(flag(flags({ annual_income: 200000, funders: [{ amount: 80050 }] }, {}, DAY), 'one_funder').on, true); // 40.025% shows as 40% but is over
});

test('one funder: the client’s own figure wins over the table', () => {
  const partA = { biggest_funder_pct: 30, annual_income: 100000, funders: [{ amount: 90000 }] };
  assert.equal(flag(flags(partA, {}, DAY), 'one_funder').on, false);
});

test('ending in 12 months: from the answer', () => {
  assert.equal(flag(flags({ ending_12m: 'yes' }, {}, DAY), 'ending_12m').on, true);
  assert.equal(flag(flags({ ending_12m: 'partly' }, {}, DAY), 'ending_12m').on, true);
  assert.equal(flag(flags({ ending_12m: 'no' }, {}, DAY), 'ending_12m').on, false);
  assert.equal(flag(flags({ ending_12m: 'not_sure' }, {}, DAY), 'ending_12m').on, null);
  assert.equal(flag(flags({}, {}, DAY), 'ending_12m').on, null);
});

test('ending in 12 months: from end dates, the boundary day counts', () => {
  const on = (end_date) => flag(flags({ funders: [{ name: 'Council', end_date }] }, {}, DAY), 'ending_12m').on;
  assert.equal(on('2027-12-16'), true); // exactly 12 months
  assert.equal(on('2027-12-17'), false); // a day later
  assert.equal(on('2026-12-16'), true); // today
  assert.equal(on('2026-12-15'), false); // already ended
  const f = flag(flags({ ending_12m: 'no', funders: [{ name: 'Council', end_date: '2027-03-31' }] }, {}, DAY), 'ending_12m');
  assert.equal(f.on, true); // a date in the table beats a No
  assert.equal(f.why, 'Ending: Council (31 Mar 2027).');
});

test('ending in 12 months: counts from the call date', () => {
  const partA = { funders: [{ end_date: '2027-06-30' }] };
  assert.equal(flag(summary({ part_a: partA, part_b: { call_date: '2026-07-01' } }).flags, 'ending_12m').on, true);
  assert.equal(flag(summary({ part_a: partA, part_b: { call_date: '2026-06-29' } }).flags, 'ending_12m').on, false);
});

test('bid reliant: 80% or more flags, exactly 80% does', () => {
  const mix = (c, g) => ({ income_mix: { contracts: { pct: c }, grants: { pct: g }, individual: { pct: 100 - c - g } } });
  assert.equal(flag(flags(mix(50, 30), {}, DAY), 'bid_reliant').on, true); // 80
  assert.equal(flag(flags(mix(50, 29.9), {}, DAY), 'bid_reliant').on, false); // 79.9
  assert.equal(flag(flags(mix(90, 10), {}, DAY), 'bid_reliant').on, true);
  assert.equal(flag(flags({}, {}, DAY), 'bid_reliant').on, null);
});

test('bid reliant: worked out from amounts when no percentages', () => {
  const partA = { income_mix: { contracts: { amount: '60,000' }, grants: { amount: 20000 }, trading: { amount: 20000 } } };
  assert.equal(flag(flags(partA, {}, DAY), 'bid_reliant').on, true); // 80%
  partA.income_mix.trading.amount = 20001;
  assert.equal(flag(flags(partA, {}, DAY), 'bid_reliant').on, false);
});

test('low unrestricted: under 20% flags, exactly 20% does not', () => {
  assert.equal(flag(flags({ unrestricted_pct: 19.9 }, {}, DAY), 'low_unrestricted').on, true);
  assert.equal(flag(flags({ unrestricted_pct: 20 }, {}, DAY), 'low_unrestricted').on, false);
  assert.equal(flag(flags({ unrestricted_pct: 0 }, {}, DAY), 'low_unrestricted').on, true);
  assert.equal(flag(flags({ unrestricted_pct: '' }, {}, DAY), 'low_unrestricted').on, null);
});

test('key person: Yes only', () => {
  const kp = (a) => flag(flags({}, { b2_key_person: a }, DAY), 'key_person').on;
  assert.equal(kp('yes'), true);
  assert.equal(kp('partly'), false);
  assert.equal(kp('no'), false);
  assert.equal(kp('not_sure'), null);
  assert.equal(kp(undefined), null);
});

test('flags always come back as the five, in order', () => {
  assert.deepEqual(flags({}, {}, DAY).map((f) => f.id), ['one_funder', 'ending_12m', 'bid_reliant', 'low_unrestricted', 'key_person']);
});

// -------------------------------------------------------- bids and number

test('pending bids: count and total, text amounts included', () => {
  assert.deepEqual(pendingBids({ pending_bids: [{ amount: '£25,000' }, { amount: 10000.5 }, { funder: 'No amount yet' }] }), { count: 3, total: 35000.5 });
  assert.deepEqual(pendingBids({}), { count: 0, total: 0 });
});

test('num reads what people type', () => {
  assert.equal(num('£1,250.50'), 1250.5);
  assert.equal(num(' 45% '), 45);
  assert.equal(num(''), null);
  assert.equal(num('lots'), null);
  assert.equal(num(null), null);
  assert.equal(num(0), 0);
});

// ----------------------------------------------------------- opportunities

const withScores = (o) => scores({}, null, Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { score: v }])));

test('top three: lowest scores first, only the five income streams', () => {
  const top = opportunities(withScores({ strategy: 0, readiness: 0, public: 3, major: 1, corporate: 0, employee: 2, earned: 1 }), null);
  assert.deepEqual(top.map((o) => o.area), ['corporate', 'major', 'earned']);
});

test('top three: ties keep the form’s order', () => {
  const top = opportunities(withScores({ public: 1, major: 1, corporate: 1, employee: 1, earned: 1 }), null);
  assert.deepEqual(top.map((o) => o.area), ['public', 'major', 'corporate']);
});

test('top three: the stream they feel most ready for goes to the top', () => {
  const s = withScores({ public: 3, major: 1, corporate: 0, employee: 2, earned: 1 });
  const top = opportunities(s, 'public');
  assert.deepEqual(top.map((o) => o.area), ['public', 'corporate', 'major']);
  assert.equal(top[0].ready, true);
  assert.equal(top[1].ready, false);
});

test('top three: a ready stream already in the three moves up without a duplicate', () => {
  const top = opportunities(withScores({ public: 3, major: 1, corporate: 0, employee: 2, earned: 1 }), 'earned');
  assert.deepEqual(top.map((o) => o.area), ['earned', 'corporate', 'major']);
});

test('top three: Not sure or no answer changes nothing', () => {
  const s = withScores({ public: 3, major: 1, corporate: 0, employee: 2, earned: 1 });
  assert.deepEqual(opportunities(s, 'not_sure').map((o) => o.area), ['corporate', 'major', 'earned']);
  assert.deepEqual(opportunities(s, undefined).map((o) => o.area), ['corporate', 'major', 'earned']);
});

test('top three: unscored streams come after scored ones', () => {
  const top = opportunities(withScores({ public: 3, earned: 2 }), null);
  assert.deepEqual(top.map((o) => o.area), ['earned', 'public', 'major']);
});

// -------------------------------------------------------------- quick wins

const ids = (list, key = 'suggested') => list.filter((w) => w[key]).map((w) => w.id);

test('quick wins: nothing answered suggests nothing', () => {
  assert.deepEqual(ids(quickWins({})), []);
});

test('quick wins: suggested by the gaps they fill', () => {
  const got = ids(quickWins({ b3_donate: 'no', b5_offer: 'partly', b7_full_cost: 'not_sure', b8_impact: 'yes', b8_crm: 'yes' }));
  assert.deepEqual(got, ['donate_button', 'partnership_offer', 'pricing']);
});

test('quick wins: appetite questions suggest the event and the subsidiary', () => {
  assert.deepEqual(ids(quickWins({ b5_event: 'yes' })), ['flagship_event']);
  assert.deepEqual(ids(quickWins({ b7_appetite: 'partly', b7_subsidiary: 'no' })), ['subsidiary']);
  assert.deepEqual(ids(quickWins({ b7_appetite: 'yes', b7_subsidiary: 'yes' })), []);
});

test('quick wins: a CIC gets no Gift Aid, payroll or subsidiary, and the shorter wording', () => {
  const w = quickWins({ b3_gift_aid: 'no', b6_payroll: 'no', b7_appetite: 'yes', b7_subsidiary: 'no' }, 'cic');
  assert.deepEqual(ids(w), []);
  assert.equal(w.find((x) => x.id === 'subsidiary'), undefined);
  assert.equal(w.find((x) => x.id === 'monthly_gift_aid').text, 'Switch on monthly giving');
  const monthly = quickWins({ b3_monthly: 'no' }, 'cic');
  assert.deepEqual(ids(monthly), ['monthly_gift_aid']);
  assert.deepEqual(ids(quickWins({ b3_gift_aid: 'no' }, 'cio')), ['monthly_gift_aid']);
});

test('quick wins: Grow4mation’s ticks win over the suggestion', () => {
  const w = quickWins({ b3_donate: 'no' }, null, { donate_button: false, platform: true });
  assert.deepEqual(ids(w, 'chosen'), ['platform']);
  assert.deepEqual(ids(w), ['donate_button']);
});

// --------------------------------------------------------------- summary

test('summary puts it all together from a saved assessment', () => {
  const s = summary({
    part_a: { legal_form: 'cic', unrestricted_pct: 12, pending_bids: [{ amount: 5000 }] },
    part_b: { ...all('public', 'no'), b2_key_person: 'yes', b10_goal: '£50,000', b10_ready_stream: 'employee' },
    score_overrides: { readiness: { score: 2, reason: 'Good systems seen on the call' } },
  }, DAY);
  assert.equal(s.cic, true);
  assert.equal(s.scores.find((x) => x.area === 'public').score, 0);
  assert.equal(s.scores.find((x) => x.area === 'readiness').score, 2);
  assert.deepEqual(s.flags.filter((f) => f.on).map((f) => f.id), ['low_unrestricted', 'key_person']);
  assert.deepEqual(s.bids, { count: 1, total: 5000 });
  assert.equal(s.goal, 50000);
  assert.equal(s.opportunities[0].area, 'employee');
  assert.equal(s.opportunities[1].area, 'public');
});
