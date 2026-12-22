import test from 'node:test';
import assert from 'node:assert/strict';
import { clearNames, targetGroups, looksLike } from '../calc.js';

const K = (id, org, section, label, year, target, period = 'year') => ({ id, organisation_id: org, section, label, year, target, period });

test('one name in both offers says which offer; other names are left alone', () => {
  const out = clearNames([K('1', null, 'Universal offer: outputs', 'People engaged', 1, 225), K('2', null, 'Targeted offer: outputs', 'People engaged', 1, 139),
    K('3', null, 'Targeted offer: outputs', 'Trips', 1, 23), K('4', 'a', 'KPIs', 'People engaged', 1, 30)]);
  assert.deepEqual(out.map((k) => k.label), ['People engaged (universal offer)', 'People engaged (targeted offer)', 'Trips', 'People engaged']);
});

test('years sit together, and each section is its own target', () => {
  const g = targetGroups([K('2', null, 'T', 'Trips', 2, 25), K('1', null, 'T', 'Trips', 1, 23), K('3', null, 'U', 'Trips', 1, 39)]);
  assert.deepEqual(g.map((x) => x.rows.map((r) => r.id)), [['1', '2'], ['3']]);
});

test('a link is suggested only for one target with the same figure every year', () => {
  const [whole, partner] = [targetGroups([K('1', null, 'T', 'Outreach', 1, 536), K('2', null, 'T', 'Outreach', 2, 602), K('3', null, 'T', 'Trips', 1, 536)]),
    targetGroups([K('4', 'a', 'KPIs', 'Hours', 1, 536), K('5', 'a', 'KPIs', 'Hours', 2, 602)])];
  assert.equal(looksLike(partner[0], whole)?.label, 'Outreach');
  assert.equal(looksLike(targetGroups([K('6', 'a', 'KPIs', 'Hours', 1, 536)])[0], whole), null);
});
