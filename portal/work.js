// Athlete Lab's rules that need no page or database: dates in UK time, how tasks
// are grouped, and reading tasks out of a spreadsheet. Tested in
// tests/work.test.mjs.

/** @typedef {{ id: string, ref: number, title: string, description?: string | null, owner_id: string | null, assigned_by: string | null, project_id: string | null, priority: string, due_date: string | null, status: string, blocked_reason?: string | null, private: boolean, source: string, source_note?: string | null, created_at: string, completed_at: string | null }} Task */

export const STATUS = { todo: 'To do', in_progress: 'In progress', blocked: 'Blocked', done: 'Done', cancelled: 'Cancelled' };
export const PRIORITY = { urgent: 'Urgent', high: 'High', normal: 'Normal', low: 'Low' };
export const SOURCE = { manual: 'Added by hand', email: 'From an email', meeting: 'From a meeting', routine: 'Daily routine', import: 'Imported' };
export const OPEN = ['todo', 'in_progress', 'blocked'];
export const isOpen = (t) => OPEN.includes(t.status);
const RANK = { urgent: 0, high: 1, normal: 2, low: 3 };

/** Today's date in the UK, as YYYY-MM-DD. @param {Date} [now] */
export const ukToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
/** @param {string} d @param {number} n */
export const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** Monday is 1. @param {string} d */
export const weekday = (d) => new Date(`${d}T12:00:00Z`).getUTCDay() || 7;

/** Soonest first, then the most important, then the oldest. @param {Pick<Task, 'due_date' | 'priority' | 'ref'>} a @param {Pick<Task, 'due_date' | 'priority' | 'ref'>} b */
export const byDue = (a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999') || RANK[a.priority] - RANK[b.priority] || a.ref - b.ref;

/** "Overdue by 3 days", "Today", "Tomorrow", "Fri 8 Jan". @param {string | null} d @param {string} today */
export function dueText(d, today) {
  if (!d) return { text: '', tone: 'grey' };
  const n = Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5);
  if (n < 0) return { text: `${-n} day${n === -1 ? '' : 's'} late`, tone: 'red' };
  if (n === 0) return { text: 'Today', tone: 'amber' };
  if (n === 1) return { text: 'Tomorrow', tone: 'blue' };
  const dt = new Date(`${d}T12:00:00Z`);
  const opts = /** @type {Intl.DateTimeFormatOptions} */ ({ weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC', ...(d.slice(0, 4) !== today.slice(0, 4) && n > 60 ? { year: 'numeric' } : {}) });
  return { text: new Intl.DateTimeFormat('en-GB', opts).format(dt).replace(',', ''), tone: n <= 7 ? 'blue' : 'grey' };
}

/** Open tasks by when they're due. Only private tasks can go without a date; any other with none needs one. @param {Task[]} tasks @param {string} today */
export function groupByDue(tasks, today) {
  const week = addDays(today, 7);
  const g = { overdue: [], today: [], soon: [], later: [], needs: [], none: [] };
  for (const t of tasks.filter(isOpen).sort(byDue)) {
    const d = t.due_date;
    (!d ? (t.private ? g.none : g.needs) : d < today ? g.overdue : d === today ? g.today : d <= week ? g.soon : g.later).push(t);
  }
  return g;
}

/** One person's workload at a glance. @param {Task[]} tasks @param {string} who @param {string} today */
export function workload(tasks, who, today) {
  const mine = tasks.filter((t) => t.owner_id === who && !t.private);
  const open = mine.filter(isOpen);
  const since = addDays(today, -7);
  return { open: open.length, overdue: open.filter((t) => t.due_date && t.due_date < today).length, blocked: open.filter((t) => t.status === 'blocked').length,
    week: open.filter((t) => t.due_date && t.due_date >= today && t.due_date <= addDays(today, 7)).length,
    now: open.filter((t) => t.status === 'in_progress').sort(byDue), done: mine.filter((t) => t.completed_at && ukToday(new Date(t.completed_at)) > since).length };
}

/** The weeks (Monday to Sunday) that cover a month. @param {string} month YYYY-MM */
export function monthGrid(month) {
  const first = `${month}-01`;
  let d = addDays(first, 1 - weekday(first));
  const weeks = [];
  do { weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i))); d = addDays(d, 7); } while (d.slice(0, 7) === month);
  return weeks;
}
/** @param {string} month @param {number} n */
export const addMonths = (month, n) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1, 12)).toISOString().slice(0, 7); };

/** Working minutes in words, by an 8-hour or other working day. @param {number | null | undefined} mins @param {number} [day] minutes in this person's day */
export function workingTime(mins, day = 480) {
  if (mins == null) return '';
  if (mins < 60) return `${mins} min`;
  if (mins < day) { const h = Math.floor(mins / 60), m = mins % 60; return `${h} hr${h === 1 ? '' : 's'}${m ? ` ${m} min` : ''}`; }
  const days = Math.round((mins / day) * 10) / 10;
  return `${days} working day${days === 1 ? '' : 's'}`;
}

