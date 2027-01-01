// Navigation: which pages exist, who may open each, how the workspace
// sidebar groups them, which pages sit together as tabs, and where each
// person lands. Plain data and functions (no page code), so it can be
// tested on its own (tests/nav.test.mjs).

export const PD_ROLES = ['lead', 'accountable_body', 'partner_manager', 'hub_worker'];

// Every page, with the roles that may open it (main or extra role). These
// are the same as before the sidebar was grouped; pages that became tabs
// keep their own routes.
export const PAGES = {
  // Programme (21 December 2026): upload the programme sheet, check what was read, see the targets.
  // At a glance (21 December 2026): the whole project on one simple screen, for everyone in a live workspace.
  glance: { label: 'At a glance', icon: 'dashboard', mod: 'brand', roles: ['lead', 'accountable_body', 'partner_manager', 'hub_worker', 'org_admin', 'finance', 'reporting', 'safeguarding', 'funder_observer', 'youth_voice'] },
  // 22 December 2026: one page per partner; the consortium's own documents; where we are; the budget on its own.
  partner: { label: 'Partners', icon: 'partners', mod: 'governance', roles: ['lead', 'accountable_body', 'partner_manager', 'hub_worker', 'org_admin', 'finance', 'reporting'] },
  results: { label: 'Progress', icon: 'outcomes', mod: 'delivery', roles: ['lead', 'accountable_body', 'partner_manager', 'hub_worker', 'org_admin', 'reporting', 'funder_observer'] },
  documents: { label: 'Consortium documents', icon: 'governance', mod: 'governance', roles: ['lead', 'accountable_body'] },
  budget: { label: 'Budget', icon: 'finance', mod: 'finance', roles: ['lead', 'accountable_body', 'org_admin', 'finance'] },
  plan: { label: 'Programme', icon: 'requirements', mod: 'brand', roles: ['lead'] },
  master: { label: 'Master view', icon: 'governance', mod: 'brand', roles: ['lead'] },
  programme: { label: 'The programme', icon: 'finance', mod: 'finance', roles: ['accountable_body'] },
  mine: { label: 'My organisation', icon: 'home', mod: 'brand', roles: ['accountable_body', 'partner_manager', 'hub_worker', 'org_admin', 'finance', 'reporting'] },
  bid: { label: 'Bid readiness', icon: 'bids', mod: 'bids', roles: ['lead', 'accountable_body', 'partner_manager'] },
  dashboard: { label: 'Dashboard', icon: 'dashboard', mod: 'brand', roles: ['lead', 'accountable_body', 'partner_manager', 'hub_worker', 'funder_observer', 'youth_voice'] },
  shared: { label: 'Shared with us', icon: 'home', mod: 'brand', roles: ['associate'] },
  setup: { label: 'Set-up checklist', icon: 'requirements', mod: 'brand', roles: ['lead'] },
  hub: { label: 'Summary', icon: 'partners', mod: 'governance', roles: 'all' },
  // Partners sign their partner agreement here.
  agreements: { label: 'Agreements', icon: 'governance', mod: 'governance', roles: ['lead', 'accountable_body', 'partner_manager', 'funder_observer'] },
  // Electronic signing: everyone, since anyone can be asked to sign or acknowledge a policy. Each sees only what row level security lets them.
  signing: { label: 'Signing', icon: 'submitted', mod: 'governance', roles: 'all' },
  targets: { label: 'Targets', icon: 'finance', mod: 'finance', roles: ['lead', 'accountable_body', 'org_admin', 'finance'] },
  progress: { label: 'Progress', icon: 'outcomes', mod: 'delivery', roles: ['lead', 'accountable_body', 'partner_manager', 'org_admin', 'reporting'] },
  programmes: { label: 'Programmes', icon: 'sessions', mod: 'delivery', roles: ['lead', 'accountable_body', 'partner_manager', 'org_admin', 'reporting', 'hub_worker'] },
  uploads: { label: 'Weekly figures', icon: 'spreadsheet', mod: 'delivery', roles: ['lead', 'accountable_body', 'partner_manager', 'org_admin', 'reporting'] },
  reporting: { label: 'Reporting', icon: 'requirements', mod: 'delivery', roles: ['lead', 'accountable_body', 'partner_manager', 'org_admin', 'reporting'] },
  profile: { label: 'Our profile', icon: 'partners', mod: 'governance', roles: ['lead', 'accountable_body', 'partner_manager', 'org_admin', 'finance', 'reporting', 'hub_worker', 'associate'] },
  organisations: { label: 'Organisations', icon: 'partners', mod: 'governance', roles: ['lead'] },
  compliance: { label: 'Compliance', icon: 'compliance', mod: 'compliance', roles: ['lead', 'accountable_body'] },
  // The DBS register: everyone for the lead team, own people for an organisation's admin or safeguarding contact.
  dbs: { label: 'DBS checks', icon: 'safeguarding', mod: 'compliance', roles: ['lead', 'accountable_body', 'org_admin', 'safeguarding'] },
  returns: { label: 'Returns', icon: 'returns', mod: 'compliance', roles: ['lead', 'accountable_body', 'partner_manager', 'funder_observer'] },
  risks: { label: 'Risks', icon: 'safeguarding', mod: 'compliance', roles: ['lead', 'accountable_body'] },
  team: { label: 'People', icon: 'people', mod: 'governance', roles: ['lead'] },
  // The lead team's private area: its own sidebar group.
  lw: { label: 'Lead Workspace', icon: 'governance', mod: 'brand', roles: 'lw' },
};

