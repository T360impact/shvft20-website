// Calculations and checks the portal's pages share, kept free of the page
// and the database client so they can be unit tested
// (portal/tests/calc.test.mjs).

// ------------------------------------------------------------------ dates

/** Whole days from today to a date (YYYY-MM-DD); negative once it's past.
 * @param {string | null | undefined} d @param {string} [from] today, YYYY-MM-DD */
export const daysUntil = (d, from = new Date().toISOString().slice(0, 10)) =>
  (d ? Math.round((+new Date(`${d}T12:00:00`) - +new Date(`${from}T12:00:00`)) / 864e5) : null);

/** How a due date reads: overdue in red, within a week in amber, later in blue.
 * @param {number} n days until it's due, from daysUntil */
export function dueState(n) {
  if (n < 0) return { tone: 'red', text: `${-n} day${n === -1 ? '' : 's'} overdue` };
  if (n <= 7) return { tone: 'amber', text: n === 0 ? 'Due today' : `Due in ${n} day${n === 1 ? '' : 's'}` };
  return { tone: 'blue', text: null };
}

/** A deadline countdown's colour: red under three days, amber under a week.
 * @param {number} n */
export const countdownTone = (n) => (n < 3 ? 'red' : n < 7 ? 'amber' : 'blue');

// ---------------------------------------------------------------- figures

/** Sum of the rows' amounts (strings from the database count as numbers).
 * @param {Array<{ amount: number | string | null }>} rows */
export const sumAmounts = (rows) => rows.reduce((s, r) => s + Number(r.amount), 0);

/** Actual as a percentage of target; 0 without a target.
 * @param {number} actual @param {number | null | undefined} target */
export const percentOf = (actual, target) => (target ? (100 * actual) / target : 0);

/** Whether the targeted share meets the funder's minimum: null when either is missing.
 * @param {number | null | undefined} share @param {number | null | undefined} min */
export const meetsMinimum = (share, min) => (share == null || min == null ? null : share >= min);

/** Whether a funding element's share keeps to its limit (a maximum or a minimum percentage).
 * @param {number} share @param {{ limit_kind: string, limit_pct: number }} e */
export const withinLimit = (share, e) => (e.limit_kind === 'max' ? share <= e.limit_pct : share >= e.limit_pct);

/** A live workspace's overall score as a status: 95 and over on track, 80 and over some concern.
 * @param {number | null | undefined} score */
export const scoreBand = (score) => (score == null ? 'not_started' : score >= 95 ? 'on_track' : score >= 80 ? 'concern' : 'behind');

// ---------------------------------------------------------------- uploads
// What each storage bucket accepts. The database sets the same types and
// sizes on the buckets (migration 20261104100000); checking here first gives
// a clear message instead of a storage error.