/** Seconds as hours and minutes on the clock, not working days. @param {number} seconds */
export function clockTime(seconds) {
  const m = Math.round(seconds / 60), h = Math.floor(m / 60);
  return h ? `${h} hr${h === 1 ? '' : 's'}${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}

/**
 * One person's Teams days added up. now is what Teams showed at the last
 * look, only if that was within ten minutes.
 * @param {any[]} rows their work_activity rows, oldest first @param {Date} [at]
 */
export function activityOf(rows, at = new Date()) {
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  const active = sum('active'), meeting = sum('meeting'), inactive = sum('away') + sum('offline');
  const last = rows[rows.length - 1], fresh = last && at.getTime() - Date.parse(last.sampled_at) <= 6e5;
  return { active, meeting, inactive, total: active + meeting + inactive, longest: rows.reduce((n, r) => Math.max(n, r.longest), 0), days: rows.length,
    now: fresh ? { state: last.state, seconds: Math.max(0, (at.getTime() - Date.parse(last.state_since)) / 1000) } : null };
}

const FILL = new Set('a an the to of for from in on at by with and or is be as up out it this that these those them something anything stuff thing things task tasks quick urgent asap question reminder hi hello re fw fwd please'.split(' '));
/** Does a title say what needs doing? Two words that carry meaning, so not "Book it" or "Venue". The same rule as private.work_title_clear, which is what stops one. @param {string} title */
export const titleClear = (title) => String(title || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => (w.length > 1 || /^\d$/.test(w)) && !FILL.has(w)).length >= 2;
export const SAY_WHAT = 'Say what needs doing, for example: Book the hall for Friday';

const SMALL = new Set('a an and the to of for from in on at by with is it its be your you our we my me this that please re can could will up about'.split(' '));
const words = (s) => new Set(String(s || '').toLowerCase().replace(/[’']/g, '').split(/[^a-z0-9]+/).filter((x) => x && !SMALL.has(x)).map((x) => (x.length > 3 ? x.replace(/s$/, '').replace(/e$/, '') : x)));
/** Do two titles look like the same job? Only ever used to point it out, never to drop one. @param {string} a @param {string} b */
export function sameAction(a, b) {
  const x = words(a), y = words(b), both = [...x].filter((k) => y.has(k)).length, small = Math.min(x.size, y.size);
  if (!small) return false;
  // Different numbers mean different jobs: "Pay invoice 12" and "Pay invoice 13".
  const nums = (z) => [...z].filter((k) => /\d/.test(k)).sort().join(); if (nums(x) !== nums(y)) return false;
  return small === 1 ? x.size === y.size && both === 1 : both / small >= 0.75 && both / Math.max(x.size, y.size) >= 0.5;
}

// ------------------------------------------------------ reading a spreadsheet

/** What each column can be, with the headings that usually mean it. */
export const COLUMNS = {
  title: ['Task', ['task', 'title', 'taskname', 'tasktitle', 'action', 'actionpoint', 'actionitem', 'whatneedsdoing', 'todo', 'item', 'subject', 'activity']],
  owner: ['Who it\'s for', ['owner', 'assignedto', 'assignee', 'who', 'person', 'responsible', 'lead', 'staff', 'name', 'taskowner', 'staffmember']],
  due: ['Due date', ['due', 'duedate', 'deadline', 'by', 'bywhen', 'when', 'targetdate', 'enddate', 'finishdate', 'completeby', 'datedue', 'dateby']],
  status: ['Status', ['status', 'progress', 'state', 'rag', 'stage', 'done', 'completed', 'complete']],
  priority: ['Priority', ['priority', 'importance', 'urgency']],
  project: ['Project', ['project', 'programme', 'workstream', 'plan', 'bucketname', 'list', 'listname', 'area', 'client']],
  description: ['Notes', ['notes', 'note', 'description', 'details', 'detail', 'comments', 'comment', 'update']],
};
const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '');
const STATUS_WORDS = {
  todo: ['todo', 'notstarted', 'open', 'new', 'outstanding', 'pending', 'no', 'n', 'false'],
  in_progress: ['inprogress', 'started', 'ongoing', 'underway', 'doing', 'wip', 'active', 'workinprogress'],
  blocked: ['blocked', 'onhold', 'stuck', 'waiting', 'paused', 'waitingonothers', 'delayed'],
  done: ['done', 'complete', 'completed', 'finished', 'closed', 'yes', 'y', 'true'],
  cancelled: ['cancelled', 'canceled', 'dropped', 'notneeded', 'na', 'deferred'],
};
const PRIORITY_WORDS = { urgent: ['urgent', 'critical', 'asap', 'veryhigh'], high: ['high', 'h', 'important'], normal: ['normal', 'medium', 'med', 'm', 'standard'], low: ['low', 'l'] };
const lookup = (map, v) => Object.keys(map).find((k) => map[k].includes(squash(v))) || null;

/**
 * A sheet's cells as text, with dates as YYYY-MM-DD whatever format or time
 * zone they were typed in.
 * @param {any} X SheetJS @param {ArrayBuffer | Uint8Array} buf @param {boolean} csv
 * @returns {Array<{ name: string, rows: string[][] }>}
 */
export function readSheets(X, buf, csv) {
  // A CSV's cells are kept exactly as written: SheetJS would read 03/04 as an
  // American date. Excel in the UK saves CSVs as UTF-8 or as Windows-1252.
  const text = () => { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); } };
  const wb = csv ? X.read(text(), { type: 'string', raw: true }) : X.read(buf, { cellNF: true });
  const date1904 = !!wb.Workbook?.WBProps?.date1904;
  return wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    if (!ws['!ref']) return { name, rows: [] };
    const area = X.utils.decode_range(ws['!ref']);
    const rows = [];
    for (let r = area.s.r; r <= Math.min(area.e.r, area.s.r + 5000); r++) {
      const row = [];
      for (let c = area.s.c; c <= Math.min(area.e.c, area.s.c + 60); c++) {
        const cell = ws[X.utils.encode_cell({ r, c })];
        if (cell?.t === 'n' && cell.z && X.SSF.is_date(cell.z)) {
          const p = X.SSF.parse_date_code(cell.v, { date1904 });
          row.push(p && p.y > 1901 ? `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}` : '');
        } else row.push(cell == null || cell.t === 'e' ? '' : cell.t === 'b' ? (cell.v ? 'Yes' : 'No') : String(cell.t === 'n' ? cell.w ?? cell.v : cell.v ?? '').trim());
      }
      rows.push(row);
    }
    while (rows.length && !rows[rows.length - 1].some(Boolean)) rows.pop();
    return { name, rows };
  }).filter((s) => s.rows.length);
}

/** Where the headings are, and which column is which. @param {string[][]} rows */
export function guessColumns(rows) {
  const guess = (row) => {
    /** @type {Record<string, number>} */
    const map = {};
    // An exact heading first, then one that contains it ("Task owner" is an owner, not a task).
    for (const [key, [, words]] of Object.entries(COLUMNS)) {
      const i = row.findIndex((h, j) => words.includes(squash(h)) && !Object.values(map).includes(j));
      if (i >= 0) map[key] = i;
    }
    for (const key of ['due', 'owner', 'priority', 'status', 'project', 'description', 'title']) {
      if (key in map) continue;
      const words = /** @type {string[]} */ (COLUMNS[key][1]).filter((w) => w.length > 3);
      const i = row.findIndex((h, j) => !Object.values(map).includes(j) && words.some((w) => squash(h).includes(w)));
      if (i >= 0) map[key] = i;
    }
    return map;
  };
  let best = { header: rows.findIndex((r) => r.some(Boolean)), map: /** @type {Record<string, number>} */ ({}) };
  rows.slice(0, 15).forEach((r, i) => { const map = guess(r); if (r.filter(Boolean).length > 1 && Object.keys(map).length > Object.keys(best.map).length) best = { header: i, map }; });
  if (!Object.keys(best.map).length && best.header >= 0) best.map = guess(rows[best.header]);
  return best;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** A date as typed, day first as in the UK. null if it can't be read for certain. @param {string} v @param {string} today */
export function readDate(v, today) {
  const s = String(v || '').trim().toLowerCase().replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+/, '').replace(/(\d)(st|nd|rd|th)\b/, '$1');
  const make = (y, m, d) => {
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const t = Date.parse(`${iso}T12:00:00Z`);
    return y >= 2000 && y <= 2100 && !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === iso ? iso : null;
  };
  const year = (y) => (y == null ? Number(today.slice(0, 4)) : Number(y) < 100 ? 2000 + Number(y) : Number(y));
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[t ].*)?$/.exec(s);
  if (m) return make(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?:\s+\d{1,2}:.*)?$/.exec(s);
  if (m) return make(year(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{1,2})[\s-]+([a-z]{3,9})\.?,?(?:[\s-]+(\d{4}|\d{2}))?$/.exec(s);
  if (m && MONTHS.includes(m[2].slice(0, 3))) return make(year(m[3]), MONTHS.indexOf(m[2].slice(0, 3)) + 1, Number(m[1]));
  return null;
}

/** Who a name in the sheet is: a full name, an email, or a first name only one person has. @param {string} v @param {Array<{ id: string, name: string, email?: string }>} people */
export function matchPerson(v, people) {
  const s = String(v || '').trim().toLowerCase();
  if (!s) return null;
  const full = people.filter((p) => p.name.trim().toLowerCase() === s || (p.email && p.email.toLowerCase() === s));
  if (full.length === 1) return full[0].id;
  const first = people.filter((p) => p.name.trim().toLowerCase().split(/\s+/)[0] === s);
  return !full.length && first.length === 1 ? first[0].id : null;
}

/**
 * Turn the sheet's rows into tasks to check. Nothing is guessed: whatever
 * can't be read is said, and rows with no person or title can't be imported.
 * @param {string[][]} rows @param {number} header @param {Record<string, number>} map
 * @param {{ who: Record<string, string>, projects: Array<{ id: string, name: string }>, tasks: Task[], today: string, due?: string, titles?: Record<number, string> }} o titles: clearer titles typed in, by row; who: the person chosen for each name in the sheet, lower case ('' for rows with no name); due: the date for rows with none
 */
export function toTasks(rows, header, map, o) {
  const seen = new Set(o.tasks.filter((t) => !t.private).map((t) => `${t.owner_id}|${t.title.trim().toLowerCase()}|${t.due_date || ''}`));
  const here = new Set(seen);
  const cell = (r, k) => (map[k] == null ? '' : r[map[k]] || '');
  return rows.slice(header + 1).map((r, i) => ({ r, line: header + i + 2 })).filter(({ r }) => r.some(Boolean)).map(({ r, line }) => {
    const notes = [];
    const problems = [];
    let title = (o.titles?.[line] || cell(r, 'title')).replace(/\s+/g, ' ').trim();
    let description = cell(r, 'description');
    if (!title) problems.push('No task title');
    if (title.length > 200) { description = [title, description].filter(Boolean).join('\n\n'); title = `${title.slice(0, 197)}…`; notes.push('Long title moved to the notes'); }
    if (description.length > 8000) { description = description.slice(0, 8000); notes.push('Notes cut to 8,000 characters'); }
    const name = cell(r, 'owner');
    const owner_id = o.who[name.toLowerCase()] || null;
    if (!owner_id) problems.push(name ? `Choose who ${name} is` : 'Nobody named');
    const dueRaw = cell(r, 'due');
    const given = readDate(dueRaw, o.today);
    if (dueRaw && !given) notes.push(`Date not understood: ${dueRaw}`);
    const statusRaw = cell(r, 'status');
    const status = lookup(STATUS_WORDS, statusRaw) || (/^100\s*%$/.test(statusRaw) ? 'done' : /^0\s*%$/.test(statusRaw) ? 'todo' : /^\d{1,2}\s*%$/.test(statusRaw) ? 'in_progress' : 'todo');
    if (statusRaw && !lookup(STATUS_WORDS, statusRaw) && !/^\d+\s*%$/.test(statusRaw)) notes.push(`Status not recognised, so To do: ${statusRaw}`);
    // Finished work is only a record, so it can go without a date.
    const undated = !given && status !== 'done' && status !== 'cancelled', due_date = given || (undated && o.due) || null;
    const priRaw = cell(r, 'priority');
    const priority = (/^p?1$/i.test(priRaw) ? 'high' : /^p?2$/i.test(priRaw) ? 'normal' : /^p?3$/i.test(priRaw) ? 'low' : lookup(PRIORITY_WORDS, priRaw)) || 'normal';
    if (priRaw && !/^p?[123]$/i.test(priRaw) && !lookup(PRIORITY_WORDS, priRaw)) notes.push(`Priority not recognised, so Normal: ${priRaw}`);
    const projRaw = cell(r, 'project');
    const project_id = o.projects.find((p) => p.name.trim().toLowerCase() === projRaw.toLowerCase())?.id || null;
    if (projRaw && !project_id) notes.push(`No project called ${projRaw}, so left without one`);
    const key = `${owner_id}|${title.toLowerCase()}|${due_date || ''}`;
    // A row with no date of its own may be here already from before every task needed one.
    const repeat = !problems.length && (seen.has(key) || (!given && here.has(`${owner_id}|${title.toLowerCase()}|`)));
    if (undated && !o.due && !repeat) problems.push('No due date');
    // Finished work is a record, so its title is left as it was.
    const unclear = !!title && !repeat && status !== 'done' && status !== 'cancelled' && !titleClear(title);
    if (unclear) problems.push('Title not clear');
    if (!problems.length) seen.add(key);
    return { unclear, line, title, description, owner_id, due_date, status, priority, project_id, problems, notes, repeat, undated };
  });
}

// -------------------------------------------------------------- routines

/** @typedef {{ id: string, title: string, description?: string | null, unit: string, every: number, days: number[] | null, month_day: number | null, due_time: string | null, starts_on: string, ends_on: string | null, private: boolean, stopped_at: string | null, created_by: string | null }} Routine */
/** @typedef {{ id: string, routine_id: string, user_id: string, private: boolean, due_on: string, due_at: string, closes_at: string, done_at: string | null, skipped_at: string | null, skip_reason: string | null, off_work?: boolean }} RoutineItem */

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const ITEM_STATE = { on_time: 'On time', late: 'Done late', missed: 'Missed', not_needed: 'Not needed', open: 'To do' };
const nth = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`;
const andList = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
/** A time as people say it: "4pm", "9:30am". @param {string} hm */
export const clock = (hm) => { const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`; };

const MONTH = (d) => new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
/** How often, in words. @param {Pick<Routine, 'unit' | 'every' | 'days' | 'month_day' | 'due_time'> & { starts_on?: string }} r */
export function repeats(r) {
  const days = (r.days || []).map((d) => DAY_NAMES[d - 1]);
  const s = r.unit === 'day' ? (r.every === 1 ? 'Every day' : `Every ${r.every} days`)
    : r.unit === 'week' ? (r.every === 1 ? ((r.days || []).join() === '1,2,3,4,5' ? 'Every weekday' : `Every ${andList(days)}`) : `Every ${r.every} weeks on ${andList(days)}`)
      : r.every === 12 && r.starts_on ? `Every year on ${r.month_day === 31 ? `the last day of ${MONTH(r.starts_on)}` : `${r.month_day} ${MONTH(r.starts_on)}`}`
      : `${r.every === 1 ? 'Every month' : `Every ${r.every} months`} on ${r.month_day === 31 ? 'the last day' : `the ${nth(r.month_day)}`}`;
  return r.due_time ? `${s}, by ${clock(r.due_time)}` : s;
}

// Choices counted from the first date it's due, which also gives the day.
/** @type {Record<string, [string, number]>} */
const FROM_DATE = { fortnightly: ['week', 2], months2: ['month', 2], quarterly: ['month', 3], halfyearly: ['month', 6], yearly: ['month', 12] };
/** Does this choice ask for the first date? @param {string} freq */
export const fromDate = (freq) => Object.hasOwn(FROM_DATE, freq);

/** The form's choice for a routine. @param {Partial<Routine>} r */
export function frequency(r) {
  if (!r.unit) return 'weekdays';
  if (r.every === 1) return r.unit === 'day' ? 'daily' : r.unit === 'month' ? 'monthly' : (r.days || []).join() === '1,2,3,4,5' ? 'weekdays' : r.days?.length === 1 ? 'weekly' : 'days';
  // Only if its start date really is a day it falls on; otherwise saving would move it.
  const from = r.starts_on, fits = from && (r.unit === 'week' ? (r.days || []).join() === String(weekday(from)) : r.month_day === Number(from.slice(8)));
  return (fits && Object.keys(FROM_DATE).find((k) => FROM_DATE[k][0] === r.unit && FROM_DATE[k][1] === r.every)) || 'custom';
}

/** The form's answers as the database wants them. @param {Record<string, any>} f */
export function pattern(f) {
  const week = (days, every = 1) => ({ unit: 'week', every, days: days.map(Number), month_day: null });
  if (f.freq === 'daily') return { unit: 'day', every: 1, days: null, month_day: null };
  if (f.freq === 'weekdays') return week([1, 2, 3, 4, 5]);
  if (f.freq === 'weekly') return week([f.weekday]);
  if (f.freq === 'days') return week(f.days || []);
  if (fromDate(f.freq)) {
    const [unit, n] = FROM_DATE[f.freq], from = f.first_on;
    return { ...(unit === 'week' ? week([weekday(from)], n) : { unit, every: n, days: null, month_day: Number(from.slice(8)) }), starts_on: from };
  }
  if (f.freq === 'monthly') return { unit: 'month', every: 1, days: null, month_day: Number(f.month_day) };
  const every = Number(f.every) || 1;
  return f.unit === 'week' ? week(f.days || [], every) : f.unit === 'month' ? { unit: 'month', every, days: null, month_day: Number(f.month_day) } : { unit: 'day', every, days: null, month_day: null };
}

/** The same rule as private.work_item_state. @param {RoutineItem} i @param {Date} [now] */
export function itemState(i, now = new Date()) {
  if (i.skipped_at) return 'not_needed';
  if (i.done_at) return i.off_work || Date.parse(i.done_at) <= Date.parse(i.due_at) ? 'on_time' : 'late';
  if (i.off_work) return 'not_needed';
  return now.getTime() >= Date.parse(i.closes_at) ? 'missed' : 'open';
}
/** Still to do, and past the time it was due. @param {RoutineItem} i @param {Date} [now] */
export const isLate = (i, now = new Date()) => itemState(i, now) === 'open' && now.getTime() > Date.parse(i.due_at);

/** Today's routines for My day: everything due today, and older ones that can still be ticked. @param {RoutineItem[]} items @param {string} today @param {Date} [now] */
export function dayItems(items, today, now = new Date()) {
  return items.filter((i) => i.due_on === today || itemState(i, now) === 'open' || (i.done_at && ukToday(new Date(i.done_at)) === today))
    .sort((a, b) => Number(isLate(b, now)) - Number(isLate(a, now)) || a.due_at.localeCompare(b.due_at));
}

/** Add up routine figures and work out the rates. Not needed and still open are in neither. @param {Array<{ on_time: number, late: number, missed: number, not_needed: number, open: number }>} rows */
export function rates(rows) {
  const t = { on_time: 0, late: 0, missed: 0, not_needed: 0, open: 0 };
  for (const r of rows) for (const k of Object.keys(t)) t[k] += r[k];
  const counted = t.on_time + t.late + t.missed;
  // Rounded down, so 100% always means every one.
  return { ...t, counted, done: counted ? Math.floor((100 * (t.on_time + t.late)) / counted) : null, onTime: counted ? Math.floor((100 * t.on_time) / counted) : null };
}

export const PERIODS = { week: 'This week', month: 'This month', d30: 'Last 30 days', d90: 'Last 90 days' };
/** @param {string} k @param {string} today @returns {[string, string]} */
export const period = (k, today) => [k === 'week' ? addDays(today, 1 - weekday(today)) : k === 'month' ? `${today.slice(0, 7)}-01` : addDays(today, k === 'd90' ? -89 : -29), today];

// ----------------------------------------------------------- performance

/** One task's facts from work_performance. @typedef {{ id: string, ref: number, title: string, owner_id: string, project_id: string | null, priority: string, due_date: string | null, status: string, blocked_reason: string | null, assigned_at: string | null, started_at: string | null, completed_at: string | null, assigned_to_done: number | null, started_to_done: number | null, blocked: number, reopened: number, due_moves: number, due_moves_all: number, status_since: string | null, untimed: boolean, agreed_date?: string | null, fair_date?: string | null, to_agree?: boolean }} Fact */
/** The date a rating goes by: the one agreed with a manager, or the first day back if they were off then. @param {Fact} t */
export const fairDate = (t) => (firstDate(t) ? null : t.fair_date ?? t.due_date);
/** Its first due date, which no manager has agreed yet. @param {Fact} t */
export const firstDate = (t) => !!t.to_agree && !t.agreed_date;

export const SPANS = { week: 'This week', lastweek: 'Last week', month: 'This month', lastmonth: 'Last month', custom: 'Choose dates' };
/** @param {string} k @param {string} today @returns {[string, string]} */
export function span(k, today) {
  const monday = addDays(today, 1 - weekday(today)), month = `${today.slice(0, 7)}-01`;
  if (k === 'lastweek') return [addDays(monday, -7), addDays(monday, -1)];
  if (k === 'lastmonth') return [`${addMonths(today.slice(0, 7), -1)}-01`, addDays(month, -1)];
  return [k === 'month' ? month : monday, today];
}

/** The middle value, so one very long task doesn't skew it. @param {number[]} a */
export function median(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/**
 * The tasks behind each figure. A figure is always worked out from its own
 * list, so opening it shows exactly what was counted. Assigned, finished,
 * blocked, reopened and moved are for the period; open and late are now.
 * @param {Fact[]} facts @param {string} from @param {string} to @param {string} today
 */
export function measure(facts, from, to, today) {
  const during = (iso) => { if (!iso) return false; const d = ukToday(new Date(iso)); return d >= from && d <= to; };
  const doneOn = (t) => ukToday(new Date(t.completed_at));
  const lists = {
    assigned: facts.filter((t) => !t.untimed && during(t.assigned_at)),
    done: facts.filter((t) => t.status === 'done' && during(t.completed_at)),
    open: facts.filter(isOpen), late: facts.filter((t) => isOpen(t) && t.due_date && t.due_date < today),
    blocked: facts.filter((t) => t.blocked > 0), reopened: facts.filter((t) => t.reopened > 0), moved: facts.filter((t) => t.due_moves > 0) };
  const dated = lists.done.filter((t) => t.due_date);
  const onTime = dated.filter((t) => doneOn(t) <= t.due_date);
  const toDone = lists.done.filter((t) => t.assigned_to_done != null), going = lists.done.filter((t) => t.started_to_done != null);
  // Rounded down, so 100% always means every one.
  return { ...lists, dated, onTime, missed: dated.filter((t) => doneOn(t) > t.due_date), toDone, going, rate: dated.length ? Math.floor((100 * onTime.length) / dated.length) : null,
    assignedToDone: median(toDone.map((t) => t.assigned_to_done)), startedToDone: median(going.map((t) => t.started_to_done)), blockedFor: lists.blocked.reduce((n, t) => n + t.blocked, 0) };
}

/** "1 urgent, 2 high, 5 normal". @param {Fact[]} tasks */
export const mix = (tasks) => Object.keys(PRIORITY).map((k) => [tasks.filter((t) => t.priority === k).length, PRIORITY[k].toLowerCase()]).filter(([n]) => n).map(([n, k]) => `${n} ${k}`).join(', ');

/** When someone may have too much on: said on the page, and easy to change. */
export const HEAVY = { soon: 8, urgent: 3 };
/** @param {Fact[]} facts one person's @param {string} today */
export function load(facts, today) {
  const soon = facts.filter((t) => isOpen(t) && t.due_date && t.due_date <= addDays(today, 7)).sort(byDue), urgent = facts.filter((t) => isOpen(t) && t.priority === 'urgent');
  return { soon, urgent, heavy: soon.length >= HEAVY.soon || urgent.length >= HEAVY.urgent };
}

/** What one person might need help with, each with its reason and the task or routine it's about. Nothing here is a judgement of them. @param {Fact[]} facts one person's @param {Array<{ routine_id: string, title: string, missed: number }>} routines last week's @param {string | null | undefined} lastMet their last one-to-one, or null for never; undefined if it isn't known @param {string} today */
export function toRaise(facts, routines, lastMet, today) {
  const days = (d) => Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${d}T12:00:00Z`)) / 864e5);
  const out = [];
  for (const t of facts.filter(isOpen).sort(byDue)) {
    const why = [];
    if (t.due_date && days(t.due_date) >= 7) why.push(`${days(t.due_date)} days late`);
    if (t.status === 'blocked' && t.status_since && days(ukToday(new Date(t.status_since))) >= 3) why.push(`blocked for ${days(ukToday(new Date(t.status_since)))} days: ${t.blocked_reason}`);
    if (!t.due_date) why.push('needs a due date');
    else if (t.to_agree) why.push(firstDate(t) ? 'its first due date to agree' : 'a new due date to agree');
    if (t.due_moves_all >= 2) why.push(`due date moved ${t.due_moves_all} times`);
    if (why.length) out.push({ task: t, title: t.title, why: why.join(', ') });
  }
  for (const r of routines.filter((x) => x.missed >= 2)) out.push({ routine: r, title: r.title, why: `missed ${r.missed} times last week` });
  if (lastMet === null) out.push({ title: 'No one-to-one yet', why: 'none recorded with you' });
  else if (lastMet && days(lastMet) >= 28) out.push({ title: 'One-to-one', why: `the last one with you was ${days(lastMet)} days ago` });
  return out;
}

