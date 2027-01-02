// Athlete Lab's rules: dates, grouping, and reading spreadsheets. Run: node --test 'portal/tests/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as X from '../vendor/xlsx-0.20.3.mjs';
import { QUOTES, quoteFor } from '../quotes.js';
import { menuFor } from '../work-menu.js';
import { ukToday, addDays, addMonths, weekday, dueText, groupByDue, workload, monthGrid, workingTime, readSheets, guessColumns, readDate, matchPerson, toTasks, repeats, frequency, pattern, itemState, isLate, dayItems, rates, period, span, median, measure, mix, load, toRaise, previous, finishedByWeek, monthRating, goalNeeds, goalRate, reviewMonth, leaveWhen, dayCount, exportRows, monthSpan, clockTime, activityOf, sameAction, titleClear, valueFor, msNeeds } from '../work.js';

const T = '2027-01-08'; // a Friday
let ref = 0;
const task = (o) => ({ id: `t${++ref}`, ref, title: `Task ${ref}`, owner_id: 'a', assigned_by: 'm', project_id: null, priority: 'normal', due_date: null, status: 'todo', private: false, source: 'manual', created_at: '', completed_at: null, ...o });

test('today is the UK date, either side of midnight in summer', () => {
  assert.equal(ukToday(new Date('2027-07-01T23:30:00Z')), '2027-07-02');
  assert.equal(ukToday(new Date('2027-01-01T23:30:00Z')), '2027-01-01');
  assert.equal(addDays('2027-03-27', 2), '2027-03-29');
  assert.equal(weekday('2027-01-10'), 7);
  assert.equal(addMonths('2027-12', 1), '2028-01');
});

test('due dates in words', () => {
  assert.deepEqual(['2027-01-07', '2027-01-05', T, '2027-01-09', '2027-01-11'].map((d) => dueText(d, T).text), ['1 day late', '3 days late', 'Today', 'Tomorrow', 'Mon 11 Jan']);
  assert.equal(dueText('2028-05-01', T).text, 'Mon 1 May 2028');
  assert.equal(dueText(null, T).text, '');
});

test('open tasks by when they are due, most important first', () => {
  const g = groupByDue([task({ due_date: T, priority: 'low' }), task({ due_date: T, priority: 'urgent', title: 'First' }), task({ due_date: '2027-01-01' }), task({ due_date: '2027-01-15' }),
    task({ due_date: '2027-01-16' }), task({}), task({ due_date: '2027-01-01', status: 'done' }), task({ status: 'cancelled' })], T);
  assert.deepEqual(Object.values(g).map((x) => x.length), [1, 2, 1, 1, 1, 0]);
  assert.equal(g.today[0].title, 'First');
});

test('workload leaves out private tasks and other people', () => {
  const w = workload([task({ due_date: '2027-01-01' }), task({ status: 'blocked' }), task({ status: 'in_progress', due_date: '2027-01-12' }), task({ private: true }), task({ owner_id: 'b' }),
    task({ status: 'done', completed_at: '2027-01-06T10:00:00Z' }), task({ status: 'done', completed_at: '2026-12-01T10:00:00Z' }), task({ status: 'done', completed_at: null, source: 'import' })], 'a', T);
  assert.deepEqual([w.open, w.overdue, w.blocked, w.week, w.now.length, w.done], [3, 1, 1, 1, 1, 1]);
});

test('a month is laid out Monday to Sunday', () => {
  const g = monthGrid('2027-02');
  assert.equal(g.length, 4); assert.equal(g[0][0], '2027-02-01'); assert.equal(g[3][6], '2027-02-28');
  const m = monthGrid('2027-05');
  assert.equal(m[0][0], '2027-04-26'); assert.equal(m.length, 6); assert.equal(m[5][0], '2027-05-31');
});

test('working time in words, by the person\'s own day', () => {
  assert.deepEqual([workingTime(0), workingTime(60), workingTime(135), workingTime(480), workingTime(1620), workingTime(480, 240), workingTime(null)],
    ['0 min', '1 hr', '2 hrs 15 min', '1 working day', '3.4 working days', '2 working days', '']);
});

test('dates are read day first, and never guessed', () => {
  assert.deepEqual(['03/04/2027', '3.4.27', '2027-04-03', '3 April 2027', 'Sat 3rd Apr', '03-Apr-27', '2027-04-03T00:00:00Z'].map((d) => readDate(d, T)), Array(7).fill('2027-04-03'));
  assert.deepEqual(['31/02/2027', '04/13/2027', 'next week', 'ASAP', '', 'April', '1/1/1900'].map((d) => readDate(d, T)), Array(7).fill(null));
});

