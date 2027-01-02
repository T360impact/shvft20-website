// The front page of Athlete Lab: hello, what today holds, a quote, Grow4mation's four
// values and how to run a good day. The values speak to the person reading
// (VALUES in work.js). "Ask for help" adds an
// ordinary task for whoever you ask, so they are told and it can't get lost.
import { db, html, render, $, $$, formData, act, must, toast, openDrawer } from '../lib.js';
import { VALUES, valueFor, groupByDue, isOpen, ukToday } from '../work.js';
import { askToConnect } from './work-connect.js';
import { newTask } from './work-task.js';
import { dayQuote, wireQuote } from './work-quotes.js';
import { runner } from './brand-art.js';

/** The first line of what they need, short enough for a title. @param {string} s */
const short = (s) => { const t = s.trim().split('\n')[0]; return t.length > 80 ? `${t.slice(0, 79).replace(/\s+\S*$/, '')}…` : t; };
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
        <p class="wh-say">Show up even when it's hard. Back yourself, get a little better today and finish what you start.</p>
        <p class="wh-say">Plan your day, get ahead of it, and always ask for help.</p>
        <div class="btns"><a class="btn" href="#/work/day">Start my day</a><button type="button" class="btn secondary" data-help>Ask for help</button></div></div>
      <div class="wh-figs">${count(g.overdue.length, 'late', 'late', '#/work/day')}${count(g.today.length, 'due today', 'due today', '#/work/day')}${count(left, 'routine left', 'routines left', '#/work/day')}${count(done, 'done today', 'done today', '#/work/day')}</div>
      ${next ? html`<button type="button" class="wh-next" data-task="${next.id}"><span>Start with</span><b>${next.title}</b></button>` : g.overdue.length + g.today.length ? html`<button type="button" class="wh-next" data-help><span>What's due is blocked.</span><b>Ask for help with it.</b></button>` : html`<p class="wh-next"><span>Nothing is due.</span><b>A good day to get ahead.</b></p>`}
    </section>
    <div id="wk-ask" hidden></div>
    ${dayQuote(w)}
    <section class="wh-values" aria-labelledby="wh-v"><h2 id="wh-v">How you show up</h2>
      <div class="wh-vals"><div class="wh-names">${VALUES.map((v) => html`<button type="button" data-value="${v.key}" aria-pressed="${String(v === today)}">${v.name}</button>`)}</div>
        <div class="wh-value" id="wh-value" aria-live="polite"></div></div></section>
    <section class="wh-how" aria-labelledby="wh-h"><h2 id="wh-h">How to run your day</h2><div>
      <article><h3>Plan it first</h3><p>Before you open your inbox, choose the three things that matter most. Do the hardest one while you're fresh.</p><a href="#/work/day">See my day</a></article>
      <article><h3>Be proactive</h3><p>Don't wait to be asked. If you can see something coming, start it, and tell people early if a date will move.</p><button type="button" class="linkbtn" data-add>Add a task</button></article>
      <article><h3>Always ask for help</h3><p>Ask, and ask early. Nobody expects you to have every answer, and a quick question now saves a late task later.</p><button type="button" class="linkbtn" data-help>Ask someone</button></article></div></section></div>`);
  const show = (v) => { $$('[data-value]', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === v.key)));
    render($('#wh-value', el), html`<p class="wh-tag">${v === today ? 'Today\'s value' : 'One of our four values'}</p><p class="wh-lead">${v.lead}</p><p>${v.words}</p><p class="wh-do"><span>Try this today</span>${v.today}</p>`); };
  $$('[data-value]', el).forEach((b) => b.addEventListener('click', () => show(VALUES.find((v) => v.key === b.dataset.value))));
  show(today);
  $$('[data-help]', el).forEach((b) => b.addEventListener('click', () => askForHelp(w, mine, refresh)));
  $('[data-add]', el).addEventListener('click', () => newTask(w, {}, refresh));
  wireQuote(el);
  askToConnect($('#wk-ask', el), w).catch(() => {});
}

function askForHelp(w, mine, done) {
  const people = w.people.filter((p) => p.active && p.id !== w.me), boss = w.person(w.me)?.manager_id;
  if (!people.length) { toast('There\'s nobody else in Athlete Lab to ask yet.'); return; }
  // Private tasks are left out: their titles are for nobody else.
  const about = mine.filter((t) => isOpen(t) && !t.private);
  const d = openDrawer('Ask for help', html`<p class="muted">They'll get a notification, and it goes in their list for today.</p><form class="form" id="wh-help">
    <label class="f">Who can help?<select name="who">${[...people].sort((a, b) => Number(b.id === boss) - Number(a.id === boss)).map((p) => html`<option value="${p.id}">${w.titled(p.id)}${p.id === boss ? ' (your manager)' : ''}</option>`)}</select></label>
    <label class="f">What do you need?<textarea name="need" rows="4" maxlength="2000" required placeholder="For example: I'm not sure which venue to book. Can we talk it through?"></textarea></label>
    ${about.length ? html`<label class="f">Is it about one of your tasks?<select name="task"><option value="">No</option>${about.map((t) => html`<option value="${t.id}">${t.title}</option>`)}</select></label>` : ''}
    <div class="btns"><button class="btn">Send</button><button type="button" class="btn secondary" data-close>Not now</button></div></form>`);
  $('textarea', d).focus();
  $('#wh-help', d).addEventListener('submit', (e) => {
    e.preventDefault();
    act(e.submitter, async () => {
      const f = formData(e.target), t = about.find((x) => x.id === f.task), me = w.name(w.me);
      must(await db.rpc('work_save_task', { p_id: null, p: { owner_id: f.who, due_date: ukToday(), title: `Help ${me}${t ? ` with: ${t.title}` : `: ${short(f.need)}`}`.slice(0, 200), description: t ? `${f.need}\n\nAbout task #${t.ref}: ${t.title}` : f.need } }));
      toast(`Sent to ${w.name(f.who)}.`); d.close(); done();
    });
  });
}