// A bid workspace has only the bid pages; a live consortium keeps its bid
// as a record for the lead and accountable body.
const BID_PAGES = ['bid', 'targets', 'hub', 'agreements', 'signing', 'team', 'organisations', 'setup'];

export function allowed(key, ctx) {
  const v = PAGES[key];
  if (!v || !ctx) return false;
  if (key === 'lw') return !!(ctx.lw?.roles?.length || ctx.staffSelf);
  // My organisation needs an organisation to show.
  if ((key === 'mine' || key === 'profile') && !ctx.orgId && !ctx.isAdmin) return false;
  if (key === 'partner' && !ctx.orgId && !ctx.seesAll) return false;
  const stage = ctx.consortium.stage;
  if (stage !== 'live' && !BID_PAGES.includes(key)) return false;
  if (stage === 'live' && key === 'bid' && !(ctx.seesAll && ctx.consortium.bid_deadline)) return false;
  // Associates see only what's meant for them; extra roles (org admin) don't widen it.
  if (ctx.role === 'associate') return v.roles === 'all' || v.roles.includes('associate');
  return v.roles === 'all' || v.roles.includes(ctx.role) || (ctx.extraRoles || []).some((r) => v.roles.includes(r)) || (ctx.isAdmin && v.roles !== PD_ROLES);
}

// The menu (21 December 2026): three levels, each a short list. Pages that
// belong together are tabs under one menu item; each page keeps its own route.
//   Grow4mation: Dashboard, Programme, Partners, Reporting, Risks.
//   Consortium lead: Dashboard, Partners, Risks, My organisation.
//   Delivery partner: Dashboard, My organisation.
export const level = (ctx) => (ctx.manages ? 'g4m' : ctx.role === 'accountable_body' ? 'lead'
  : ctx.role === 'associate' ? 'associate' : ['funder_observer', 'youth_voice'].includes(ctx.role) ? 'observer' : 'partner');