const MB = 1024 * 1024;
const DOCUMENT_TYPES = {
  pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic', heif: 'image/heif', webp: 'image/webp', gif: 'image/gif',
};
export const UPLOAD_RULES = {
  documents: { max: 25 * MB, types: DOCUMENT_TYPES, label: 'PDF, Word, Excel, CSV, PowerPoint, OpenDocument, text or a photo' },
  'lead-workspace': { max: 25 * MB, types: DOCUMENT_TYPES, label: 'PDF, Word, Excel, CSV, PowerPoint, OpenDocument, text or a photo' },
  // Files on a task in Athlete Lab (migration 20261231120000).
  work: { max: 25 * MB, types: DOCUMENT_TYPES, label: 'PDF, Word, Excel, CSV, PowerPoint, OpenDocument, text or a photo' },
  library: { max: 25 * MB, types: { ...DOCUMENT_TYPES, svg: 'image/svg+xml' }, label: 'PDF, Word, Excel, CSV, PowerPoint, OpenDocument, text or an image' },
  // Agreements to sign: a PDF, or a Word file the server converts (migration 20261105100000).
  agreements: { max: 25 * MB, types: { pdf: 'application/pdf', docx: DOCUMENT_TYPES.docx }, label: 'a PDF or a Word (.docx) file' },
  dbs: { max: 10 * MB, types: { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic', webp: 'image/webp' }, label: 'PDF or a photo' },
};

/** The content type to store a file under, or an error message saying why it can't be uploaded.
 * The type comes from the file's extension, so it matches the bucket's list
 * even when the browser reports none.
 * @param {string} bucket @param {{ name: string, size: number }} file
 * @returns {{ contentType: string } | { error: string }} */
export function checkUpload(bucket, file) {
  const rule = UPLOAD_RULES[bucket];
  if (!rule) return { error: 'Files can\'t be uploaded here.' };
  const ext = (file.name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
  const contentType = rule.types[ext];
  if (!contentType) return { error: `${file.name} can't be uploaded: choose ${rule.label}.` };
  if (!file.size) return { error: `${file.name} is empty.` };
  if (file.size > rule.max) return { error: `${file.name} is larger than ${rule.max / MB}MB.` };
  return { contentType };
}

// ------------------------------------------------------------- agreements

/** Fill a template's {{merge fields}}; fields with no value stay marked for the lead to fill.
 * @param {string} body @param {Record<string, string | null | undefined>} fields */
export const mergeTemplate = (body, fields) =>
  String(body ?? '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (fields[k] != null && String(fields[k]).trim() !== '' ? String(fields[k]) : m));

/** The merge fields still unfilled in a text. @param {string} text */
export const unfilledFields = (text) => [...new Set([...String(text ?? '').matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]))];

/** The register's filters: type, a party organisation and status ('' for any).
 * @param {Array<{ type: string, parties: string[], status: string }>} rows @param {{ type?: string, party?: string, status?: string }} f */
export const filterAgreements = (rows, f) => rows.filter((a) => (!f.type || a.type === f.type)
  && (!f.party || (a.parties || []).includes(f.party)) && (!f.status || a.status === f.status));

/** The next date that matters on a signed agreement: its review or expiry, whichever comes first.
 * @param {{ review_date?: string | null, expiry_date?: string | null }} a @returns {{ kind: 'review' | 'expiry', date: string } | null} */
export function nextAgreementDate(a) {
  const ds = [['review', a.review_date], ['expiry', a.expiry_date]].filter(([, d]) => d).sort((x, y) => String(x[1]).localeCompare(String(y[1])));
  return ds.length ? { kind: /** @type {'review' | 'expiry'} */ (ds[0][0]), date: String(ds[0][1]) } : null;
}

/** Whether a signer's turn has come: everyone with a lower order number has signed.
 * @param {{ sign_order: number }} r @param {Array<{ sign_order: number, status: string }>} all */
export const signerTurn = (r, all) => all.every((o) => o.sign_order >= r.sign_order || o.status === 'signed');

// Sheets that have been read but aren't live yet. When the same sheet was
// read more than once, only the reading someone got furthest with counts
// (the newest if none was started), and none once a later one is confirmed.
export function waitingRuns(runs, items) {
  const key = (r) => [...r.source_document_ids].sort().join();
  const best = new Map();
  for (const r of runs.filter((x) => x.status === 'needs_review')) {
    if (runs.some((x) => x.status === 'confirmed' && key(x) === key(r) && x.created_at >= r.created_at)) continue;
    const own = items.filter((i) => i.extraction_run_id === r.id);
    const left = own.filter((i) => i.review_status === 'proposed').length;
    const kept = own.filter((i) => i.review_status !== 'rejected');
    const w = { ...r, total: own.length, left, done: own.length - left, targets: kept.filter((i) => i.item_type === 'target').length,
      orgs: [...new Set(kept.map((i) => i.organisation_id || ''))] };
    const was = best.get(key(r));
    if (!was || w.done > was.done || (w.done === was.done && w.created_at > was.created_at)) best.set(key(r), w);
  }
  return [...best.values()].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

const plain = (s) => String(s || '').trim().toLowerCase();
const spanOf = (k) => (k.period === 'lifetime' ? 'lifetime' : String(k.year));

// The same wording can be a target in both offers. Where it is, the name says
// which: "Unique young people engaged (targeted offer)".
export function clearNames(rows) {
  const key = (k) => [k.organisation_id || '', spanOf(k), plain(k.label)].join('|');
  const sections = new Map();
  for (const k of rows) sections.set(key(k), (sections.get(key(k)) || new Set()).add(plain(k.section)));
  return rows.map((k) => {
    if (!k.section || sections.get(key(k)).size < 2) return k;
    const offer = plain(k.section.split(':')[0]);
    return { ...k, name: k.label, offer, label: `${k.label} (${offer})` };
  });
}

// One entry for each target, with its years together.
export function targetGroups(rows) {
  const groups = new Map();
  for (const k of rows) {
    const key = [k.organisation_id || '', plain(k.section), plain(k.label), k.site || '', k.period === 'lifetime' ? 'lifetime' : 'year'].join('|');
    if (!groups.has(key)) groups.set(key, { org: k.organisation_id || null, section: k.section || '', label: k.label, rows: [] });
    groups.get(key).rows.push(k);
  }
  for (const g of groups.values()) g.rows.sort((a, b) => (a.year || 0) - (b.year || 0));
  return [...groups.values()];
}

// The one consortium target with exactly the same figure in every year, if
// there is just one. A suggestion only: someone still has to choose it.
export function looksLike(group, whole) {
  const figs = (g) => g.rows.map((k) => `${spanOf(k)}=${Number(k.target)}`).join();
  const same = group.rows.length > 1 ? whole.filter((w) => figs(w) === figs(group)) : [];
  return same.length === 1 ? same[0] : null;
}

// Survey totals for one term, grouped by theme: how many answers, and what
// share agreed. `org` narrows it to one partner.
const voiceRows = (data, org) => (org ? (data?.partners || []).filter((r) => r.org === org) : data?.whole || []);
export function voiceThemes(data, term, org = null) {
  const rows = voiceRows(data, org).filter((r) => r.term === term && r.answers > 0);
  const share = (rs) => Math.round((100 * rs.reduce((n, r) => n + r.positive, 0)) / rs.reduce((n, r) => n + r.answers, 0));
  const themes = new Map();
  for (const o of data?.outcomes || []) {
    const r = rows.find((x) => x.code === o.code);
    if (!r) continue;
    if (!themes.has(o.theme)) themes.set(o.theme, []);
    themes.get(o.theme).push({ ...o, answers: r.answers, positive: r.positive, share: share([r]) });
  }
  return [...themes].map(([theme, outcomes]) => ({ theme, outcomes, share: share(outcomes) }));
}
// The terms with results, newest first.
export const voiceTerms = (data, org = null) => [...new Set(voiceRows(data, org).map((r) => r.term))].sort().reverse();
const TERM = { '01': 'January to April', '05': 'May to August', '09': 'September to December' };
export const termLabel = (term) => `${TERM[term.slice(5, 7)] || ''} ${term.slice(0, 4)}`.trim();
