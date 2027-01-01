// Navigation tests. Run: node --test website/portal/tests/nav.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowed, sidebar, reachable, tabsFor, landing, isConvenor, PAGES, teamOrg } from '../nav.js';

// The sidebar as it was before it was grouped (every page the person may
// open, People only for the lead), frozen here to compare against.
const OLD = {
  master: ['lead'], programme: ['accountable_body'], mine: ['accountable_body', 'partner_manager', 'hub_worker', 'org_admin', 'finance', 'reporting'],
  bid: ['lead', 'accountable_body', 'partner_manager'], dashboard: ['lead', 'accountable_body', 'partner_manager', 'hub_worker', 'funder_observer', 'youth_voice'],
  shared: ['associate'], hub: 'all', agreements: ['lead', 'accountable_body', 'partner_manager', 'funder_observer'],
  targets: ['lead', 'accountable_body', 'partner_manager', 'org_admin', 'finance'], progress: ['lead', 'accountable_body', 'partner_manager', 'org_admin', 'reporting'],
  uploads: ['lead', 'accountable_body', 'partner_manager', 'org_admin', 'reporting'], reporting: ['lead', 'accountable_body', 'partner_manager', 'org_admin', 'reporting'],
  profile: ['lead', 'accountable_body', 'partner_manager', 'org_admin', 'finance', 'reporting', 'hub_worker', 'associate'], organisations: ['lead'],
  compliance: ['lead', 'accountable_body'], returns: ['lead', 'accountable_body', 'partner_manager', 'funder_observer'], risks: ['lead', 'accountable_body', 'partner_manager', 'hub_worker'], team: ['lead'],
};
const OLD_BID = ['bid', 'targets', 'hub', 'agreements', 'team'];
function oldVisible(ctx) {
  return Object.keys(OLD).filter((key) => {
    const roles = OLD[key];
    if ((key === 'mine' || key === 'profile') && !ctx.orgId && !ctx.isAdmin) return false;
    if (ctx.consortium.stage !== 'live' && !OLD_BID.includes(key)) return false;
    if (ctx.consortium.stage === 'live' && key === 'bid' && !(ctx.seesAll && ctx.consortium.bid_deadline)) return false;
    if (key === 'team' && !ctx.manages) return false;
    if (ctx.role === 'associate') return roles === 'all' || roles.includes('associate');
    return roles === 'all' || roles.includes(ctx.role) || ctx.extraRoles.some((r) => roles.includes(r)) || ctx.isAdmin;
  });
}

const ctxFor = (role, extraRoles = [], stage = 'live', o = {}) => ({
  consortium: { id: 'c1', stage, bid_deadline: o.bidDeadline ?? '2026-01-01' }, role, extraRoles, orgId: o.orgId === undefined ? 'org1' : o.orgId,
  isAdmin: !!o.isAdmin, seesAll: !!o.isAdmin || ['lead', 'accountable_body'].includes(role), manages: !!o.isAdmin || role === 'lead', lw: { roles: role === 'lead' ? ['lead'] : [] } });
const PEOPLE = [
  ['lead'], ['accountable_body'], ['accountable_body', ['finance', 'reporting']], ['partner_manager'], ['partner_manager', ['org_admin']], ['partner_manager', ['finance']],
  ['partner_manager', ['reporting', 'safeguarding']], ['hub_worker'], ['hub_worker', ['reporting']], ['funder_observer'], ['youth_voice'], ['associate'], ['associate', ['org_admin']],
  ['platform_admin', [], { isAdmin: true, orgId: null }], ['lead', [], { isAdmin: true }],
];

test('every page someone could reach before is still reachable after the regrouping', () => {
  for (const stage of ['live', 'bid', 'submitted']) {
    for (const [role, extra = [], o = {}] of PEOPLE) {
      const ctx = ctxFor(role, extra, stage, o);
      const now = reachable(ctx);
      // 21 December 2026: delivery partners' menu was simplified on purpose (three levels of access).
      const dropped = ['partner_manager', 'hub_worker'].includes(role) ? ['targets', 'risks', 'dbs', 'bid'] : [];
      // Grow4mation's menu has no "My organisation" or "Shared with us" (they are for partners).
      if (ctx.manages) dropped.push('mine', 'profile', 'shared');
      for (const key of oldVisible(ctx)) if (!dropped.includes(key) || (allowed(key, ctx) && !ctx.manages)) assert.ok(now.has(key), `${role}+${extra.join('+')} in a ${stage} workspace can no longer reach "${key}"`);
    }
  }
});