const PEOPLE = [{ id: 'a', name: 'Ann Lee' }, { id: 'b', name: 'Ben Ray' }, { id: 'b2', name: 'Ben Fox' }];
test('a name matches only when there is one possible person', () => {
  assert.equal(matchPerson('ann', PEOPLE), 'a');
  assert.equal(matchPerson(' Ben Ray ', PEOPLE), 'b');
  assert.equal(matchPerson('Ben', PEOPLE), null);
  assert.equal(matchPerson('Anna', PEOPLE), null);
});

test('an Excel sheet: headings below a title, real dates, repeats and problems', () => {
  const ws = X.utils.aoa_to_sheet([['Team tracker 2027'], [], ['Ref', 'Task', 'Assigned to', 'Deadline', 'Status', 'Priority', 'Project'],
    [1, 'Call the venue', 'Ann', { t: 'n', v: 46395, z: 'dd/mm/yyyy' }, 'In progress', 'High', 'Website'], [2, 'Call the venue', 'Ann', { t: 'n', v: 46395, z: 'dd/mm/yyyy' }, '', '', ''],
    [3, 'Order lunch', 'Ben', 'soon', 'Sort of', 'P1', 'Lunches'], [4, '', 'Ann', '', '', '', ''], [], [5, 'Old one', 'Ann Lee', '', 'Complete', '', '']]);
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Tasks');
  const [s] = readSheets(X, X.write(wb, { type: 'array', bookType: 'xlsx' }), false);
  const { header, map } = guessColumns(s.rows);
  assert.equal(header, 2);
  assert.deepEqual([map.title, map.owner, map.due, map.status, map.priority, map.project], [1, 2, 3, 4, 5, 6]);
  const out = toTasks(s.rows, header, map, { who: { ann: 'a', 'ann lee': 'a' }, projects: [{ id: 'p', name: 'website' }], tasks: [], today: T });
  assert.equal(out.length, 5);
  assert.deepEqual([out[0].due_date, out[0].status, out[0].priority, out[0].project_id, out[0].line], ['2027-01-08', 'in_progress', 'high', 'p', 4]);
  assert.equal(out[1].repeat, true);
  assert.deepEqual(out[2].problems, ['Choose who Ben is', 'No due date']);
  assert.equal(out[2].due_date, null); assert.equal(out[2].notes.length, 3); assert.equal(out[2].priority, 'high');
  assert.deepEqual(out[3].problems, ['No task title', 'No due date']);
  assert.equal(out[4].status, 'done');
});

test('a CSV keeps its dates day first and its accents', () => {
  const [s] = readSheets(X, new TextEncoder().encode('Action,Who,By when\r\n"Write to Zoë, today",Ann,03/04/2027\r\n'), true);
  const { header, map } = guessColumns(s.rows);
  const [t] = toTasks(s.rows, header, map, { who: { ann: 'a' }, projects: [], tasks: [], today: T });
  assert.deepEqual([t.title, t.due_date, t.owner_id, t.problems.length], ['Write to Zoë, today', '2027-04-03', 'a', 0]);
});

test('a CSV saved by Excel in the older Windows format is read too', () => {
  const [s] = readSheets(X, Uint8Array.from('Task,Who\r\nCaf\xe9 booking \xa320,Ann', (c) => c.charCodeAt(0)), true);
  assert.equal(s.rows[1][0], 'Café booking £20');
});

test('"Task owner" is a person, not the task; a task already in Athlete Lab is a repeat', () => {
  const { map } = guessColumns([['Task owner', 'Task name', 'Date due']]);
  assert.deepEqual([map.owner, map.title, map.due], [0, 1, 2]);
  const [t] = toTasks([['x'], ['Send the form']], 0, { title: 0 }, { who: { '': 'a' }, projects: [], tasks: [task({ title: 'send the form ' })], today: T });
  assert.equal(t.repeat, true);
});

// ---- routines
const R = (o) => ({ unit: 'week', every: 1, days: [1, 2, 3, 4, 5], month_day: null, due_time: null, ...o });
const item = (o) => ({ id: 'i', routine_id: 'r', user_id: 'a', private: false, due_on: T, due_at: '2027-01-08T16:00:00Z', closes_at: '2027-01-12T00:00:00Z', done_at: null, skipped_at: null, skip_reason: null, ...o });

