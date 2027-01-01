// The drawers behind a staff profile: a goal, an area to improve, and leave.
// Used by the profile (work-profile.js), the reviews (work-performance.js)
// and Time off (work-leave.js). The database decides who may do what
// (migration 20270102090000); these only leave out buttons that would fail.
import { initials } from '../charts.js';
import { quoteFor } from '../quotes.js';
import { db, html, render, $, $$, formData, act, must, toast, pill, openDrawer, fmtDate, fmtDateTime } from '../lib.js';
import { GOAL_KIND, GOAL_STATUS, AREA_STATUS, addDays, addMonths, dayCount, goalNeeds, goalOpen, leaveWhen, ukToday } from '../work.js';

const rpc = async (name, args) => must(await db.rpc(name, args));
/** The navy panel that opens a page: its title, where else to go, and its main figures.
 * @param {any} title @param {any} sub @param {any} links @param {any} [body] @param {any} [face] */
export const lead = (title, sub, links, body = '', face = '') => html`<section class="wk-hero is-lead"><header><div class="wk-who">${face}<div><h1>${title}</h1><p>${sub}</p></div></div><div class="btns">${links}</div></header>${body}</section>`;
/** The quote of the day, with who said it and where. @param {string} today */
export const dayQuote = (today) => { const q = quoteFor(today); return html`<figure class="wk-daily"><h2>Today's quote</h2><blockquote>“${q.words}”</blockquote><figcaption><b>${q.who}</b><span>${q.role}</span><span>${q.from}</span></figcaption></figure>`; };
/** A small round portrait, or initials. @param {string | null | undefined} photo @param {string} name */
export const portrait = (photo, name) => html`<span class="wk-portrait" aria-hidden="true">${photo ? html`<img src="${photo}" alt="">` : initials(name)}</span>`;
/** Job titles and photos of people whose profile you can open, by id. A page works without them.
 * @param {string[]} ids @returns {Promise<Record<string, { photo?: string, job_title?: string }>>} */
export async function facesOf(ids) {
  if (!ids.length) return {};
  const { data } = await db.from('work_people').select('user_id, job_title, photo').in('user_id', ids).range(0, 199);
  return Object.fromEntries((data || []).map((p) => [p.user_id, p]));
}

