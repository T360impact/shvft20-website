// Funding gap assessment: every question, taken from the Funding gap
// assessment form (Part A before the call, Part B on the call). The forms,
// the scoring, the summary and the CSV export all read from here, so the
// wording lives in one place. Plain data, no page code
// (portal/tests/fga.test.mjs).
//
// The pre-call form's answers are checked again by the database
// (public.fga_precall_save in the database repository). A Part A field
// added here must be added there too; the test compares the two lists.

/** @typedef {'yes' | 'partly' | 'no' | 'not_sure'} Tap */

/** The one-tap answers, and the points each scores. Not sure isn't counted. */
export const TAPS = /** @type {const} */ ([
  ['yes', 'Yes', 2], ['partly', 'Partly', 1], ['no', 'No', 0], ['not_sure', 'Not sure', null],
]);

export const LEGAL_FORMS = /** @type {const} */ ([
  ['cio', 'Registered charity (CIO)'], ['charitable_company', 'Charitable company'],
  ['unincorporated', 'Unincorporated charity'], ['cic', 'CIC'], ['other', 'Other'],
]);

/** Only registered charities can claim Gift Aid or take payroll giving. */
export const isCic = (/** @type {string | null | undefined} */ legalForm) => legalForm === 'cic';

export const INCOME_SOURCES = /** @type {const} */ ([
  ['contracts', 'Contracts and commissioning'], ['grants', 'Grants and trusts'], ['individual', 'Individual giving'],
  ['corporate', 'Corporate'], ['trading', 'Trading and earned income'], ['other', 'Other'],
]);

// ----------------------------------------------------------------- Part A

/**
 * Part A, filled in by the client before the call. Kinds: text, longtext,
 * date, money (whole pounds), count, pct (0 to 100), choice, tap, and the
 * three tables (income, funders, bids).
 * @type {Array<{ id: string, title: string, intro?: string, fields: Array<{ id: string, label: string, kind: string, hint?: string, options?: ReadonlyArray<readonly [string, string]>, required?: boolean }> }>}
 */
export const PART_A = [
  { id: 'a1', title: 'A1. Your organisation', fields: [
    { id: 'org_name', label: 'Organisation', kind: 'text', required: true },
    { id: 'contact_name', label: 'Your name', kind: 'text' },
    { id: 'contact_role', label: 'Your role', kind: 'text' },
    { id: 'form_date', label: 'Date', kind: 'date' },
    { id: 'legal_form', label: 'Legal form', kind: 'choice', options: LEGAL_FORMS, required: true },
    { id: 'legal_form_other', label: 'If other, what is it?', kind: 'text' },
    { id: 'annual_income', label: 'Annual income (£)', kind: 'money', hint: 'From your last accounts' },
    { id: 'paid_staff', label: 'Paid staff', kind: 'count' },
    { id: 'volunteers', label: 'Volunteers', kind: 'count' },
    { id: 'area_served', label: 'Area and communities you serve', kind: 'longtext' },
    { id: 'proudest_outcomes', label: 'The 3 outcomes you are proudest of', kind: 'longtext' },
  ] },
  { id: 'a2', title: 'A2. Your income and funders', fields: [
    { id: 'income_mix', label: 'Roughly what share of your income comes from each source?', kind: 'income',
      hint: 'Percentages should add up to about 100%. Amounts in pounds are optional.' },
    { id: 'unrestricted_pct', label: 'Share of your income that is unrestricted (%)', kind: 'pct',
      hint: 'Money you can spend on anything, including core staff and running costs' },
    { id: 'biggest_funder_pct', label: 'Share of your income from your single biggest funder (%)', kind: 'pct' },
    { id: 'funders', label: 'Current funders and contracts', kind: 'funders' },
    { id: 'ending_12m', label: 'Do any contracts or grants end in the next 12 months?', kind: 'tap', hint: 'If yes, give their end dates in the table above' },
    { id: 'pending_bids', label: 'Bids awaiting a decision', kind: 'bids',
      hint: 'Applications submitted, or at second stage, that have not been decided yet' },
  ] },
];