/** The period to compare with: the same number of days, so a part month is never set against a whole one. null if the period is too long to compare. @param {string} k @param {string} from @param {string} to @returns {{ from: string, to: string, label: string } | null} */
export function previous(k, from, to) {
  if (k === 'week' || k === 'lastweek') return { from: addDays(from, -7), to: addDays(to, -7), label: k === 'week' ? 'same days last week' : 'the week before' };
  if (k === 'month' || k === 'lastmonth') {
    const pm = addMonths(from.slice(0, 7), -1), end = addDays(from, -1), same = `${pm}-${to.slice(8)}`;
    return { from: `${pm}-01`, to: k === 'month' && same < end ? same : end, label: k === 'month' ? 'same days last month' : 'the month before' };
  }
  const n = Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 864e5) + 1;
  return n > 180 ? null : { from: addDays(from, -n), to: addDays(from, -1), label: n === 1 ? 'the day before' : `the ${n} days before` };
}

/** Finished tasks in each of the 8 weeks (Monday to Sunday) up to a date. @param {Fact[]} facts @param {string} to */
export function finishedByWeek(facts, to) {
  const last = addDays(to, 1 - weekday(to));
  const done = facts.filter((t) => t.status === 'done' && t.completed_at).map((t) => ({ t, on: ukToday(new Date(/** @type {string} */ (t.completed_at))) }));
  return Array.from({ length: 8 }, (_, i) => { const from = addDays(last, (i - 7) * 7), end = addDays(from, 6), until = end < to ? end : to; return { from, to: until, part: until < end, tasks: done.filter((d) => d.on >= from && d.on <= until).map((d) => d.t) }; });
}