test('how often a routine repeats, in words', () => {
  assert.equal(repeats(R({})), 'Every weekday');
  assert.equal(repeats(R({ unit: 'day', due_time: '09:30:00' })), 'Every day, by 9:30am');
  assert.equal(repeats(R({ days: [1, 3, 5], due_time: '12:00' })), 'Every Monday, Wednesday and Friday, by 12pm');
  assert.equal(repeats(R({ every: 2, days: [2] })), 'Every 2 weeks on Tuesday');
  assert.deepEqual([1, 2, 3, 11, 22, 31].map((month_day) => repeats(R({ unit: 'month', month_day }))), ['1st', '2nd', '3rd', '11th', '22nd', 'last day'].map((x) => `Every month on the ${x}`));
  assert.equal(repeats(R({ unit: 'month', every: 3, month_day: 15 })), 'Every 3 months on the 15th');
  assert.equal(repeats(R({ unit: 'month', every: 12, month_day: 15, starts_on: '2027-03-15' })), 'Every year on 15 March');
  assert.equal(repeats(R({ unit: 'month', every: 12, month_day: 31, starts_on: '2027-02-28' })), 'Every year on the last day of February');
});

test('a routine opens in the form as it was saved', () => {
  for (const [freq, f] of [['daily', {}], ['weekdays', {}], ['weekly', { weekday: '4' }], ['monthly', { month_day: '31' }], ['custom', { every: 2, unit: 'week', days: ['1', '4'] }], ['custom', { every: 3, unit: 'month', month_day: '5' }], ['custom', { every: 10, unit: 'day' }]]) {
    assert.equal(frequency(pattern({ freq, ...f })), freq);
  }
  assert.deepEqual(pattern({ freq: 'custom', every: 2, unit: 'week', days: ['1', '4'] }), { unit: 'week', every: 2, days: [1, 4], month_day: null });
  assert.equal(frequency({}), 'weekdays');
  assert.equal(frequency(pattern({ freq: 'days', days: ['1', '3'] })), 'days');
  // 2027-01-15 is a Friday.
  for (const [freq, unit, every] of [['fortnightly', 'week', 2], ['months2', 'month', 2], ['quarterly', 'month', 3], ['halfyearly', 'month', 6], ['yearly', 'month', 12]]) {
    const p = pattern({ freq, first_on: '2027-01-15' });
    assert.deepEqual(p, { unit, every, days: unit === 'week' ? [5] : null, month_day: unit === 'week' ? null : 15, starts_on: '2027-01-15' });
    assert.equal(frequency(p), freq);
    // Set up another way, so it isn't counted from a day it falls on.
    assert.equal(frequency({ ...p, starts_on: '2027-01-12' }), 'custom');
  }
});

test('on time, late, missed and not needed', () => {
  const at = (s) => new Date(s);
  assert.equal(itemState(item({ done_at: '2027-01-08T16:00:00Z' })), 'on_time');
  assert.equal(itemState(item({ done_at: '2027-01-08T16:00:01Z' })), 'late');
  assert.equal(itemState(item({}), at('2027-01-11T23:59:59Z')), 'open');
  assert.equal(itemState(item({}), at('2027-01-12T00:00:00Z')), 'missed');
  assert.equal(itemState(item({ skipped_at: '2027-01-08T10:00:00Z', skip_reason: 'x' }), at('2027-02-01T00:00:00Z')), 'not_needed');
  assert.deepEqual([isLate(item({}), at('2027-01-08T15:00:00Z')), isLate(item({}), at('2027-01-09T15:00:00Z')), isLate(item({}), at('2027-01-13T15:00:00Z'))], [false, true, false]);
});

test('My day has today\'s routines and late ones, late first, but not old finished ones', () => {
  const now = new Date('2027-01-11T10:00:00Z');
  const list = [item({ id: 'today', due_on: '2027-01-11', due_at: '2027-01-12T00:00:00Z', closes_at: '2027-01-13T00:00:00Z' }), item({ id: 'late' }), item({ id: 'old', done_at: '2027-01-08T10:00:00Z' }),
    item({ id: 'caught up', done_at: '2027-01-11T09:00:00Z' }), item({ id: 'missed', closes_at: '2027-01-11T00:00:00Z' })];
  assert.deepEqual(dayItems(list, '2027-01-11', now).map((i) => i.id), ['late', 'caught up', 'today']);
});