test('nobody gains a page they could not open before (apart from the new ones)', () => {
  const NEW = ['setup', 'programmes', 'plan', 'glance', 'partner', 'results', 'documents', 'budget'];
  for (const stage of ['live', 'bid']) {
    for (const [role, extra = [], o = {}] of PEOPLE) {
      const ctx = ctxFor(role, extra, stage, o);
      const before = new Set(oldVisible(ctx));
      // Signing (5 November 2026) is open to everyone: anyone can be asked to sign.
      for (const key of reachable(ctx)) if (key !== 'lw' && key !== 'dbs' && key !== 'signing' && !NEW.includes(key) && !(key === 'organisations' && stage === 'bid')) assert.ok(before.has(key), `${role} in ${stage} newly reaches "${key}"`);
      if (reachable(ctx).has('plan')) assert.ok(role === 'lead' || o.isAdmin, `${role} must not reach the Programme page`);
      if (reachable(ctx).has('documents')) assert.ok(ctx.seesAll, `${role} must not reach the consortium's documents`);
      if (reachable(ctx).has('budget')) assert.ok(ctx.seesAll || role === 'accountable_body' || extra.some((r) => ['org_admin', 'finance'].includes(r)), `${role} must not reach the budget`);
      if (reachable(ctx).has('setup')) assert.ok(role === 'lead' || o.isAdmin, `${role} must not reach setup`);
      if (reachable(ctx).has('programmes')) assert.ok(!['funder_observer', 'youth_voice', 'associate'].includes(role), `${role} must not reach programmes`);
    }
  }
});

test('a short menu for each level; pages that belong together are tabs', () => {
  const names = (ctx) => sidebar(ctx).flatMap((g) => g.items.map((i) => i.label));
  const lead = ctxFor('lead');
  assert.deepEqual(names(lead), ['Dashboard', 'Programme', 'Partners', 'Reporting', 'Risks', 'Bid readiness', 'This week', 'Operations', 'Consortium', 'To do'].filter((n) => n !== 'Bid readiness' || allowed('bid', lead)));
  assert.equal(sidebar(lead)[0].items[0].href, '#/c/c1/glance', 'everyone\'s Dashboard opens at a glance');
  assert.deepEqual(tabsFor('master', lead).map((t) => t.key), [], 'the Dashboard is one page');
  assert.deepEqual(tabsFor('team', lead).map((t) => t.key), ['partner', 'organisations', 'agreements', 'compliance', 'dbs'], 'People sits with Organisations, Signing with Agreements');
  const partner = ctxFor('partner_manager', ['org_admin']);
  assert.deepEqual(names(partner), ['Dashboard', 'My organisation', 'Reporting']);
  assert.deepEqual(tabsFor('mine', partner).map((t) => t.key), ['partner', 'returns', 'uploads', 'mine', 'budget', 'agreements', 'profile', 'dbs']);
  assert.deepEqual(tabsFor('glance', partner), [], 'a partner\'s Dashboard is one page, summary included');
  assert.equal(sidebar(partner)[0].items[0].href, '#/c/c1/glance');
  const ab = ctxFor('accountable_body');
  assert.deepEqual(names(ab).slice(0, 5), ['Dashboard', 'Partners', 'Reporting', 'Risks', 'My organisation']);
  assert.ok(tabsFor('returns', ab).some((t) => t.key === 'returns'), 'the consortium lead reviews returns under Reporting');
  assert.deepEqual(names(ctxFor('associate')), ['Dashboard']);
  const bid = ctxFor('lead', [], 'bid');
  assert.deepEqual(sidebar(bid)[0].items.map((i) => i.label), ['Overview', 'Summary', 'Requirements', 'Documents', 'Signing', 'Partners', 'Set-up checklist', 'Convert to consortium']);
});

test('a partner with one workspace lands inside it; leads and staff land on Home', () => {
  const one = [{ consortium_id: 'c1', role: 'partner_manager' }];
  assert.equal(landing({}, one), '#/c/c1');
  assert.equal(landing({}, [...one, { consortium_id: 'c2', role: 'partner_manager' }]), null);
  assert.equal(landing({}, [{ consortium_id: 'c1', role: 'lead' }]), null);
  assert.equal(landing({ is_platform_admin: true }, one), null);
});

test('a partner never sees Start a bid or Set up a consortium', () => {
  for (const role of ['accountable_body', 'partner_manager', 'hub_worker', 'funder_observer', 'youth_voice', 'associate']) {
    assert.equal(isConvenor({}, [{ consortium_id: 'c1', role }, { consortium_id: 'c2', role }]), false, role);
  }
  assert.equal(isConvenor({}, [{ consortium_id: 'c1', role: 'lead' }]), false, 'a project lead does not create projects');
  assert.equal(isConvenor({ is_platform_admin: true }, []), true);
});