/** @type {Record<string, [string, string, string, string[][]][]>} */
const LIVE_MENU = {
  g4m: [
    ['dashboard', 'Dashboard', 'dashboard', [['glance', 'Dashboard']]],
    ['programme-setup', 'Programme', 'requirements', [['plan', 'Upload and check'], ['targets', 'Targets']]],
    ['partners', 'Partners', 'partners', [['partner', 'Partners'], ['organisations', 'Organisations and people'], ['agreements', 'Agreements and signing'], ['signing', 'Signing'], ['compliance', 'Compliance'], ['dbs', 'DBS checks']]],
    ['reports', 'Reporting', 'spreadsheet', [['results', 'Progress'], ['uploads', 'Weekly figures'], ['returns', 'Monthly returns'], ['budget', 'Budget']]],
    ['risks', 'Risks', 'safeguarding', [['risks', 'Risks']]],
  ],
  lead: [
    ['dashboard', 'Dashboard', 'dashboard', [['glance', 'Dashboard']]],
    ['partners', 'Partners', 'partners', [['partner', 'Partners'], ['targets', 'Targets'], ['documents', 'Consortium documents'], ['agreements', 'Agreements and signing'], ['signing', 'Signing'], ['compliance', 'Compliance'], ['dbs', 'DBS checks']]],
    ['reports', 'Reporting', 'spreadsheet', [['results', 'Progress'], ['returns', 'Monthly returns'], ['uploads', 'Weekly figures'], ['budget', 'Budget']]],
    ['risks', 'Risks', 'safeguarding', [['risks', 'Risks']]],
    ['mine', 'My organisation', 'home', [['mine', 'Overview'], ['profile', 'Profile']]],
  ],
  partner: [
    ['dashboard', 'Dashboard', 'dashboard', [['glance', 'Dashboard']]],
    ['mine', 'My organisation', 'home', [['partner', 'Our page'], ['returns', 'Monthly return'], ['uploads', 'Weekly figures'], ['progress', 'Monthly figures'], ['reporting', 'Reports'],
      ['mine', 'To do'], ['budget', 'Budget'], ['agreements', 'Agreements and signing'], ['signing', 'Signing'], ['profile', 'Profile'], ['dbs', 'DBS checks']]],
    ['reports', 'Reporting', 'spreadsheet', [['results', 'Progress']]],
  ],
  observer: [
    ['dashboard', 'Dashboard', 'dashboard', [['glance', 'Dashboard'], ['results', 'Progress'], ['returns', 'Returns'], ['agreements', 'Agreements and signing'], ['signing', 'Signing']]],
  ],
  associate: [
    ['shared', 'Dashboard', 'home', [['shared', 'Shared with us'], ['hub', 'Summary'], ['signing', 'Signing'], ['profile', 'Our profile']]],
  ],
};

const FALLBACK = { signing: 'agreements', progress: 'returns', reporting: 'returns' };

// The menu items this person sees, each with the tabs they may open.
export function menu(ctx) {
  // A bid workspace: only Partners has tabs (its organisations and people).
  /** @type {[string, string, string, string[][]][]} */
  const items = ctx.consortium.stage === 'live' ? LIVE_MENU[level(ctx)] : [['organisations', 'Partners', 'partners', [['organisations', 'Organisations'], ['team', 'People']]]];
  return items.map(([key, label, ic, tabs]) => ({ key, label, icon: ic,
    // Signing shows on the Agreements page, and figures go in on the monthly return: their own tabs
    // only for those who can't open that page.
    tabs: tabs.filter(([k]) => allowed(k, ctx) && !(FALLBACK[k] && allowed(FALLBACK[k], ctx))) }))
    .filter((m) => m.tabs.length);
}

// Which menu item a page sits under, for this person.
// Pages shown on another page (People with Organisations, Signing with
// Agreements, the summary editor with the Dashboard): opened on their own,
// they keep that page's place in the menu.
const HOME_OF = { progress: 'returns', reporting: 'returns', team: 'organisations', signing: 'agreements', hub: 'glance', setup: 'plan', programmes: 'plan', dashboard: 'glance', master: 'glance', programme: 'glance', documents: 'partner', targets: 'partner' };
const inMenu = (ctx, key) => {
  const has = (k) => menu(ctx).find((m) => m.tabs.some(([t]) => t === k));
  return has(key) || (HOME_OF[key] && has(HOME_OF[key]));
};
export function parentOf(key, ctx) {
  return inMenu(ctx, key)?.key || key;
}

export function tabsFor(key, ctx) {
  const m = inMenu(ctx, key);
  if (!m || m.tabs.length < 2) return [];
  return m.tabs.map(([k, label]) => ({ key: k, label, href: `#/c/${ctx.consortium.id}/${k}` }));
}