test('routine rates leave out what is not needed or still open', () => {
  const g = rates([{ on_time: 6, late: 1, missed: 1, not_needed: 3, open: 2 }, { on_time: 1, late: 0, missed: 0, not_needed: 0, open: 1 }]);
  assert.deepEqual([g.counted, g.done, g.onTime, g.open], [9, 88, 77, 3]);
  assert.equal(rates([]).done, null);
  assert.equal(rates([{ on_time: 999, late: 0, missed: 1, not_needed: 0, open: 0 }]).done, 99);
  assert.deepEqual(period('week', '2027-01-10'), ['2027-01-04', '2027-01-10']);
  assert.deepEqual(period('d30', '2027-01-30'), ['2027-01-01', '2027-01-30']);
});

test('performance periods run Monday to Sunday and by calendar month', () => {
  assert.deepEqual(span('week', '2027-01-10'), ['2027-01-04', '2027-01-10']);
  assert.deepEqual(span('lastweek', '2027-01-04'), ['2026-12-28', '2027-01-03']);
  assert.deepEqual(span('month', '2027-01-04'), ['2027-01-01', '2027-01-04']);
  assert.deepEqual(span('lastmonth', '2027-03-31'), ['2027-02-01', '2027-02-28']);
  assert.deepEqual(span('lastmonth', '2027-01-15'), ['2026-12-01', '2026-12-31']);
});

test('the median is the middle, not the average', () => {
  assert.equal(median([]), null);
  assert.equal(median([30, 5000, 10]), 30);
  assert.equal(median([40, 10, 20, 9000]), 30);
});

const fact = (o) => task({ assigned_at: '2027-01-04T09:00:00Z', started_at: null, assigned_to_done: null, started_to_done: null, blocked: 0, blocked_reason: null, reopened: 0, due_moves: 0, due_moves_all: 0, status_since: null, untimed: false, ...o });
const doneFact = (o) => fact({ status: 'done', completed_at: '2027-01-06T12:00:00Z', assigned_to_done: 100, ...o });
test('each figure is counted from its own list', () => {
  const list = [doneFact({ due_date: '2027-01-06' }), doneFact({ due_date: '2027-01-05', started_to_done: 60, assigned_to_done: 300 }), doneFact({}),
    doneFact({ due_date: '2027-01-06', completed_at: '2027-01-11T00:00:00Z' }), // the day after the period
    fact({ due_date: '2027-01-07' }), fact({ due_date: T, blocked: 30, status: 'blocked' }), fact({ status: 'cancelled', reopened: 2, blocked: 15 }),
    fact({ status: 'done', completed_at: null, untimed: true }), fact({ assigned_at: '2026-12-01T09:00:00Z', due_moves: 3 })];
  const m = measure(list, '2027-01-04', '2027-01-10', T);
  assert.deepEqual([m.assigned.length, m.done.length, m.open.length, m.late.length], [7, 3, 3, 1]);
  assert.deepEqual([m.dated.length, m.onTime.length, m.missed.length, m.rate], [2, 1, 1, 50]);
  assert.deepEqual([m.assignedToDone, m.startedToDone, m.going.length], [100, 60, 1]);
  assert.deepEqual([m.blocked.length, m.blockedFor, m.reopened.length, m.moved.length], [2, 45, 1, 1]);
  assert.equal(measure([], '2027-01-04', T, T).rate, null);
});

test('a task finished late in the evening in summer counts on its UK day', () => {
  const m = measure([doneFact({ due_date: '2027-07-01', completed_at: '2027-07-01T23:30:00Z' })], '2027-07-02', '2027-07-02', '2027-07-02');
  assert.deepEqual([m.done.length, m.rate], [1, 0]);
});

test('workload shows priority, and says when it may be too much', () => {
  assert.equal(mix([fact({ priority: 'low' }), fact({ priority: 'urgent' }), fact({})]), '1 urgent, 1 normal, 1 low');
  const many = (n, o) => Array.from({ length: n }, () => fact(o));
  assert.equal(load(many(7, { due_date: T }), T).heavy, false);
  assert.equal(load(many(8, { due_date: '2027-01-15' }), T).heavy, true);
  assert.equal(load(many(8, { due_date: '2027-01-16' }), T).heavy, false);
  assert.equal(load(many(3, { priority: 'urgent' }), T).heavy, true);
});