/** Every Part A field id, in order. */
export const PART_A_FIELDS = PART_A.flatMap((s) => s.fields.map((f) => f.id));

/** Columns of the Part A tables, and the most rows each may have. */
export const TABLES = {
  funders: { max: 30, columns: [['name', 'Funder or contract', 'text'], ['restriction', 'Restricted or unrestricted', 'choice'], ['amount', 'Amount a year (£)', 'money'], ['end_date', 'End date', 'date']] },
  bids: { max: 30, columns: [['funder', 'Funder', 'text'], ['project', 'Programme or project', 'text'], ['amount', 'Amount (£)', 'money'], ['decision_date', 'Decision date', 'date']] },
};
export const RESTRICTIONS = /** @type {const} */ ([['restricted', 'Restricted'], ['unrestricted', 'Unrestricted']]);

// ----------------------------------------------------------------- Part B

/** The seven scored areas, in the summary's order. */
export const AREAS = /** @type {const} */ ([
  ['strategy', 'Strategy and governance'], ['public', 'Public giving'], ['major', 'Major donors and philanthropy'],
  ['corporate', 'Corporate partnerships'], ['employee', 'Employee giving'], ['earned', 'Earned income and trading'],
  ['readiness', 'Readiness'],
]);

/** The five income streams a client can say they feel most ready to try. */
export const STREAMS = /** @type {const} */ ([
  ['public', 'Public giving'], ['major', 'Major donors'], ['corporate', 'Corporate'],
  ['employee', 'Employee giving'], ['earned', 'Earned income'], ['not_sure', 'Not sure yet'],
]);

/**
 * A Part B question. kind 'tap' is a one-tap Yes / Partly / No / Not sure.
 * scored: counts towards the section's area. charityOnly: greyed out, and
 * not counted, for a CIC. flag: answering Yes raises that risk flag.
 * @typedef {{ id: string, label: string, kind: string, hint?: string, scored?: boolean, charityOnly?: boolean, flag?: string, options?: ReadonlyArray<readonly [string, string]> }} Question
 * @typedef {{ id: string, title: string, intro?: string, area?: string, notes: boolean, questions: Question[] }} Section
 */