// The workspace sidebar. A live workspace: one short list (no group
// headings), then the bid record and the Lead workspace for those who have
// them. A bid workspace keeps its bid pages.
export function sidebar(ctx) {
  const c = ctx.consortium;
  const item = (key, label) => ({ key, label: label || PAGES[key].label, icon: PAGES[key].icon, mod: PAGES[key].mod, href: `#/c/${c.id}/${key}` });
  let out;
  if (c.stage === 'live') {
    out = [{ key: 'main', label: '', items: menu(ctx).map((m) => ({ key: m.key, label: m.label, icon: m.icon, mod: 'brand', href: `#/c/${c.id}/${m.tabs[0][0]}` })) }];
    if (allowed('bid', ctx)) out.push({ key: 'record', label: 'Bid record', items: [item('bid')] });
  } else {
    const items = [['bid', 'Overview'], ['hub', 'Summary'], ['targets', 'Requirements'], ['agreements', 'Documents'], ['signing'], ['organisations', 'Partners'], ['setup']];
    out = [{ key: 'bid', label: 'Bid', items: items.filter(([k]) => allowed(k, ctx)).map(([k, l]) => item(k, l)) }].filter((g) => g.items.length);
    // Converting a won bid is the lead's, from the bid itself.
    if (ctx.manages && c.stage !== 'lost' && out.length) out[0].items.push({ key: 'convert', label: 'Convert to consortium', icon: 'approved', mod: 'brand', href: `#/new/consortium/${c.id}` });
  }
  if (allowed('lw', ctx)) {
    const links = ctx.lw?.roles?.length ? [['week', 'This week', 'home'], ['operations', 'Operations', 'sessions'], ['consortium', 'Consortium', 'governance'], ['todo', 'To do', 'check']]
      : [['mine', 'My shifts', 'sessions']];
    out.push({ key: 'lw', label: 'Lead workspace', items: links.map(([k, label, ic]) => ({ key: `lw/${k}`, label, icon: ic, mod: 'brand', href: `#/c/${c.id}/lw/${k}` })) });
  }
  return out;
}

// Pages a sidebar link leads to, and the tabs and links on those pages.
// Used by the tests: every page someone could open before is still a
// click or two away.
export const LINKS = { compliance: ['profile', 'dbs'], organisations: ['profile', 'team'], shared: ['profile', 'hub'],
  // The Dashboard holds the summary and links to every target; the Programme page links to the weekly-figure settings.
  glance: ['hub', 'dashboard', 'master', 'programme', 'results'],
  partner: ['profile', 'targets', 'documents'], plan: ['programmes', 'setup'],
  // Shown on one page together.
  agreements: ['signing'],
  // The monthly return is where figures go in; Progress (the same figures, by spreadsheet) opens from it.
  returns: ['progress', 'reporting'] };
export function reachable(ctx) {
  const seen = new Set();
  const visit = (k) => {
    if (seen.has(k) || !allowed(k, ctx)) return;
    seen.add(k);
    for (const t of tabsFor(k, ctx)) visit(t.key);
    for (const l of LINKS[k] || []) visit(l);
  };
  for (const g of sidebar(ctx)) for (const i of g.items) if (PAGES[i.href.split('/')[3]]) visit(i.href.split('/')[3]);
  return seen;
}

// Grow4mation staff and consortium leads: the platform Home, with "Start a bid"
// and "Set up a consortium".
// Only Grow4mation platform administrators create projects; a project's own
// Grow4mation team runs that project only.
export const isConvenor = (profile, memberships) => !!profile?.is_platform_admin;

/** The organisation staff act for in a project they weren't added to: Grow4mation's own. */
export const teamOrg = (orgs) => { const t = orgs.filter((o) => o.relationship === 'shvft_team' && !o.removed_at);
  return t.find((o) => /^grow4mation$/i.test((o.name || '').trim())) || t[0] || null; };

// Where someone lands: anyone else with exactly one workspace goes straight in.
export function landing(profile, memberships, work = false) {
  if (isConvenor(profile, memberships) || (memberships || []).some((m) => m.role === 'lead')) return null;
  const ids = [...new Set((memberships || []).map((m) => m.consortium_id))];
  // Staff who are only in Athlete Lab go straight to their day; with a project too, they choose on Home.
  return work ? (ids.length ? null : '#/work') : ids.length === 1 ? `#/c/${ids[0]}` : null;
}