test('what to raise gives its reason, and stays quiet otherwise', () => {
  const list = [fact({ title: 'week late', due_date: '2027-01-01' }), fact({ title: 'day late', due_date: '2027-01-07' }), fact({ title: 'stuck', due_date: '2027-02-01', status: 'blocked', blocked_reason: 'venue', status_since: '2027-01-05T09:00:00Z' }),
    fact({ title: 'just stuck', due_date: '2027-02-01', status: 'blocked', blocked_reason: 'x', status_since: '2027-01-07T09:00:00Z' }), fact({ title: 'moved', due_date: '2027-02-01', due_moves_all: 2 }), fact({ title: 'undated' }),
    fact({ title: 'first', due_date: '2027-02-01', to_agree: true, agreed_date: null }), fact({ title: 'later', due_date: '2027-02-01', to_agree: true, agreed_date: '2027-01-20' }), doneFact({ title: 'finished', due_moves_all: 5 })];
  const out = toRaise(list, [{ routine_id: 'r', title: 'Inbox', missed: 2 }, { routine_id: 's', title: 'Once', missed: 1 }], '2026-12-11', T);
  assert.deepEqual(out.map((x) => `${x.title}: ${x.why}`), ['week late: 7 days late', 'stuck: blocked for 3 days: venue', 'moved: due date moved 2 times', 'first: its first due date to agree', 'later: a new due date to agree', 'undated: needs a due date', 'Inbox: missed 2 times last week', 'One-to-one: the last one with you was 28 days ago']);
  assert.equal(toRaise([], [], null, T).length, 1);
  assert.equal(toRaise([], [], undefined, T).length, 0);
});

test('only private tasks can go without a date; any other needs one', () => {
  const g = groupByDue([task({ title: 'work' }), task({ title: 'mine', private: true }), task({ title: 'finished', status: 'done' })], T);
  assert.deepEqual([g.needs.map((t) => t.title), g.none.map((t) => t.title)], [['work'], ['mine']]);
});

test('a sheet\'s rows with no date need one, and one date can fill them in', () => {
  const rows = [['Task', 'Due', 'Status'], ['Call the venue', '', ''], ['Post the forms', '10/01/2027', ''], ['Old', '', 'Done'], ['Call the venue', '', '']], map = { title: 0, due: 1, status: 2 }, o = { who: { '': 'a' }, projects: [], tasks: [], today: T };
  assert.deepEqual(toTasks(rows, 0, map, o).map((t) => t.problems.join()), ['No due date', '', '', 'No due date']);
  const out = toTasks(rows, 0, map, { ...o, due: '2027-01-20' });
  assert.deepEqual(out.map((t) => [t.due_date, t.problems.length, t.repeat]), [['2027-01-20', 0, false], ['2027-01-10', 0, false], [null, 0, false], ['2027-01-20', 0, true]]);
});

test('a first date counts only once a manager agrees it, and the review says it is waiting', () => {
  const on = (o) => doneFact({ due_date: '2027-01-06', completed_at: '2027-01-05T10:00:00Z', assigned_at: '2027-01-04T09:00:00Z', ...o });
  const r = monthRating([on({}), on({}), on({}), on({ title: 'waiting', to_agree: true, agreed_date: null, fair_date: null })], [], '2027-01-01', '2027-01-31', T);
  assert.deepEqual([r.due.length, r.percent, r.toAgree.map((t) => t.title)], [3, 100, ['waiting']]);
});

test('a period is compared with the same number of days before it', () => {
  const p = (...a) => { const x = previous(...a); return x && [x.from, x.to]; };
  assert.deepEqual(p('week', '2027-01-04', '2027-01-06'), ['2026-12-28', '2026-12-30']);
  assert.deepEqual(p('month', '2027-03-01', '2027-03-05'), ['2027-02-01', '2027-02-05']);
  assert.deepEqual(p('month', '2027-03-01', '2027-03-31'), ['2027-02-01', '2027-02-28']);
  assert.deepEqual(p('lastmonth', '2027-02-01', '2027-02-28'), ['2027-01-01', '2027-01-31']);
  assert.deepEqual(p('custom', '2027-01-11', '2027-01-20'), ['2027-01-01', '2027-01-10']);
  assert.equal(previous('custom', '2026-01-01', '2026-12-31'), null);
});

test('the weekly line covers 8 weeks and counts each task once', () => {
  const w = finishedByWeek([doneFact({}), doneFact({ completed_at: '2027-01-03T23:59:00Z' }), doneFact({ completed_at: '2026-11-15T12:00:00Z' }), doneFact({ completed_at: '2027-01-09T12:00:00Z' }), fact({})], T);
  assert.deepEqual([w.length, w[0].from, w[7].from, w[7].to, w[7].part, w[6].part], [8, '2026-11-16', '2027-01-04', T, true, false]);
  assert.deepEqual(w.map((k) => k.tasks.length), [0, 0, 0, 0, 0, 0, 1, 1]);
});