/** @type {Section[]} */
export const PART_B = [
  { id: 'b0', title: 'About the call', notes: false, questions: [
    { id: 'speaking_with', label: 'Speaking with', kind: 'text' },
    { id: 'call_date', label: 'Date of call', kind: 'date' },
    { id: 'consultant', label: 'Consultant', kind: 'text' },
  ] },
  { id: 'b1', title: 'B1. Opening', notes: true, questions: [
    { id: 'b1_goals', label: 'What would you like to get from this conversation today?', kind: 'longtext', hint: 'Ask this first, then let them talk' },
  ] },
  { id: 'b2', title: 'B2. Funding strategy and governance', area: 'strategy', notes: true, questions: [
    { id: 'b2_strategy', label: 'Is there a written fundraising strategy?', kind: 'tap', scored: true },
    { id: 'b2_board', label: 'Does the board own it and review income regularly?', kind: 'tap', scored: true },
    { id: 'b2_named_lead', label: 'Is someone named as responsible for income generation?', kind: 'tap', scored: true },
    { id: 'b2_targets', label: 'Do they have income targets by stream?', kind: 'tap', scored: true },
    { id: 'b2_who_leads', label: 'Who leads on income, and how much of their time goes on it?', kind: 'longtext' },
    { id: 'b2_unfunded', label: 'Which core costs and roles have no funding?', kind: 'longtext',
      hint: 'For example an office manager, staff pay between projects, premises, redundancy cover' },
    { id: 'b2_key_person', label: 'Do most funder relationships and fundraising depend on the founders?', kind: 'tap', flag: 'key_person',
      hint: 'Key-person risk. Not scored; Yes is a risk flag' },
  ] },
  { id: 'b3', title: 'B3. Public giving', area: 'public', notes: true, questions: [
    { id: 'b3_donate', label: 'Is there a Donate button on the website, and does it work?', kind: 'tap', scored: true, hint: 'Check it live on the call if you can' },
    { id: 'b3_monthly', label: 'Can people set up monthly giving?', kind: 'tap', scored: true },
    { id: 'b3_gift_aid', label: 'Do they claim Gift Aid?', kind: 'tap', scored: true, charityOnly: true,
      hint: 'Registered charities and CIOs only. CICs cannot claim Gift Aid.' },
    { id: 'b3_platform', label: 'Do they use JustGiving, Enthuse or a similar platform?', kind: 'tap', scored: true },
    { id: 'b3_appeals', label: 'Do they run appeals, challenge events or community fundraising?', kind: 'tap', scored: true },
  ] },
  { id: 'b4', title: 'B4. Philanthropy, major donors and profile', area: 'major', notes: true, questions: [
    { id: 'b4_major', label: 'Any relationships with individuals giving £1,000 or more?', kind: 'tap', scored: true },
    { id: 'b4_legacy', label: 'Any gifts in wills (legacy) messaging?', kind: 'tap', scored: true },
    { id: 'b4_trustees', label: 'Do trustees open doors to their own networks?', kind: 'tap', scored: true },
    { id: 'b4_profile', label: 'Any high-profile supporters, ambassadors or patrons?', kind: 'tap', scored: true },
    { id: 'b4_partner_charities', label: 'Any partner charities they could raise money with?', kind: 'tap', scored: true },
    { id: 'b4_who', label: 'Who are they?', kind: 'longtext', hint: 'Names, how they are connected, what they have given or offered' },
  ] },
  { id: 'b5', title: 'B5. Corporate partnerships', area: 'corporate', notes: true, questions: [
    { id: 'b5_partners', label: 'Any current business partners or sponsors?', kind: 'tap', scored: true },
    { id: 'b5_mapped', label: 'Have they mapped local businesses that share their values or serve their community?', kind: 'tap', scored: true },
    { id: 'b5_offer', label: 'Do they have a partnership offer, saying what a business gets in return?', kind: 'tap', scored: true },
    { id: 'b5_event', label: 'Would they run a flagship annual event for businesses, such as a gala or auction?', kind: 'tap', hint: 'Appetite only, not scored' },
    { id: 'b5_businesses', label: 'Businesses worth approaching', kind: 'longtext', hint: 'Names that come up on the call' },
  ] },
  { id: 'b6', title: 'B6. Employee giving', area: 'employee', notes: true, questions: [
    { id: 'b6_payroll', label: 'Any payroll giving set up?', kind: 'tap', scored: true, charityOnly: true, hint: 'Registered charities and CIOs only' },
    { id: 'b6_match', label: 'Do any employers match their staff’s fundraising?', kind: 'tap', scored: true },
    { id: 'b6_volunteering', label: 'Any staff volunteering links with local employers?', kind: 'tap', scored: true },
    { id: 'b6_coty', label: 'Are they on, or have they applied to, any Charity of the Year shortlist?', kind: 'tap', scored: true },
  ] },
  { id: 'b7', title: 'B7. Earned income and trading', area: 'earned', notes: true,
    intro: 'Selling services to schools, councils and others, paid classes, agency-type services.', questions: [
      { id: 'b7_services', label: 'Do they sell services to schools, councils or other organisations?', kind: 'tap', scored: true },
      { id: 'b7_classes', label: 'Do they run paid classes, courses, tickets or hire?', kind: 'tap', scored: true },
      { id: 'b7_full_cost', label: 'Do their prices cover full costs, including staff time and overheads?', kind: 'tap', scored: true },
      { id: 'b7_subsidiary', label: 'Do they have a trading subsidiary?', kind: 'tap', scored: true,
        hint: 'A separate company for commercial income, usually needed by a charity once trading goes beyond its charitable purpose' },
      { id: 'b7_appetite', label: 'Would they consider setting one up, or growing trading?', kind: 'tap', hint: 'Appetite only, not scored' },
      { id: 'b7_what_sell', label: 'What could they sell, and to whom?', kind: 'longtext' },
    ] },
  { id: 'b8', title: 'B8. Readiness to fundraise', area: 'readiness', notes: true, questions: [
    { id: 'b8_crm', label: 'Do they have a supporter database or CRM?', kind: 'tap', scored: true },
    { id: 'b8_impact', label: 'Do they have impact data and case studies they can use?', kind: 'tap', scored: true },
    { id: 'b8_photos', label: 'Do they have photos and stories with consent to use them?', kind: 'tap', scored: true },
    { id: 'b8_social', label: 'Do they have active social media or a newsletter?', kind: 'tap', scored: true },
    { id: 'b8_contacts', label: 'Number of supporter contacts', kind: 'count' },
    { id: 'b8_reach', label: 'Social media and newsletter reach', kind: 'text', hint: 'Followers, subscribers, open rate' },
    { id: 'b8_barriers', label: 'What has stopped them so far?', kind: 'multi', options: [
      ['time', 'Time'], ['skills', 'Skills'], ['confidence', 'Confidence'], ['board', 'Board appetite'], ['budget', 'Budget'],
      ['systems', 'Systems'], ['didnt_know', 'Didn’t know it was possible']] },
  ] },
  { id: 'b9', title: 'B9. Growth plans', notes: true, questions: [
    { id: 'b9_growth', label: 'Do they want to grow or take their model to other areas?', kind: 'longtext',
      hint: 'For example other boroughs, new services, a bigger base' },
    { id: 'b9_blockers', label: 'What is stopping them?', kind: 'multi', options: [
      ['unrestricted', 'Unrestricted funding'], ['premises', 'Premises'], ['capacity', 'Staff capacity'],
      ['leadership', 'Leadership time'], ['partners', 'Partners'], ['evidence', 'Evidence of impact']] },
  ] },
  { id: 'b10', title: 'B10. Close the call', notes: true, questions: [
    { id: 'b10_goal', label: 'Income goal for the next 2 years (£)', kind: 'money' },
    { id: 'b10_ready_stream', label: 'Which stream do they feel most ready to try first?', kind: 'choice', options: STREAMS },
    { id: 'b10_next_steps', label: 'Agreed next steps', kind: 'longtext' },
  ] },
];