// ------------------------------------------------------- monthly grades

export const RATINGS = { 5: 'Elite executor', 4: 'Performing', 3: 'Average', 2: 'Below average', 1: 'Poor' };
/** The lowest percentage for each rating (below the last is Poor), and how the parts are weighed: said on the page, and easy to change. */
export const RATING_RULE = { 5: 90, 4: 75, 3: 55, 2: 40, tasks: 70, routines: 30, least: 3 };

/** The first and last day of a month, stopping at today. @param {string} month YYYY-MM @param {string} today @returns {[string, string]} */
export const monthSpan = (month, today) => { const end = addDays(`${addMonths(month, 1)}-01`, -1); return [`${month}-01`, end < today ? end : today]; };

/**
 * What a month's suggested rating is based on: tasks that were due and
 * routines that were due, and how many were done on time. Tasks blocked now,
 * ones due today that aren't finished, and ones they were only given after the
 * due date, are left out. A part with fewer
 * than 3 things in it is too little to go on, so it isn't used; if neither
 * can be, nothing is suggested. Each task is judged on its fairDate, so moving
 * your own due date changes nothing until a manager agrees it, and a first
 * date on a task that had none isn't counted until then.
 * @param {Fact[]} facts one person's @param {Array<{ on_time: number, late: number, missed: number, not_needed: number, open: number }>} routines theirs, for the month
 * @param {string} from @param {string} to @param {string} today
 */