const inJan = (n, on, o = {}) => Array.from({ length: n }, () => doneFact({ due_date: '2027-01-05', completed_at: `2027-01-0${on ? 5 : 6}T12:00:00Z`, ...o }));
const ticks = (on_time, missed, late = 0) => [{ on_time, late, missed, not_needed: 2, open: 1 }];
const grade = (tasks, routines = []) => { const g = monthRating(tasks, routines, '2027-01-01', '2027-01-31', '2027-02-02'); return [g.percent, g.rating]; };

test('a month is rated on what was due and done on time', () => {
  assert.deepEqual(grade([...inJan(9, true), ...inJan(1, false)]), [90, 5]);
  assert.deepEqual(grade([...inJan(8, true), ...inJan(1, false)]), [88, 4]);
  assert.deepEqual(grade([...inJan(3, true), ...inJan(1, false)]), [75, 4]);
  assert.deepEqual(grade([...inJan(11, true), ...inJan(9, false)]), [55, 3]);
  assert.deepEqual(grade([...inJan(1, true), ...inJan(1, false), fact({ due_date: '2027-01-20', status: 'todo' })]), [33, 1]);
  assert.deepEqual(grade([...inJan(2, true), ...inJan(3, false)]), [40, 2]);
  // Tasks 70, routines 30: 0.7 + 0.2 is exactly 90.
  assert.deepEqual(grade(inJan(4, true), ticks(2, 1)), [90, 5]);
  assert.deepEqual(grade(inJan(4, true), ticks(0, 1, 2)), [70, 3]);
});

test('too little to go on gives no rating, and unfair things are left out', () => {
  assert.deepEqual(grade([]), [null, null]);
  assert.deepEqual(grade(inJan(2, false), ticks(1, 1)), [null, null]);
  assert.deepEqual(grade(inJan(2, false), ticks(5, 0)), [100, 5]);
  const more = [...inJan(3, true), ...inJan(1, false, { due_date: '2027-02-01' }), ...inJan(1, false, { due_date: '2026-12-31' }), ...inJan(1, false, { due_date: null }), ...inJan(1, false, { untimed: true }),
    fact({ due_date: '2027-01-10', status: 'cancelled' }), fact({ due_date: '2027-01-10', status: 'blocked' }), fact({ due_date: '2027-01-10', assigned_at: '2027-01-12T09:00:00Z' })];
  assert.deepEqual(grade(more), [100, 5]);
  // Finished before the month began still counts; due today and unfinished does not, yet.
  const g = monthRating([doneFact({ due_date: '2027-01-05', completed_at: '2026-12-20T12:00:00Z' }), fact({ due_date: T, status: 'todo' })], [], ...monthSpan('2027-01', T), T);
  assert.deepEqual([g.due.length, g.onTime.length], [1, 1]);
  assert.deepEqual(monthSpan('2027-02', '2027-03-04'), ['2027-02-01', '2027-02-28']);
});

test('a rating goes by the agreed date, and leave is not held against anyone', () => {
  const late = (o) => Array.from({ length: 5 }, () => doneFact({ due_date: '2027-01-18', completed_at: '2027-01-18T12:00:00Z', due_moves_all: 1, ...o }));
  assert.deepEqual(grade(late({ agreed_date: '2027-01-08', fair_date: '2027-01-08', to_agree: true })), [0, 1]);
  assert.deepEqual(grade(late({ agreed_date: '2027-01-18', fair_date: '2027-01-18', to_agree: false })), [100, 5]);
  assert.deepEqual(grade(late({ due_date: '2027-01-12', agreed_date: '2027-01-12', fair_date: '2027-01-18' })), [100, 5]);
  // Moving it into another month doesn't take it out of this one.
  const g = monthRating([fact({ due_date: '2027-02-20', agreed_date: '2027-01-08', fair_date: '2027-01-08', to_agree: true })], [], '2027-01-01', '2027-01-31', '2027-02-02');
  assert.deepEqual([g.due.length, g.late.length, g.toAgree.length], [1, 1, 1]);
  const at = new Date('2027-01-10T12:00:00Z'), item = (o) => ({ due_at: '2027-01-06T00:00:00Z', closes_at: '2027-01-07T00:00:00Z', done_at: null, skipped_at: null, off_work: true, ...o });
  assert.deepEqual([itemState(item({}), at), itemState(item({ done_at: '2027-01-06T09:00:00Z' }), at), itemState(item({ off_work: false }), at)], ['not_needed', 'on_time', 'missed']);
});

