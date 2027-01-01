// The front page of Athlete Lab: hello, what today holds, Grow4mation's four
// values and how to run a good day. The values are the company's own words
// (VALUES in work.js, from the brand values document). "Ask for help" adds an
// ordinary task for whoever you ask, so they are told and it can't get lost.
import { db, html, raw, render, $, $$, formData, act, must, toast, openDrawer } from '../lib.js';
import { VALUES, valueFor, groupByDue, isOpen, ukToday } from '../work.js';
import { askToConnect } from './work-connect.js';
import { newTask } from './work-task.js';

// The runner from the Grow4mation logo, drawn from the brand values document.
const RUNNER = 'M499,0l9 0l10 2l9 5l11 10l8 10l8 15l2 9l-1 5l-5 5l-7 3l-4 5l-2 12l-5 8l-4 17l-8-1l-4 4l-5 0l-2 4l-5 1l-4 5l-4 3l-3-1l-4-4l-10-15l-8 0l-4 2l0 2l15 15l12 15l6 9l3 9l19 21l16 25l2-1l12-21l8-18l6-18l-3-6l-17-18l-11-8l0-3l4-2l5 1l11 6l5-1l3-2l3-7l2-8l1-20l2-8l2-2l2 2l0 26l2 3l3-4l3-22l2-6l2-2l2 0l2 3l-4 26l0 5l3-2l9-22l4-4l2 1l0 3l-9 26l0 5l2 2l3 0l14-14l2-2l2 1l-1 5l-15 19l-8 19l-21 74l-18 45l-3 6l-5 3l-15-2l-6-3l-14-17l-28-28l-21-25l-2-1l-14 11l-18 7l-17 23l-8 6l-12 7l-6 4l-7 11l-8 19l62 26l30 14l34 20l23 16l8 8l5 15l2 14l-2 7l-2 5l-8 9l-10 5l-78 28l-29 7l-24 8l-22 10l-21 12l-2 3l6 9l0 3l-3 3l-14 2l-11 10l-13 20l-7 32l-3 4l-4 1l-6-3l-6-12l-4-12l-2-15l0-19l5-13l0-18l1-20l2-13l6-13l3-3l3 0l31 8l4 4l3 0l31-15l34-19l13-15l24-16l-21 3l-26 0l-28-3l-27-5l-18 25l-12 14l-25 22l-47 35l-15 20l-6 4l-21 5l-11 6l-27 22l-48 33l-24 23l-10 12l0 2l8 1l3 2l-7 9l-2 6l-2 10l0 14l2 7l15 15l4 6l2 5l-6 4l-11 0l-11-3l-10-4l-15-14l-10-24l-12-14l-8-12l-5-13l1-4l6-7l12-6l7-6l3-1l4 3l3-1l22-23l43-53l18-17l17-11l26-9l41-71l22-25l24-22l-4-26l2-15l6-15l6-9l8-9l10-9l12-7l20-23l2-25l11-69l3-36l-2-2l-35-4l-41-12l-8 2l-23 13l-12 4l-17 4l-55 28l-3 6l-1 17l-8 11l-3 7l-2 8l-2 2l-2-2l-2-6l0-4l3-7l1-3l-4-4l-6-2l-7 0l-6 2l-23 16l-7 3l-2-1l0-2l1-2l13-12l14-10l1-2l-3-1l-27 9l-5 1l-1-2l2-2l18-11l-20 3l-2-2l1-2l28-11l0-1l-3 0l-16-1l-2-2l4-2l11-2l13 1l29-6l51-34l67-39l49-3l57 1l22 6l20 2l19 4l34 11l8 0l10-4l6-6l10-18l8-10l12-9l12-4z';
// Speed lines: where each starts behind the runner, how far back it goes, and its height.
const LINES = [[330, 190, 160], [420, 230, 232], [400, 170, 318], [360, 200, 404], [320, 172, 486], [230, 176, 566]];
const runner = raw(`<svg class="wh-run" viewBox="0 0 900 700" aria-hidden="true"><defs>
  <linearGradient id="wh-g" gradientUnits="userSpaceOnUse" x1="0" y1="560" x2="620" y2="80"><stop offset="0" stop-color="#1fb57a"/><stop offset=".52" stop-color="#7b4df5"/><stop offset="1" stop-color="#f2702e"/></linearGradient>
  <linearGradient id="wh-l" gradientUnits="userSpaceOnUse" x1="165" y1="0" x2="440" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient></defs>
  <g class="wh-lines">${LINES.map(([x, back, y], i) => `<path class="is-${i}" d="M${back} ${y}H${x + 40}"/>`).join('')}</g><path class="wh-body" transform="translate(250 16)" d="${RUNNER}"/></svg>`);

const count = (n, one, many, href) => html`<a class="wh-fig" href="${href}"><b>${n}</b><span>${n === 1 ? one : many}</span></a>`;