export function monthRating(facts, routines, from, to, today) {
  const within = (d) => !!d && d >= from && d <= to;
  const kept = (t) => t.status === 'done' && !!t.completed_at && ukToday(new Date(t.completed_at)) <= /** @type {string} */ (fairDate(t));
  const inMonth = facts.filter((t) => !t.untimed && t.status !== 'cancelled' && within(fairDate(t)) && !(t.assigned_at && ukToday(new Date(t.assigned_at)) > /** @type {string} */ (fairDate(t))));
  const blocked = inMonth.filter((t) => t.status === 'blocked');
  const due = inMonth.filter((t) => t.status !== 'blocked' && (t.status === 'done' || /** @type {string} */ (fairDate(t)) < today));
  const onTime = due.filter(kept), late = due.filter((t) => !kept(t)), g = rates(routines);
  const parts = [];
  if (due.length >= RATING_RULE.least) parts.push([onTime.length / due.length, RATING_RULE.tasks]);
  if (g.counted >= RATING_RULE.least) parts.push([g.on_time / g.counted, RATING_RULE.routines]);
  const weight = parts.reduce((n, [, w]) => n + w, 0);
  // Rounded down, so 100% always means every one. The tiny amount added undoes computer rounding (0.7 + 0.2 can come out just under 0.9).
  const percent = weight ? Math.floor(parts.reduce((n, [v, w]) => n + v * w, 0) * 100 / weight + 1e-9) : null;
  const rating = percent == null ? null : percent >= RATING_RULE[5] ? 5 : percent >= RATING_RULE[4] ? 4 : percent >= RATING_RULE[3] ? 3 : percent >= RATING_RULE[2] ? 2 : 1;
  return { due, onTime, late, blocked, moved: due.filter((t) => t.due_moves_all > 0), toAgree: [...due.filter((t) => t.to_agree), ...facts.filter((t) => firstDate(t) && !t.untimed && t.status !== 'cancelled' && within(t.due_date))], routines: g, percent, rating };
}