test('Teams days are added up, and what it shows now is only given if it is fresh', () => {
  const at = new Date('2027-01-08T12:00:00Z'), day = (o) => ({ active: 0, meeting: 0, away: 0, offline: 0, longest: 0, state: 'active', state_since: '2027-01-08T11:35:00Z', sampled_at: '2027-01-08T11:55:00Z', ...o });
  const a = activityOf([day({ active: 3600, away: 600, longest: 600 }), day({ active: 1800, meeting: 900, offline: 1200, longest: 900, state: 'away' })], at);
  assert.deepEqual([a.active, a.meeting, a.inactive, a.total, a.longest, a.days], [5400, 900, 1800, 8100, 900, 2]);
  assert.deepEqual(a.now, { state: 'away', seconds: 1500 });
  assert.equal(activityOf([day({ sampled_at: '2027-01-08T11:49:00Z' })], at).now, null);
  assert.deepEqual([activityOf([], at).total, activityOf([], at).now], [0, null]);
  assert.deepEqual([0, 1500, 3600, 3660, 27000].map(clockTime), ['0 min', '25 min', '1 hr', '1 hr 1 min', '7 hrs 30 min']);
});
test('the same job in different words is pointed out; different jobs are not', () => {
  for (const [a, b] of [['Book the hall', 'Please book hall'], ['Send Sam the invoice', 'Send the invoice to Sam'], ['Update the training slides', 'Update training slide'], ['Get a quote for printing', 'Get printing quotes']]) assert.ok(sameAction(a, b), `${a} / ${b}`);
  for (const [a, b] of [['Book the hall', 'Book the train'], ['Pay invoice 12', 'Pay invoice 13'], ['Call the venue', 'Call the venue manager about parking and the fire doors'], ['', ''], ['Send it', 'Book it'], ['Budget', 'Budget for the spring event']]) assert.ok(!sameAction(a, b), `${a} / ${b}`);
});

test('goals: whose turn it is to agree, and the share achieved', () => {
  const g = (status, o = {}) => ({ status, month: '2027-01-01', person_ok_at: 'x', lead_ok_at: 'x', ...o });
  assert.deepEqual([goalNeeds(g('proposed', { person_ok_at: null })), goalNeeds(g('proposed', { lead_ok_at: null })), goalNeeds(g('agreed'))], ['person', 'manager', null]);
  assert.deepEqual(goalRate([g('achieved'), g('partly'), g('carried'), g('proposed'), g('achieved', { month: '2027-02-01' })], '2027-01'), { set: 3, achieved: 1, partly: 1, rate: 33 });
  assert.equal(goalRate([g('proposed')], '2027-01').rate, null);
  assert.deepEqual([reviewMonth('2027-01-24'), reviewMonth('2027-01-25'), reviewMonth('2027-02-03')], ['2026-12', '2027-01', '2027-01']);
});

test('leave is described with its half days', () => {
  const d = (x) => x, l = { starts_on: '2027-01-04', ends_on: '2027-01-04' };
  assert.deepEqual([leaveWhen(l, d), leaveWhen({ ...l, ends_half: true }, d), leaveWhen({ ...l, starts_half: true }, d)], ['2027-01-04', '2027-01-04, morning', '2027-01-04, afternoon']);
  assert.equal(leaveWhen({ ...l, ends_on: '2027-01-06', starts_half: true, ends_half: true }, d), '2027-01-04 (from midday) to 2027-01-06 (until midday)');
  assert.deepEqual([0.5, 1, '2.5', 0].map(dayCount), ['half a day', '1 day', '2.5 days', '0 days']);
});

test('an export says nothing about reviews or sickness unless they were asked for', () => {
  const d = { profile: { name: 'Ann Lee' }, goals: [{ month: '2027-01-01', title: 'Learn', kind: 'personal', measure: 'Pass', target_date: '2027-01-31', status: 'agreed', progress: 0, updates: [] }], areas: [], allowances: [{ year: 2027, days: 25, carried: null }], leave: [] };
  const plain = exportRows(d);
  assert.ok(!/sick|review/i.test(JSON.stringify(plain)));
  assert.ok(plain.every((r) => Object.keys(r).join() === 'Part,When,What,Details,Status'));
  const full = exportRows({ ...d, leave: [{ kind: 'sick', status: 'recorded', starts_on: '2027-01-04', ends_on: '2027-01-04', days: 1 }], reviews: [{ month: '2027-01-01', rating: 4, review: 'Strong', self_review: null, reply: null }] });
  assert.deepEqual(full.slice(-2).map((r) => [r.Part, r.Status]), [['Sick leave', 'Recorded'], ['Manager review', '4 Performing']]);
});