/** Every Part B question by id. */
export const QUESTIONS = Object.fromEntries(PART_B.flatMap((s) => s.questions.map((q) => [q.id, { ...q, section: s.id, area: s.area }])));

// ---------------------------------------------------------------- summary

/** The risk flags, in the form's order. */
export const FLAGS = /** @type {const} */ ([
  ['one_funder', 'One funder provides over 40% of income'],
  ['ending_12m', 'Contracts or grants end in the next 12 months'],
  ['bid_reliant', '80% or more of income comes from contracts, bids and grants'],
  ['low_unrestricted', 'Under 20% of income is unrestricted'],
  ['key_person', 'Most funder relationships depend on the founders'],
]);

/** The quick wins, in the form's order. charityOnly ones aren't offered to a CIC. */
export const QUICK_WINS = /** @type {const} */ ([
  { id: 'donate_button', text: 'Add a working Donate button to the website homepage and menu' },
  { id: 'monthly_gift_aid', text: 'Switch on monthly giving and register with HMRC for Gift Aid (charities and CIOs only)', cicText: 'Switch on monthly giving' },
  { id: 'platform', text: 'Set up a JustGiving or Enthuse page' },
  { id: 'introductions', text: 'Ask trustees and high-profile supporters for introductions, and add a gifts in wills page' },
  { id: 'partnership_offer', text: 'Write a one-page partnership offer for local businesses' },
  { id: 'flagship_event', text: 'Scope a flagship annual event for businesses, such as a gala or auction' },
  { id: 'payroll_coty', text: 'Register with a Payroll Giving agency and apply to Charity of the Year schemes', cicText: 'Apply to Charity of the Year schemes' },
  { id: 'pricing', text: 'Review prices so services cover staff time and overheads' },
  { id: 'subsidiary', text: 'Take advice on setting up a trading subsidiary' },
  { id: 'case_studies', text: 'Write up 3 short case studies and start a simple supporter database' },
]);

export const STATUSES = /** @type {const} */ ([
  ['draft', 'Draft'], ['sent', 'Form sent'], ['client_replied', 'Form returned'], ['on_call', 'On the call'], ['complete', 'Complete'],
]);