/** @param {any} el @param {any} w @param {any[]} tasks @param {() => void} refresh @param {any[]} routines */
export default function labHome(el, w, tasks, refresh, routines) {
  const t = ukToday(), mine = tasks.filter((x) => x.owner_id === w.me), g = groupByDue(mine, t);
  const done = mine.filter((x) => x.completed_at && ukToday(new Date(x.completed_at)) === t).length;
  const left = routines.filter((i) => !i.done_at && !i.skip_reason && i.due_on <= t).length;
  const first = (w.name(w.me) || '').split(' ')[0];
  // One clear place to start: late work first, then today's, the most urgent of each.
  const rank = { urgent: 0, high: 1, normal: 2, low: 3 };
  const next = [g.overdue, g.today].map((l) => [...l].filter((x) => x.status !== 'blocked').sort((a, b) => rank[a.priority] - rank[b.priority])[0]).find(Boolean);
  const today = valueFor(t), again = el.querySelector('.wh');
  render(el, html`<div class="wh">
    <section class="wh-hero ${again ? '' : 'is-new'}">
      ${runner}
      <div class="wh-words"><p class="wh-date">${new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' }).format(new Date())}</p>
        <h1>Hello${first ? html`, ${first}` : ''}</h1>
        <p class="wh-say">Be brave, leave things better than you found them, lift the people around you and finish what you start.</p>
        <p class="wh-say">Plan your day, get ahead of it, and always ask for help.</p>
        <div class="btns"><a class="btn" href="#/work/day">Start my day</a><button type="button" class="btn secondary" data-help>Ask for help</button></div></div>
      <div class="wh-figs">${count(g.overdue.length, 'late', 'late', '#/work/day')}${count(g.today.length, 'due today', 'due today', '#/work/day')}${count(left, 'routine left', 'routines left', '#/work/day')}${count(done, 'done today', 'done today', '#/work/day')}</div>
      ${next ? html`<button type="button" class="wh-next" data-task="${next.id}"><span>Start with</span><b>${next.title}</b></button>` : g.overdue.length + g.today.length ? html`<button type="button" class="wh-next" data-help><span>What's due is blocked.</span><b>Ask for help with it.</b></button>` : html`<p class="wh-next"><span>Nothing is due.</span><b>A good day to get ahead.</b></p>`}
    </section>
    <div id="wk-ask" hidden></div>
    <section class="wh-values" aria-labelledby="wh-v"><h2 id="wh-v">What we stand for</h2>
      <div class="wh-vals"><div class="wh-names">${VALUES.map((v) => html`<button type="button" data-value="${v.key}" aria-pressed="${String(v === today)}">${v.name}</button>`)}</div>
        <div class="wh-value" id="wh-value" aria-live="polite"></div></div></section>
    <section class="wh-how" aria-labelledby="wh-h"><h2 id="wh-h">How to run your day</h2><div>
      <article><h3>Plan it first</h3><p>Before you open your inbox, choose the three things that matter most. Do the hardest one while you're fresh.</p><a href="#/work/day">See my day</a></article>
      <article><h3>Be proactive</h3><p>Don't wait to be asked. If you can see something coming, start it, and tell people early if a date will move.</p><button type="button" class="linkbtn" data-add>Add a task</button></article>
      <article><h3>Always ask for help</h3><p>Ask, and ask early. Nobody expects you to have every answer, and a quick question now saves a late task later.</p><button type="button" class="linkbtn" data-help>Ask someone</button></article></div></section></div>`);
  const show = (v) => { $$('[data-value]', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === v.key)));
    render($('#wh-value', el), html`<p class="wh-tag">${v === today ? 'Today\'s value' : 'One of our four values'}</p><p>${v.words}</p><p class="wh-do"><span>Try this today</span>${v.today}</p>`); };
  $$('[data-value]', el).forEach((b) => b.addEventListener('click', () => show(VALUES.find((v) => v.key === b.dataset.value))));
  show(today);
  $$('[data-help]', el).forEach((b) => b.addEventListener('click', () => askForHelp(w, mine, refresh)));
  $('[data-add]', el).addEventListener('click', () => newTask(w, {}, refresh));
  askToConnect($('#wk-ask', el), w).catch(() => {});
}

function askForHelp(w, mine, done) {
  const people = w.people.filter((p) => p.active && p.id !== w.me), boss = w.person(w.me)?.manager_id;
  if (!people.length) { toast('There\'s nobody else in Athlete Lab to ask yet.'); return; }
  // Private tasks are left out: their titles are for nobody else.
  const about = mine.filter((t) => isOpen(t) && !t.private);
  const d = openDrawer('Ask for help', html`<p class="muted">They'll get a notification, and it goes in their list for today.</p><form class="form" id="wh-help">
    <label class="f">Who can help?<select name="who">${[...people].sort((a, b) => Number(b.id === boss) - Number(a.id === boss)).map((p) => html`<option value="${p.id}">${p.name}${p.id === boss ? ' (your manager)' : ''}</option>`)}</select></label>
    <label class="f">What do you need?<textarea name="need" rows="4" maxlength="2000" required placeholder="For example: I'm not sure which venue to book. Can we talk it through?"></textarea></label>
    ${about.length ? html`<label class="f">Is it about one of your tasks?<select name="task"><option value="">No</option>${about.map((t) => html`<option value="${t.id}">${t.title}</option>`)}</select></label>` : ''}
    <div class="btns"><button class="btn">Send</button><button type="button" class="btn secondary" data-close>Not now</button></div></form>`);
  $('textarea', d).focus();
  $('#wh-help', d).addEventListener('submit', (e) => {
    e.preventDefault();
    act(e.submitter, async () => {
      const f = formData(e.target), t = about.find((x) => x.id === f.task), me = w.name(w.me);
      must(await db.rpc('work_save_task', { p_id: null, p: { owner_id: f.who, due_date: ukToday(), title: `Help ${me}${t ? ` with: ${t.title}` : ''}`.slice(0, 200), description: t ? `${f.need}\n\nAbout task #${t.ref}: ${t.title}` : f.need } }));
      toast(`Sent to ${w.name(f.who)}.`); d.close(); done();
    });
  });
}