test('each of the four values takes its turn, the same for everyone that day', () => {
  const four = ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'].map((d) => valueFor(d).key);
  assert.equal(new Set(four).size, 4);
  assert.equal(valueFor('2027-01-05').key, four[0]);
});

test('a different quote each day, the same for everyone, and each says who and where', () => {
  const days = QUOTES.map((_, i) => quoteFor(addDays('2027-01-01', i)));
  assert.equal(new Set(days).size, QUOTES.length);
  assert.equal(quoteFor(addDays('2027-01-01', QUOTES.length)), days[0]);
  assert.equal(new Set(QUOTES.map((q) => q.words)).size, QUOTES.length);
  for (const q of QUOTES) assert.ok(q.words.endsWith('.') && q.who && q.role && q.from && !/[\u2013\u2014]/.test(Object.values(q).join()), q.words);
  days.forEach((q, i) => assert.notEqual(q.who, days[(i + 1) % days.length].who));
});

test('the menu has one button for each kind of thing, and every page can still be reached', () => {
  const labels = (m) => m.tabs.map((t) => t.label), pages = (m) => m.tabs.flatMap((t) => (t.pages || [t]).map((p) => p.key)).sort();
  const boss = { leads: [{}], manages: true, lead: true }, staff = { leads: [], manages: false, lead: false };
  assert.deepEqual(labels(menuFor(boss, 'home')), ['Home', 'My day', 'Suggested', 'Tasks', 'Routines', 'Performance', 'People', 'Settings']);
  assert.deepEqual(pages(menuFor(boss, 'home')), ['board', 'calendar', 'day', 'home', 'import', 'leave', 'list', 'people', 'performance', 'review', 'routines', 'settings', 'team']);
  assert.deepEqual(labels(menuFor(staff, 'home')), ['Home', 'My day', 'Suggested', 'Tasks', 'Routines', 'Performance', 'My profile']);
  assert.deepEqual(pages(menuFor(staff, 'home')), ['board', 'calendar', 'day', 'home', 'import', 'leave', 'list', 'performance', 'profile', 'review', 'routines']);
  for (const [w, view, tab, page] of [[boss, 'board', 'Tasks', 'Board'], [boss, 'profile', 'People', 'Profiles'], [boss, 'leave', 'People', 'Time off'], [staff, 'leave', 'My profile', 'Time off']]) {
    const m = menuFor(w, view);
    assert.deepEqual(m.tabs.filter((t) => t.on).map((t) => t.label), [tab]);
    assert.deepEqual(m.pages.filter((p) => p.on).map((p) => p.label), [page]);
  }
});

test('a title has to say what needs doing', () => {
  for (const s of ['Book the hall', 'Pay invoice 7', 'Call Zoë', 'Renew insurance', 'Book it: Venue']) assert.ok(titleClear(s), s);
  for (const s of ['Book it', 'Venue', 'Follow up', 'Quick question', 'Send them this', '']) assert.ok(!titleClear(s), s);
});
test('an import asks for a clearer title, and takes the one typed in', () => {
  const rows = [['Task', 'Status'], ['Venue', ''], ['Venue', 'Done'], ['Book the hall', '']], map = { title: 0, status: 1 }, o = { who: { '': 'a' }, projects: [], tasks: [], today: T, due: '2027-01-20' };
  assert.deepEqual(toTasks(rows, 0, map, o).map((t) => [t.unclear, t.problems.join()]), [[true, 'Title not clear'], [false, ''], [false, '']]);
  const [t] = toTasks(rows, 0, map, { ...o, titles: { 2: 'Find a venue for March' } });
  assert.deepEqual([t.title, t.unclear, t.problems.length], ['Find a venue for March', false, 0]);
});

test('Microsoft 365 is needed first: calendar and routines, never email', () => {
  const a = { status: 'ok', mail: true, calendar: true, routines: true };
  assert.deepEqual([null, undefined, a, { ...a, mail: false }, { ...a, calendar: false }, { ...a, routines: false }, { ...a, status: 'ended' }].map(msNeeds), ['new', 'new', null, null, 'more', 'more', 'ended']);
});