// ------------------------------------------------- profiles, goals and leave

export const GOAL_KIND = { professional: 'Professional development', personal: 'Personal development' };
export const GOAL_STATUS = { proposed: 'Proposed', agreed: 'Agreed', in_progress: 'In progress', achieved: 'Achieved', partly: 'Partly achieved', not_achieved: 'Not achieved', carried: 'Carried over' };
export const AREA_STATUS = { open: 'Open', improving: 'Improving', resolved: 'Resolved' };
export const goalOpen = (g) => ['proposed', 'agreed', 'in_progress'].includes(g.status);
/** Whose yes a proposed goal still needs. @param {{ status: string, person_ok_at: string | null, lead_ok_at: string | null }} g */
export const goalNeeds = (g) => (g.status !== 'proposed' ? null : !g.person_ok_at ? 'person' : 'manager');

/** How many of a month's agreed goals were achieved. Proposals nobody agreed aren't counted. @param {any[]} goals @param {string} month YYYY-MM */
export function goalRate(goals, month) {
  const set = goals.filter((g) => g.month.startsWith(month) && g.status !== 'proposed'), achieved = set.filter((g) => g.status === 'achieved').length;
  return { set: set.length, achieved, partly: set.filter((g) => g.status === 'partly').length, rate: set.length ? Math.round((100 * achieved) / set.length) : null };
}
/** The month being reviewed: this one in its last week, otherwise the one before. @param {string} today */
export const reviewMonth = (today) => (addDays(today, 7).slice(0, 7) > today.slice(0, 7) ? today.slice(0, 7) : addMonths(today.slice(0, 7), -1));