export const monthName = (m) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m.slice(0, 7)}-01T12:00:00Z`));
export const lastDay = (m) => addDays(`${addMonths(m.slice(0, 7), 1)}-01`, -1);
const drawer = (title, body) => { const d = openDrawer(title, body); d.classList.add('wk-drawer'); return d; };
const options = (map, on) => Object.entries(map).map(([k, v]) => html`<option value="${k}" ${k === on ? 'selected' : ''}>${v}</option>`);

// ----------------------------------------------------------------- goals

const GOAL_TONE = { proposed: 'amber', agreed: 'blue', in_progress: 'blue', achieved: 'green', partly: 'amber', not_achieved: 'red', carried: 'grey' };
export const goalPill = (g) => pill(GOAL_TONE[g.status], GOAL_STATUS[g.status]);
/** What a proposal is waiting for, in words. @param {any} g @param {boolean} self */
export const goalWait = (g, self) => { const n = goalNeeds(g); return !n ? '' : (n === 'person') === self ? 'Waiting for you to agree' : self ? 'Waiting for your manager to agree' : 'Waiting for them to agree'; };

/** Propose or change a goal. ctx: { id, name, self, selfLed, areas }
 * @param {any} ctx @param {any} g @param {() => void} done @param {{ month?: string, area?: any }} [start] */
export function editGoal(ctx, g, done, start = {}) {
  const now = ukToday().slice(0, 7), first = (g?.month || `${start.month || now}-01`).slice(0, 7);
  const months = [...new Set([...(g ? [first] : []), ...Array.from({ length: 4 }, (_, i) => addMonths(now, i))])].sort();
  const areas = ctx.areas.filter((a) => a.status !== 'resolved' || a.id === g?.area_id), from = start.area;
  const d = drawer(g ? 'Change goal' : ctx.selfLed ? 'Add a goal' : 'Propose a goal', html`<form class="form" id="wk-g">
    <label class="f">Goal<input name="title" required maxlength="200" value="${g?.title || ''}" placeholder="For example: run a workshop on my own"></label>
    <label class="f">Details (optional)<textarea name="detail" rows="3" maxlength="4000">${g?.detail || (from ? `Comes from an area to improve: ${from.description}` : '')}</textarea></label>
    <label class="f">How will you both know it's been met?<textarea name="measure" rows="2" maxlength="1000" required placeholder="For example: ten people come and most would come again">${g?.measure || ''}</textarea></label>
    <div class="fields"><label class="f">Type<select name="kind">${options(GOAL_KIND, g?.kind || 'professional')}</select></label>
      <label class="f">Month<select name="month">${months.map((m) => html`<option value="${m}-01" ${m === first ? 'selected' : ''}>${monthName(m)}</option>`)}</select></label></div>
    <div class="fields"><label class="f">Target date<input type="date" name="target_date" required value="${g?.target_date || lastDay(first)}"></label>
      ${areas.length ? html`<label class="f">Area to improve (optional)<select name="area_id"><option value="">None</option>${areas.map((a) => html`<option value="${a.id}" ${a.id === (g?.area_id || from?.id) ? 'selected' : ''}>${a.description.slice(0, 60)}</option>`)}</select></label>` : ''}</div>
    ${ctx.selfLed ? '' : html`<p class="small muted">${g && g.status !== 'proposed' ? 'Changing what was agreed asks the other person to agree again.' : `${ctx.self ? 'Your manager' : ctx.name} will be asked to agree it.`}</p>`}
    <div class="btns"><button class="btn">${g ? 'Save' : ctx.selfLed ? 'Add goal' : 'Propose goal'}</button></div></form>`);
  const f = $('#wk-g', d);
  const span = () => { const m = f.month.value; f.target_date.min = m; f.target_date.max = lastDay(m); };
  f.month.addEventListener('change', () => { span(); f.target_date.value = lastDay(f.month.value); }); span();
  if (!g) f.title.focus();
  f.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { await rpc('work_save_goal', { p_id: g?.id || null, p: { ...formData(f), ...(g ? {} : { person_id: ctx.id }) } }); toast(g ? 'Saved.' : ctx.selfLed ? 'Goal added.' : 'Goal proposed.'); d.close(); done(); }); });
}

/** One goal: agree it, add progress, close it or carry it over. @param {any} w @param {any} ctx @param {any} g @param {any[]} goals @param {() => void} done */
export async function openGoal(w, ctx, g, goals, done) {
  const d = drawer('Goal', html`<div id="wk-task"><p class="loading">Loading…</p></div>`), box = $('#wk-task', d);
  const finish = (said) => { toast(said); d.close(); done(); };
  let log;
  try { log = must(await db.from('work_goal_updates').select('*').eq('goal_id', g.id).order('id', { ascending: false }).range(0, 199)); } catch (e) { render(box, html`<p class="muted">That didn't load: ${e.message}</p>`); return; }
  const from = goals.find((x) => x.id === g.carried_from), area = ctx.areas.find((a) => a.id === g.area_id);
  const needs = goalNeeds(g), mineToAgree = needs && (needs === 'person') === ctx.self, going = g.status === 'agreed' || g.status === 'in_progress';
  const removable = g.status === 'proposed' && !log.length && (g.proposed_by === w.me || !ctx.self);
  const entry = (u) => html`<li><span>${[u.status && GOAL_STATUS[u.status], u.progress != null && `${u.progress}%`].filter(Boolean).join(', ')}${u.note ? html`${u.status || u.progress != null ? ': ' : ''}${u.note}` : ''}</span><span class="small muted">${w.name(u.author)}, ${fmtDateTime(u.at)}</span></li>`;
  render(box, html`<div class="wk-t-head"><p class="small muted">${GOAL_KIND[g.kind]} · ${monthName(g.month)}</p><h3 class="wk-t-title">${g.title}</h3><span class="wk-tags">${goalPill(g)}</span></div>
    ${needs ? html`<div class="banner info"><p>${mineToAgree ? `${w.name(g.proposed_by)} proposed this. Accept it, or suggest changes.` : `${goalWait(g, ctx.self)}.`}</p></div>` : ''}
    ${mineToAgree ? html`<div class="btns"><button type="button" class="btn" data-do="accept">Accept goal</button><button type="button" class="btn secondary" data-do="edit">Suggest changes</button></div>` : ''}
    ${g.detail ? html`<section><h3>Details</h3><p class="prose">${g.detail}</p></section>` : ''}
    <section><h3>How you'll both know it's been met</h3><p class="prose">${g.measure || 'Not set. Add one with Change.'}</p></section>
    <dl class="wk-dl"><div><dt>Target date</dt><dd>${fmtDate(g.target_date) || 'None'}</dd></div><div><dt>Proposed by</dt><dd>${w.name(g.proposed_by)}</dd></div>
      ${area ? html`<div><dt>Area to improve</dt><dd>${area.description}</dd></div>` : ''}${from ? html`<div><dt>Carried over from</dt><dd>${monthName(from.month)}</dd></div>` : ''}</dl>
    ${going || g.progress ? html`<section><h3>Progress: ${g.progress}%</h3><div class="wk-bar is-thin" aria-hidden="true"><i style="width:${g.progress}%"></i></div></section>` : ''}
    ${going ? html`<form class="form" id="wk-g-up">${ctx.self ? html`<label class="f">How far along is it? <output id="wk-g-out">${g.progress}%</output><input type="range" name="progress" min="0" max="100" step="5" value="${g.progress}"></label>` : ''}
      <label class="f">${ctx.self ? 'Note (optional)' : 'Add a note'}<textarea name="note" rows="2" maxlength="2000" ${ctx.self ? '' : 'required'}></textarea></label><div class="btns"><button class="btn">${ctx.self ? 'Save progress' : 'Add note'}</button></div></form>
      <form class="form" id="wk-g-end"><fieldset class="wk-gradepick"><legend>Close this goal</legend>${['achieved', 'partly', 'not_achieved'].map((k) => html`<label><input type="radio" name="outcome" value="${k}" required><span>${GOAL_STATUS[k]}</span></label>`)}</fieldset>
        <label class="f">Note (optional)<textarea name="note" rows="2" maxlength="2000"></textarea></label><div class="btns"><button class="btn secondary">Close goal</button></div></form>` : ''}
    <div class="btns">${goalOpen(g) && !mineToAgree ? html`<button type="button" class="btn secondary" data-do="edit">Change</button>` : ''}${goalOpen(g) ? html`<button type="button" class="btn secondary" data-do="carry">Carry over to ${monthName(addMonths(g.month.slice(0, 7), 1) > ukToday().slice(0, 7) ? addMonths(g.month.slice(0, 7), 1) : ukToday().slice(0, 7))}</button>` : g.status !== 'carried' ? html`<button type="button" class="btn secondary" data-do="open">Open again</button>` : ''}${removable ? html`<button type="button" class="btn danger" data-do="remove">Remove</button>` : ''}</div>
    ${log.length ? html`<details class="p-det"><summary><strong class="pl-main">History (${log.length})</strong></summary><ul class="wk-history">${log.map(entry)}</ul></details>` : ''}`);
  const go = { accept: () => rpc('work_accept_goal', { p_id: g.id }).then(() => finish('Goal agreed.')), carry: () => rpc('work_carry_goal', { p_id: g.id }).then(() => finish(ctx.selfLed ? 'Carried over.' : 'Carried over, for the other person to agree.')),
    open: () => rpc('work_close_goal', { p_id: g.id, p_outcome: 'open' }).then(() => finish('Opened again.')), remove: () => rpc('work_remove_goal', { p_id: g.id }).then(() => finish('Removed.')) };
  $$('[data-do]', box).forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.do === 'edit') { d.close(); return editGoal(ctx, g, done); }
    if (b.dataset.do === 'remove' && !confirm('Remove this proposal?')) return;
    act(b, go[b.dataset.do]);
  }));
  const up = $('#wk-g-up', box);
  up?.progress?.addEventListener('input', () => { $('#wk-g-out', box).textContent = `${up.progress.value}%`; });
  up?.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { await rpc('work_update_goal', { p_id: g.id, p_progress: ctx.self ? Number(up.progress.value) : null, p_note: up.note.value.trim() || null }); finish('Saved.'); }); });
  $('#wk-g-end', box)?.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { const f = formData(e.target); await rpc('work_close_goal', { p_id: g.id, p_outcome: f.outcome, p_note: f.note }); finish('Goal closed.'); }); });
}