test('pages that became tabs keep their own routes', () => {
  for (const key of ['master', 'progress', 'programme', 'profile', 'team']) assert.ok(PAGES[key], key);
  assert.ok(allowed('progress', ctxFor('partner_manager')) && allowed('team', ctxFor('lead')));
});

test('the DBS register: the lead team and organisation admins in a live workspace, never funders, youth voice, hub workers, associates or a plain partner manager', () => {
  const yes = [['lead'], ['accountable_body'], ['partner_manager', ['safeguarding']], ['hub_worker', ['org_admin']], ['hub_worker', ['safeguarding']], ['platform_admin', [], { isAdmin: true, orgId: null }]];
  const no = [['partner_manager'], ['partner_manager', ['reporting']], ['hub_worker'], ['hub_worker', ['reporting']], ['funder_observer'], ['youth_voice'], ['associate'], ['associate', ['org_admin']]];
  for (const [role, extra = [], o = {}] of yes) assert.ok(reachable(ctxFor(role, extra, 'live', o)).has('dbs'), `${role}+${extra.join('+')} should reach the DBS register`);
  for (const [role, extra = [], o = {}] of no) assert.ok(!allowed('dbs', ctxFor(role, extra, 'live', o)), `${role}+${extra.join('+')} must not open the DBS register`);
  assert.ok(!allowed('dbs', ctxFor('lead', [], 'bid')), 'a bid workspace has no DBS register');
});

test('three levels: Grow4mation sets up, the consortium lead oversees, a delivery partner gets a simple menu', () => {
  const partner = reachable(ctxFor('partner_manager', ['reporting'], 'live'));
  for (const k of ['glance', 'dashboard', 'hub', 'mine', 'uploads', 'progress', 'reporting', 'returns', 'signing']) assert.ok(partner.has(k), `a delivery partner should reach ${k}`);
  for (const k of ['setup', 'organisations', 'team', 'compliance', 'risks', 'targets', 'dbs', 'master']) assert.ok(!partner.has(k), `a delivery partner must not reach ${k}`);
  const lead = reachable(ctxFor('accountable_body', [], 'live'));
  for (const k of ['glance', 'dashboard', 'hub', 'uploads', 'reporting', 'returns', 'risks', 'compliance', 'agreements']) assert.ok(lead.has(k), `the consortium lead should reach ${k}`);
  for (const k of ['setup', 'organisations', 'team']) assert.ok(!lead.has(k), `the consortium lead must not reach ${k}`);
  for (const k of ['setup', 'organisations', 'team', 'programmes']) assert.ok(allowed(k, ctxFor('lead', [], 'live')), `Grow4mation should reach ${k}`);
  assert.ok(allowed('budget', ctxFor('partner_manager', ['finance'], 'live')), 'a partner\'s finance person sees their budget');
  assert.ok(!allowed('budget', ctxFor('partner_manager', [], 'live')), 'other partner staff don\'t');
});

test('staff admins reach every page the Grow4mation team does, in a project they were not added to', () => {
  for (const stage of ['live', 'bid']) {
    const team = reachable(ctxFor('lead', [], stage));
    const staff = reachable({ ...ctxFor('lead', [], stage, { isAdmin: true }), orgId: null });
    for (const key of team) assert.ok(staff.has(key), `staff should reach ${key} in ${stage}`);
  }
});

test('staff act for Grow4mation itself, never another organisation wrongly put on its team', () => {
  const us = { id: 'g', name: 'Grow4mation', relationship: 'shvft_team' };
  const wrong = { id: 'w', name: 'A Partner', relationship: 'shvft_team' };
  assert.equal(teamOrg([wrong, { id: 'p', name: 'P', relationship: 'delivery_partner' }, us]).id, 'g');
  assert.equal(teamOrg([{ ...us, removed_at: '2026-12-01' }]), null);
});

test('someone who is only in Athlete Lab goes straight to it', () => {
  assert.equal(landing({}, [], true), '#/work');
  assert.equal(landing({}, [], false), null);
  assert.equal(landing({}, [{ consortium_id: 'c1', role: 'partner_manager' }], true), null, 'in Athlete Lab and a project: they choose on Home');
  assert.equal(landing({}, [{ consortium_id: 'c1', role: 'partner_manager' }], false), '#/c/c1');
  assert.equal(landing({ is_platform_admin: true }, [], true), null);
});