/** "1 day", "2.5 days", "Half a day". @param {number | string | null} n */
export const dayCount = (n) => (Number(n) === 0.5 ? 'half a day' : `${Number(n || 0)} ${Number(n) === 1 ? 'day' : 'days'}`);
/** When leave is, half days included. @param {{ starts_on: string, ends_on: string, starts_half?: boolean, ends_half?: boolean }} l @param {(d: string) => string} fmt */
export const leaveWhen = (l, fmt) => (l.starts_on === l.ends_on ? `${fmt(l.starts_on)}${l.starts_half ? ', afternoon' : l.ends_half ? ', morning' : ''}`
  : `${fmt(l.starts_on)}${l.starts_half ? ' (from midday)' : ''} to ${fmt(l.ends_on)}${l.ends_half ? ' (until midday)' : ''}`);

/** Someone's own data as rows for a spreadsheet, from work_export_me. @param {any} d */
export function exportRows(d) {
  const row = (Part, When, What, Details = '', Status = '') => ({ Part, When: When || '', What: What ?? '', Details: Details || '', Status: Status || '' });
  const label = { requested: 'Requested', approved: 'Approved', declined: 'Declined', cancelled: 'Cancelled', recorded: 'Recorded' };
  return [...Object.entries({ name: 'Name', job_title: 'Job title', about: 'About', start_date: 'Start date', country: 'Country', team: 'Team', manager: 'Manager' }).map(([k, v]) => row('Profile', '', v, d.profile?.[k])),
    ...d.goals.flatMap((g) => [row('Goal', g.month.slice(0, 7), g.title, [GOAL_KIND[g.kind], g.detail, g.measure && `Measure: ${g.measure}`, `Target: ${g.target_date}`].filter(Boolean).join('. '), `${GOAL_STATUS[g.status]}, ${g.progress}%`),
      ...g.updates.map((u) => row('Goal update', u.at.slice(0, 10), g.title, u.note, [u.status && GOAL_STATUS[u.status], u.progress != null && `${u.progress}%`].filter(Boolean).join(', ')))]),
    ...d.areas.map((a) => row('Area to improve', a.created_at.slice(0, 10), a.description, a.action, AREA_STATUS[a.status])),
    ...d.allowances.map((a) => row('Leave allowance', String(a.year), dayCount(a.days), a.carried == null ? '' : `Carried over: ${dayCount(a.carried)}`)),
    ...d.leave.map((l) => row(l.kind === 'sick' ? 'Sick leave' : 'Annual leave', l.starts_on, leaveWhen(l, (x) => x), [dayCount(l.days), l.note, l.decision_note].filter(Boolean).join('. '), label[l.status])),
    ...(d.reviews || []).flatMap((r) => [['Self review', r.self_review], ['Manager review', r.review], ['Reply', r.reply]].filter(([, t]) => t).map(([k, t]) => row(k, r.month.slice(0, 7), '', t, k === 'Manager review' && r.rating ? `${r.rating} ${RATINGS[r.rating]}` : ''))),
    ...(d.review_versions || []).flatMap((r) => [['Earlier self review', r.self_review], ['Earlier manager review', r.review || (r.rating && 'No comment')], ['Earlier reply', r.reply]].filter(([, t]) => t).map(([k, t]) => row(k, r.month.slice(0, 7), `Replaced ${r.replaced_at.slice(0, 10)}`, t, k === 'Earlier manager review' && r.rating ? `${r.rating} ${RATINGS[r.rating]}` : '')))];
}