// ------------------------------------------------------ areas to improve

const AREA_TONE = { open: 'amber', improving: 'blue', resolved: 'green' };
export const areaPill = (a) => pill(AREA_TONE[a.status], AREA_STATUS[a.status]);
/** @param {{ id: string, name: string, self: boolean }} ctx @param {any} a @param {() => void} done @param {{ raisedIn?: string, toGoal?: (a: any) => void }} [o] */
export function editArea(ctx, a, done, { raisedIn, toGoal } = {}) {
  const d = drawer(a ? 'Area to improve' : 'Add an area to improve', html`<form class="form" id="wk-ar"><label class="f">What needs to improve<textarea name="description" rows="3" maxlength="1000" required>${a?.description || ''}</textarea></label>
    <label class="f">Agreed action (optional)<textarea name="action" rows="3" maxlength="2000" placeholder="What will happen, and who will help">${a?.action || ''}</textarea></label>
    <div class="fields"><label class="f">Look at it again on (optional)<input type="date" name="review_on" value="${a?.review_on || ''}"></label>${a ? html`<label class="f">Where it's got to<select name="status">${options(AREA_STATUS, a.status)}</select></label>` : ''}</div>
    <p class="small muted">Seen by ${ctx.self ? 'you and your managers' : `${ctx.name} and their managers`}.${a?.raised_in ? ` Raised in the ${monthName(a.raised_in)} review.` : ''}</p>
    <div class="btns"><button class="btn">${a ? 'Save' : 'Add area'}</button>${a && toGoal && a.status !== 'resolved' ? html`<button type="button" class="btn secondary" id="wk-ar-goal">Turn into a goal</button>` : ''}</div></form>`);
  const f = $('#wk-ar', d);
  if (!a) f.description.focus();
  f.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { await rpc('work_save_area', { p_id: a?.id || null, p: { ...formData(f), ...(a ? {} : { person_id: ctx.id, raised_in: raisedIn ? `${raisedIn}-01` : null }) } }); toast(a ? 'Saved.' : 'Area added.'); d.close(); done(); }); });
  $('#wk-ar-goal', d)?.addEventListener('click', () => { d.close(); toGoal?.(a); });
}

// ----------------------------------------------------------------- leave

const LEAVE = { requested: ['amber', 'Waiting', 'due'], approved: ['green', 'Approved', 'approved'], declined: ['red', 'Declined', 'rejected'], cancelled: ['grey', 'Cancelled'], recorded: ['blue', 'Sick leave'] };
export const leavePill = (l) => pill(...LEAVE[l.status]);
const list = new Intl.ListFormat('en-GB');
const shortDay = (d) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
/** Who else in the team is off then. It never says why. @param {any} w @param {Array<{ person_id: string, days: string[] }>} clashes */
export const clashText = (w, clashes) => (clashes.length ? html`<div class="banner warn"><p>${clashes.map((c) => html`<strong>${w.name(c.person_id)}</strong> is also off on ${list.format(c.days.slice(0, 6).map(shortDay))}${c.days.length > 6 ? ` and ${c.days.length - 6} more days` : ''}. `)}</p></div>` : '');

/** Ask for annual leave or record sickness. ctx: { id, name, self, selfLed, sick }
 * @param {any} w @param {any} ctx @param {'annual' | 'sick'} kind @param {any} l @param {() => void} done */
export function editLeave(w, ctx, kind, l, done) {
  const sick = kind === 'sick', today = ukToday(), decides = !ctx.self || ctx.selfLed;
  const part = !l || l.starts_on !== l.ends_on ? 'all' : l.starts_half ? 'pm' : l.ends_half ? 'am' : 'all';
  const d = drawer(sick ? (l ? 'Change sick leave' : 'Record sick leave') : l ? 'Change leave request' : decides ? 'Add annual leave' : 'Request annual leave', html`<form class="form" id="wk-l">
    ${ctx.self ? '' : html`<p class="muted">For ${ctx.name}.</p>`}
    <div class="fields"><label class="f">First day<input type="date" name="starts_on" required value="${l?.starts_on || ''}" ${sick ? html`max="${today}"` : decides ? '' : html`min="${today}"`}></label><label class="f">Last day<input type="date" name="ends_on" required value="${l?.ends_on || ''}"></label></div>
    <div data-one><label class="f">How much of the day<select name="part">${options({ all: 'All day', am: 'Morning only', pm: 'Afternoon only' }, part)}</select></label></div>
    <div data-many class="checks"><label class="check"><input type="checkbox" name="starts_half" ${l?.starts_half ? 'checked' : ''}> Starts at midday on the first day</label><label class="check"><input type="checkbox" name="ends_half" ${l?.ends_half ? 'checked' : ''}> Ends at midday on the last day</label></div>
    <div id="wk-l-say" aria-live="polite"></div>
    <label class="f">${sick ? 'Reason (optional)' : 'Note (optional)'}<textarea name="note" rows="2" maxlength="1000">${l?.note || ''}</textarea></label>
    <p class="small muted">${sick ? `You don't have to give a reason or any medical details. Seen only by ${ctx.self ? 'you, your manager' : `${ctx.name}, their manager`} and the platform's owner.` : decides ? 'This is approved as soon as you add it.' : 'Your manager will be asked to approve it.'}</p>
    <div class="btns"><button class="btn">${l ? 'Save' : sick ? 'Record sick leave' : decides ? 'Add leave' : 'Send request'}</button></div></form>`);
  const f = $('#wk-l', d), say = $('#wk-l-say', d);
  const values = () => { const v = formData(f), one = v.starts_on === v.ends_on; return { starts_on: v.starts_on, ends_on: v.ends_on, starts_half: one ? v.part === 'pm' : v.starts_half, ends_half: one ? v.part === 'am' : v.ends_half, note: v.note }; };
  let turn = 0;
  const check = async () => {
    if (f.starts_on.value && (!f.ends_on.value || f.ends_on.value < f.starts_on.value)) f.ends_on.value = f.starts_on.value;
    f.ends_on.min = f.starts_on.value;
    const v = values(), one = !v.ends_on || v.starts_on === v.ends_on, mine = ++turn;
    $('[data-one]', f).hidden = !one; $('[data-many]', f).hidden = one;
    if (!v.starts_on) return render(say, '');
    const r = await rpc('work_leave_check', { p_person: ctx.id, p_from: v.starts_on, p_to: v.ends_on, p_starts_half: v.starts_half, p_ends_half: v.ends_half }).catch(() => null);
    if (!r || mine !== turn) return;
    const y = r.years.length === 1 ? r.years[0] : null, back = l && y ? Number(l.days || 0) : 0, left = y?.left == null ? null : Number(y.left) - Number(y.asked) + back - Number(r.days);
    render(say, html`<p class="wk-count-say"><strong>${Number(r.days) ? `This uses ${dayCount(r.days)}` : 'No working days in these dates'}</strong>${r.holidays.length ? `, leaving out ${list.format(r.holidays.map((h) => h.name))}` : ''}.${sick || !Number(r.days) ? '' : left == null ? (r.years.length > 1 ? ' It crosses two leave years, so each part comes out of its own year.' : ' No allowance has been set yet.') : left < 0 ? ` That is ${dayCount(-left)} more than ${ctx.self ? 'you have' : 'they have'}.` : ` ${dayCount(left).replace(/^h/, 'H')} left afterwards.`}</p>${sick ? '' : clashText(w, r.clashes)}`);
  };
  f.addEventListener('change', (e) => { if (e.target.name !== 'note') check(); }); check();
  f.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { await rpc('work_save_leave', { p_id: l?.id || null, p: { ...values(), ...(l ? {} : { person_id: ctx.id, kind }) } }); toast(sick ? 'Sick leave recorded.' : decides ? 'Leave added.' : 'Request sent.'); d.close(); done(); }); });
}

/** One period of leave, with what you can do to it. @param {any} w @param {any} ctx @param {any} l @param {() => void} done */
export function openLeave(w, ctx, l, done) {
  const sick = l.kind === 'sick', can = l.status === 'requested' || l.status === 'recorded' || (l.status === 'approved' && (!ctx.self || ctx.selfLed || l.starts_on > ukToday()));
  const d = drawer(sick ? 'Sick leave' : 'Annual leave', html`<div class="wk-t-head"><p class="small muted">${ctx.self ? 'Yours' : ctx.name}</p><h3 class="wk-t-title">${leaveWhen(l, fmtDate)}</h3><span class="wk-tags">${leavePill(l)}${pill('grey', dayCount(l.days))}</span></div>
    ${l.note ? html`<section><h3>${sick ? 'Reason' : 'Note'}</h3><p class="prose">${l.note}</p></section>` : ''}
    ${l.decided_at ? html`<section><h3>${l.status === 'declined' ? 'Declined' : 'Approved'} by ${w.name(l.decided_by)}</h3>${l.decision_note ? html`<p class="prose">${l.decision_note}</p>` : ''}<p class="small muted">${fmtDateTime(l.decided_at)}</p></section>` : ''}
    <div class="btns">${l.status === 'requested' && !ctx.self ? html`<button type="button" class="btn" id="wk-l-dec">Approve or decline</button>` : ''}${l.status === 'requested' || l.status === 'recorded' ? html`<button type="button" class="btn secondary" id="wk-l-ed">Change</button>` : ''}${can ? html`<button type="button" class="btn danger" id="wk-l-no">${sick ? 'Remove' : 'Cancel leave'}</button>` : ''}</div>
    ${l.status === 'approved' && !can ? html`<p class="small muted">This leave has started, so ask your manager to change it.</p>` : ''}`);
  $('#wk-l-ed', d)?.addEventListener('click', () => { d.close(); editLeave(w, ctx, l.kind, l, done); });
  $('#wk-l-dec', d)?.addEventListener('click', () => { d.close(); location.hash = '#/work/leave'; });
  $('#wk-l-no', d)?.addEventListener('click', (e) => { if (confirm(sick ? 'Remove this sick leave?' : 'Cancel this leave? The days go back to the balance.')) act(e.currentTarget, async () => { await rpc('work_cancel_leave', { p_id: l.id }); toast(sick ? 'Removed.' : 'Leave cancelled.'); d.close(); done(); }); });
}
