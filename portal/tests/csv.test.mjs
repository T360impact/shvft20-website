// CSV for every download (portal/csv.js) and the funding gap export (portal/fga-export.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, csvText } from '../csv.js';
import { answerRows, answerText, csvName } from '../fga-export.js';
import { PART_A, PART_B } from '../fga-questions.js';

test('cells that a spreadsheet would run as a formula are made plain text', () => {
  assert.equal(csvCell('=HYPERLINK("http://x","click")'), `"'=HYPERLINK(""http://x"",""click"")"`);
  assert.equal(csvCell('+44 20 7946 0000'), "'+44 20 7946 0000");
  assert.equal(csvCell('-2+3'), "'-2+3");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell('\t=1'), "'\t=1");
  assert.equal(csvCell('\r=1'), `"'\r=1"`);
});

test('plain numbers, negatives included, are left alone', () => {
  assert.equal(csvCell(-5), '-5');
  assert.equal(csvCell('-12.5'), '-12.5');
  assert.equal(csvCell(0), '0');
  assert.equal(csvCell('£1,000'), '"£1,000"');
});

test('quoting: commas, quotes and line breaks', () => {
  assert.equal(csvCell('a, b'), '"a, b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('two\nlines'), '"two\nlines"');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(undefined), '');
});

test('csvText: header from the first row, CRLF between rows, header made safe too', () => {
  assert.equal(csvText([{ a: 1, '=b': 'x' }, { a: 2, '=b': '=y' }]), "a,'=b\r\n1,x\r\n2,'=y");
  assert.equal(csvText([]), '');
});

test('export: every question has a row, answered or not', () => {
  const rows = answerRows({});
  const b = rows.filter((r) => r.Part === 'B');
  const qs = PART_B.flatMap((s) => s.questions).length + PART_B.filter((s) => s.notes).length;
  assert.equal(b.length, qs);
  // Part A: plain fields, six income sources, one row each for the empty tables.
  const plain = PART_A.flatMap((s) => s.fields).filter((f) => !['income', 'funders', 'bids'].includes(f.kind)).length;
  assert.equal(rows.filter((r) => r.Part === 'A').length, plain + 6 + 2);
  assert.deepEqual(Object.keys(rows[0]), ['Part', 'Section', 'Question', 'Answer']);
});

test('export: answers in words, tables a row each, and the summary at the end', () => {
  const rows = answerRows({
    part_a: { org_name: 'Test Trust', legal_form: 'cic', annual_income: 120000, unrestricted_pct: 15,
      income_mix: { grants: { pct: 60, amount: 72000 } },
      funders: [{ name: 'Council', restriction: 'restricted', amount: 50000, end_date: '2027-03-31' }],
      pending_bids: [{ funder: 'Lottery', amount: '25,000' }] },
    part_b: { b2_strategy: 'partly', b8_barriers: ['time', 'skills'], b10_ready_stream: 'corporate', notes: { b3: 'Old PayPal page' }, b3_donate: 'no' },
    score_overrides: { readiness: { score: 2, reason: 'Good systems' } },
    follow_up_date: '2027-01-20',
  }, '2026-12-17');
  const find = (q) => rows.find((r) => r.Question === q)?.Answer;
  assert.equal(find('Legal form'), 'CIC');
  assert.equal(find('Annual income (£)'), '£120,000');
  assert.equal(find('Income from Grants and trusts'), '60%, £72,000');
  assert.equal(find('Funder 1'), 'Council, Restricted, £50,000, ends 2027-03-31');
  assert.equal(find('Bid 1'), 'Lottery, £25,000');
  assert.equal(rows.find((r) => r.Section === 'B3. Public giving' && r.Question === 'Notes').Answer, 'Old PayPal page');
  const scoreRows = rows.filter((r) => r.Section === 'Scores');
  assert.equal(scoreRows.length, 7);
  assert.equal(scoreRows[6].Answer, '2 of 3 (set by Grow4mation; worked out none: Good systems)');
  assert.match(find('Under 20% of income is unrestricted'), /^Yes\. Unrestricted: 15%/);
  assert.equal(find('Total awaiting a decision'), '£25,000 (1 bid)');
  assert.equal(rows.filter((r) => r.Section === 'Top opportunities')[0].Answer.startsWith('Corporate'), true);
  assert.equal(find('Follow-up date'), '2027-01-20');
  assert.ok(rows.some((r) => r.Section === 'Quick wins' && r.Question === 'Add a working Donate button to the website homepage and menu'));
});

test('export: a client who types a formula gets it as text in the file', () => {
  const text = csvText(answerRows({ part_a: { org_name: '=cmd|"/c calc"!A0' } }));
  assert.ok(text.includes(`"'=cmd|""/c calc""!A0"`));
  assert.ok(!/(^|,)=cmd/m.test(text));
});

test('answerText: taps, tick lists and blanks', () => {
  assert.equal(answerText({ kind: 'tap' }, 'not_sure'), 'Not sure');
  assert.equal(answerText({ kind: 'multi', options: [['a', 'Apple'], ['b', 'Pear']] }, ['b', 'a']), 'Pear; Apple');
  assert.equal(answerText({ kind: 'text' }, ''), '');
  assert.equal(answerText({ kind: 'multi' }, []), '');
});

test('csvName: tidy and safe', () => {
  assert.equal(csvName('St. Ann’s Youth / Trust', '2026-12-17'), 'funding-gap-st-ann-s-youth-trust-2026-12-17.csv');
  assert.equal(csvName('', '2026-12-17'), 'funding-gap-assessment-2026-12-17.csv');
  assert.equal(csvName('../../etc', '2026-12-17'), 'funding-gap-etc-2026-12-17.csv');
});