// ------------------------------------------------------------- our values

/** Grow4mation's four values, said to the person reading: how they show up, not what we do for clients. Each has something small to try. */
export const VALUES = [
  { key: 'brave', name: 'Brave', lead: 'Show up even when it scares you.', words: 'Say the hard thing, take on the work that stretches you, and keep going when it gets uncomfortable. That\'s where you grow.', today: 'Do the thing you\'ve been putting off, and do it first.' },
  { key: 'transformation', name: 'Transformation', lead: 'Get better, even when good enough would do.', words: 'Learn from what went wrong, let go of the habits that hold you back, and let the change show in your work.', today: 'Pick one thing that didn\'t go well this week, and do it differently.' },
  { key: 'empowerment', name: 'Empowerment', lead: 'Back yourself, even when you\'re not sure.', words: 'You have more in you than you think. Speak up, take the lead, and when you need an answer or a new skill, go and get it.', today: 'Share the idea you\'ve been keeping to yourself.' },
  { key: 'performance', name: 'High Performance', lead: 'Finish strong, even when nobody is watching.', words: 'Plan your day, protect your focus and hold your own standard. You\'re a Business Athlete, so train like one.', today: 'Pick one important task and finish it before you start another.' }];
/** The value of the day: each in turn, the same for everyone. @param {string} today */
export const valueFor = (today) => VALUES[Math.floor(Date.parse(`${today}T00:00:00Z`) / 864e5) % VALUES.length];

// ------------------------------------------------- Microsoft 365, for everyone

/** What someone still has to do before Athlete Lab is theirs to use: connect for the first time,
 *  connect again, or add their calendar and routines. Null when it's done. Email is their choice.
 *  @param {any} a their connection, if any @returns {'new' | 'ended' | 'more' | null} */
export const msNeeds = (a) => (!a ? 'new' : a.status !== 'ok' ? 'ended' : a.calendar && a.routines ? null : 'more');
