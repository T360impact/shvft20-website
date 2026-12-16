// Funding gap assessment: the question bank (portal/fga-questions.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PART_A, PART_A_FIELDS, PART_B, QUESTIONS, AREAS, FLAGS } from '../fga-questions.js';

test('every question has its own id', () => {
  const ids = [...PART_A_FIELDS, ...PART_B.flatMap((s) => s.questions.map((q) => q.id))];
  assert.equal(new Set(ids).size, ids.length);
});

test('Part A has exactly the fields the database accepts', () => {
  // The list in private.fga_clean_part_a (migration 20261216100000_funding_gap_assessments).
  assert.deepEqual(PART_A_FIELDS, ['org_name', 'contact_name', 'contact_role', 'form_date', 'legal_form', 'legal_form_other', 'annual_income',
    'paid_staff', 'volunteers', 'area_served', 'proudest_outcomes', 'income_mix', 'unrestricted_pct', 'biggest_funder_pct', 'funders',
    'ending_12m', 'pending_bids']);
  assert.equal(PART_A.length, 2);
});

test('each of the seven areas has one section and at least three scored questions', () => {
  for (const [area] of AREAS) {
    const sections = PART_B.filter((s) => s.area === area);
    assert.equal(sections.length, 1, area);
    assert.ok(sections[0].questions.filter((q) => q.scored).length >= 3, area);
  }
});

test('only tap questions are scored, and appetite and key-person questions are not', () => {
  for (const q of Object.values(QUESTIONS)) if (q.scored) assert.equal(q.kind, 'tap', q.id);
  for (const id of ['b5_event', 'b7_appetite', 'b2_key_person']) assert.ok(!QUESTIONS[id].scored, id);
});

test('Gift Aid and payroll giving are the charity-only questions', () => {
  assert.deepEqual(Object.values(QUESTIONS).filter((q) => q.charityOnly).map((q) => q.id), ['b3_gift_aid', 'b6_payroll']);
});

test('the key-person question raises the key-person flag', () => {
  assert.equal(QUESTIONS.b2_key_person.flag, 'key_person');
  assert.ok(FLAGS.some(([id]) => id === 'key_person'));
});
