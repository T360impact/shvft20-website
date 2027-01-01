// Staff profiles.
//   #/work/profile        yours
//   #/work/profile/<id>   someone you manage
//   #/work/people         everyone whose profile you can open
// Goals, areas to improve, reviews and leave are seen by the person, their
// managers and the platform's owner; sick leave only by the person, their own
// manager and the owner. The database decides (migration 20270102090000), and
// records each look at someone else's reviews or sick leave.
import { db, html, raw, render, $, $$, act, must, toast, pill, openDrawer, sectionGroup, formData, fmtDate, fmtDateTime, downloadCsv } from '../lib.js';
import { RATINGS, GOAL_KIND, addDays, addMonths, dayCount, exportRows, goalNeeds, goalOpen, goalRate, leaveWhen, reviewMonth, ukToday } from '../work.js';
import { initials } from '../charts.js';
import { card, closeInfos, monthFacts, openReview, ratingPill } from './work-performance.js';
import { icon } from '../icons.js';
import { accountsOn } from './work-connect.js';
import { areaPill, editArea, editGoal, editLeave, goalPill, goalWait, leavePill, monthName, openGoal, openLeave, facesOf, portrait } from './work-staff.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pattern = (p) => `${p.work_days.join() === '1,2,3,4,5' ? 'Monday to Friday' : p.work_days.map((d) => DAYS[d - 1]).join(', ')}, ${p.day_start} to ${p.day_end}`;
const more = (rows, n, label, row) => html`<ul class="wk-list">${rows.slice(0, n).map(row)}</ul>${rows.length > n ? html`<details class="p-det wk-pad"><summary><strong class="pl-main">${label} (${rows.length - n})</strong></summary><ul class="wk-list">${rows.slice(n).map(row)}</ul></details>` : ''}`;
const none = (t) => html`<p class="muted small wk-pad">${t}</p>`;
const shortMonth = (m) => new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${m}-01T12:00:00Z`));

/** Columns by month. A month with nothing says so, rather than looking like zero. */
const columns = (rows, max, label) => html`<ul class="wk-cols">${rows.map((r) => html`<li><b>${r.n == null ? '–' : r.text}</b><span class="wk-col-t" aria-hidden="true"><i style="height:${r.n == null ? 0 : Math.max(3, (100 * r.n) / max)}%"></i></span><span class="wk-col-m">${shortMonth(r.month)}<span class="sr-only">: ${r.n == null ? 'nothing' : label(r)}</span></span></li>`)}</ul>`;

/** The top of the page: who it is, their picture, and a fine ring around it with a
 * quarter for each part of the profile. A quarter fills by its own share; the
 * words beside it say what that is.
 * @param {{ photo: string | null, name: string, role: string, self: boolean, links: any }} who
 * @param {Array<{ go: string, label: string, big: string, sub: string, share: number }>} parts clockwise from the top right */
const hero = ({ photo, name, role, self, links }, parts) => {
  const R = 94, C = 2 * Math.PI * R, q = C / 4, gap = 12, full = q - gap;
  const arc = (i, len, cls) => (len > 0 ? html`<circle cx="100" cy="100" r="${R}" class="${cls}" stroke-dasharray="${len} ${C}" stroke-dashoffset="${-(i * q + gap / 2)}"/>` : '');
  const face = photo ? html`<img src="${photo}" alt="${name}">` : html`<b aria-hidden="true">${initials(name)}</b>`;
  return html`<section class="wk-hero" aria-label="${self ? 'You' : name} at a glance"><header><div><h1>${name}</h1><p>${role}</p></div><div class="btns">${links}</div></header>
    <div class="wk-hero-in"><div class="wk-hero-pic"><svg viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="wk-hero-g" gradientUnits="userSpaceOnUse" x1="100" y1="10" x2="100" y2="190"><stop offset="0" stop-color="#1fb57a"/><stop offset=".52" stop-color="#8b63f7"/><stop offset="1" stop-color="#f2702e"/></linearGradient></defs>
        ${parts.map((p, i) => html`${arc(i, full, 'is-back')}${arc(i, full * Math.min(1, Math.max(0, p.share)), 'is-on')}`)}</svg>
      ${self ? html`<button type="button" class="wk-face" data-add="photo" aria-label="${photo ? 'Change your photo' : 'Add your photo'}">${face}${photo ? '' : html`<small>Add photo</small>`}</button>` : html`<span class="wk-face">${face}</span>`}</div>
    ${parts.map((p, i) => html`<button type="button" class="wk-hero-p is-${i}" data-go="${p.go}"><span>${p.label}</span><b>${p.big}</b><small>${p.sub}</small></button>`)}</div></section>`;
};

let goalMonth = '';
/** @param {any} el @param {any} w @param {string} [who] */
export default async function profile(el, w, who) {
  const id = who || w.me, today = ukToday(), thisMonth = today.slice(0, 7);
  const [d, goals, areas] = await Promise.all([db.rpc('work_profile', { p_person: id }).then(must), db.from('work_goals').select('*').eq('person_id', id).order('created_at').range(0, 999).then(must),
    db.from('work_areas').select('*').eq('person_id', id).order('created_at', { ascending: false }).range(0, 499).then(must)]);
  if (!el.isConnected) return;
  const p = d.person, self = d.self, name = w.name(id), first = name.split(' ')[0], y = d.leave, nx = d.leave_next;
  const again = () => profile(el, w, who).catch((e) => toast(e.message, 'error'));
  const ctx = { id, name, self, selfLed: d.self_led, areas, sick: d.sees_sick };

  // Goals for one month, plus anything older that nobody closed.
  goalMonth = goalMonth || thisMonth;
  const months = [...new Set([...goals.map((g) => g.month.slice(0, 7)), goalMonth, thisMonth, addMonths(thisMonth, 1)])].sort().reverse();
  const shown = goals.filter((g) => g.month.startsWith(goalMonth)), old = goals.filter((g) => goalOpen(g) && g.month.slice(0, 7) < thisMonth && !shown.includes(g));
  const goalRow = (g) => html`<li class="wk-row"><button type="button" class="wk-open" data-goal="${g.id}"><span class="wk-title">${g.title}</span><span class="small muted">${[GOAL_KIND[g.kind], g.target_date && `by ${fmtDate(g.target_date)}`, g.carried_from && 'carried over', goalWait(g, self)].filter(Boolean).join(' · ')}</span>${g.status === 'agreed' || g.status === 'in_progress' ? html`<span class="wk-mini"><span aria-hidden="true"><i style="width:${g.progress}%"></i></span>${g.progress}%</span>` : ''}</button><span class="wk-tags">${goalPill(g)}</span></li>`;
  const rate = goalRate(goals, goalMonth), next = addMonths(thisMonth, 1), due = reviewMonth(today);
  const review = d.reviews.find((r) => r.month.startsWith(due)), nextSet = goals.some((g) => g.month.startsWith(next) && ['agreed', 'in_progress'].includes(g.status));
  const late = addDays(today, 7).slice(0, 7) > thisMonth;

  // What needs doing now, first.
  const toAgree = goals.filter((g) => goalNeeds(g) && (goalNeeds(g) === 'person') === self);
  const job = (go, text) => html`<li><button type="button" data-go="${go}"><span>${text}</span>${raw(icon('chevron', 16))}</button></li>`;
  const jobs = [toAgree.length && job('Goals', `${plural(toAgree.length, 'goal')} for you to agree`), late && !nextSet && job('Goals', `Agree ${self ? 'your' : `${first}'s`} goals for ${monthName(next)}`),
    old.length && job('Goals', `${plural(old.length, 'goal')} from earlier months to close or carry over`),
    self && !review?.self_review && !review?.rating && job('Performance', `Write your ${monthName(due)} self review`), !self && !review?.rating && job('Performance', `Write ${first}'s ${monthName(due)} review${review?.self_review ? '. Their self review is ready' : ''}`),
    ...areas.filter((a) => a.status !== 'resolved' && a.review_on && a.review_on <= today).map((a) => job('Areas to improve', `Look again at: ${a.description.slice(0, 80)}`))].filter(Boolean);

  // The last 12 months of ratings and goals.
  const year = Array.from({ length: 12 }, (_, i) => addMonths(thisMonth, i - 11)), rated = d.reviews.filter((r) => r.rating);
  const ratingCols = year.map((m) => { const r = rated.find((x) => x.month.startsWith(m)); return { month: m, n: r?.rating ?? null, text: r?.rating}; });
  const rateCols = year.map((m) => { const r = goalRate(goals, m); return { month: m, n: r.rate, text: `${r.rate}%`, ...r }; });
  const reviewRow = (r) => html`<li class="wk-row"><button type="button" class="wk-open" data-review="${r.month.slice(0, 7)}"><span class="wk-title">${monthName(r.month)}</span><span class="small muted">${r.rating ? [r.note && 'Manager\'s comments', r.self_review && 'self review', r.reply && 'reply'].filter(Boolean).join(', ') || 'No comments' : 'Self review written, waiting for the manager'}</span></button><span class="wk-tags">${r.rating ? ratingPill(r.rating) : pill('amber', 'Not finished', 'due')}</span></li>`;

  const areaRow = (a) => html`<li class="wk-row"><button type="button" class="wk-open" data-area="${a.id}"><span class="wk-title">${a.description}</span><span class="small muted">${[a.action, a.review_on && a.status !== 'resolved' && `look again on ${fmtDate(a.review_on)}`, goals.some((g) => g.area_id === a.id) && 'linked to a goal'].filter(Boolean).join(' · ') || 'No action agreed yet'}</span></button><span class="wk-tags">${areaPill(a)}</span></li>`;
  const live = areas.filter((a) => a.status !== 'resolved'), fixed = areas.filter((a) => a.status === 'resolved');
  const annual = d.leave_rows.filter((l) => l.kind === 'annual'), sick = d.leave_rows.filter((l) => l.kind === 'sick' && l.status === 'recorded');
  const coming = annual.filter((l) => l.ends_on >= today && ['requested', 'approved'].includes(l.status)).reverse(), past = annual.filter((l) => !coming.includes(l));
  const leaveRow = (l) => html`<li class="wk-row"><button type="button" class="wk-open" data-leave="${l.id}"><span class="wk-title">${leaveWhen(l, fmtDate)}</span><span class="small muted">${dayCount(l.days)}${l.decision_note ? `: ${l.decision_note}` : ''}</span></button><span class="wk-tags">${leavePill(l)}</span></li>`;
  const bal = (n, label, sub = '') => html`<div class="wk-bal"><b>${n}</b><span>${label}${sub ? html`<small>${sub}</small>` : ''}</span></div>`;
  const add = (key, label) => html`<button type="button" class="btn secondary small" data-add="${key}">${label}</button>`;

  const nowRate = goalRate(goals, thisMonth), top = rated[0], whole = Number(y.allowance) + Number(y.carried);
  const parts = [{ go: 'Performance', label: 'Rating', big: top ? `${top.rating} of 5` : 'None yet', sub: top ? `${RATINGS[top.rating]}, ${monthName(top.month)}` : 'No reviews yet', share: top ? top.rating / 5 : 0 },
    { go: 'Annual leave', label: 'Annual leave', big: y.allowance == null ? 'Not set' : `${Number(y.left)} left`, sub: y.allowance == null ? 'No allowance yet' : `of ${dayCount(whole)}`, share: y.allowance == null || !whole ? 0 : Number(y.left) / whole },
    { go: 'Areas to improve', label: 'Areas to improve', big: live.length ? `${live.length} open` : 'None open', sub: areas.length ? `${fixed.length} of ${areas.length} resolved` : 'None added', share: areas.length ? fixed.length / areas.length : 0 },
    { go: 'Goals', label: 'Goals', big: nowRate.set ? `${nowRate.achieved} of ${nowRate.set}` : 'None yet', sub: nowRate.set ? `achieved, ${monthName(thisMonth)}` : `agreed for ${monthName(thisMonth)}`, share: nowRate.set ? nowRate.achieved / nowRate.set : 0 }];
  const links = html`${w.leads.length ? html`<a href="#/work/people">All profiles</a>` : ''}${self || w.person(id)?.mine ? html`<a href="#/work/performance/p/${id}">One-to-ones and figures</a>` : ''}`;
  render(el, html`<div class="wk-prof">${hero({ photo: p.photo, name, self, links, role: [p.job_title, p.team].filter(Boolean).join(' · ') || (self ? 'Your profile' : 'Profile') }, parts)}
    ${jobs.length ? html`<section class="wk-cd wk-now-do"><header><h2>To do now</h2></header><ul>${jobs}</ul></section>` : ''}
    <div class="wk-groups">
      ${sectionGroup({ title: 'About', meta: [p.manager ? `Managed by ${p.manager}` : 'No manager', p.country].join(' · '), body: html`<div class="wk-pad"><dl class="wk-dl"><div><dt>Role</dt><dd>${p.job_title || 'Not set'}</dd></div><div><dt>Manager</dt><dd>${p.manager || 'Nobody'}</dd></div><div><dt>Team</dt><dd>${p.team || 'Not set'}</dd></div><div><dt>Start date</dt><dd>${fmtDate(p.start_date) || 'Not set'}</dd></div>
          <div><dt>Country</dt><dd>${p.country}</dd></div><div><dt>Public holidays</dt><dd>${p.holidays_from}</dd></div><div><dt>Working pattern</dt><dd>${pattern(p)}</dd></div></dl>
        ${p.about ? html`<p class="prose">${p.about}</p>` : ''}${self ? html`<div class="btns">${add('photo', p.photo ? 'Change your photo' : 'Add your photo')}${add('about', p.about ? 'Change your introduction' : 'Add an introduction')}</div><p class="small muted">An Athlete Lab admin changes the rest, in People and projects.</p>` : ''}</div>` })}
      ${sectionGroup({ title: 'Goals', meta: rate.set ? `${monthName(goalMonth)}: ${rate.achieved} of ${rate.set} achieved` : `${monthName(goalMonth)}: none agreed`, open: true, body: html`<div class="wk-pad"><label class="f wk-inline-f">Month<select id="wk-g-month">${months.map((m) => html`<option value="${m}" ${m === goalMonth ? 'selected' : ''}>${monthName(m)}</option>`)}</select></label></div>
        ${shown.length ? html`<ul class="wk-list">${shown.map(goalRow)}</ul>` : none('No goals for this month yet.')}
        ${old.length ? html`<div class="wk-raise"><h3>Still open from earlier months</h3><ul class="wk-list">${old.map(goalRow)}</ul></div>` : ''}
        <div class="wk-pad">${add('goal', d.self_led ? 'Add a goal' : 'Propose a goal')}<p class="small muted">Either of you can propose a goal. It counts once you have both agreed it.</p></div>` })}
      ${sectionGroup({ title: 'Performance', meta: rated.length ? `${monthName(rated[0].month)}: ${rated[0].rating}, ${RATINGS[rated[0].rating]}` : 'No reviews yet', open: true, body: html`<div class="wk-pad"><div class="wk-cards">
          ${card('Rating by month', 'The rating your manager gave each month, from 1 (Poor) to 5 (Elite executor). A dash means there was no review.', columns(ratingCols, 5, (r) => `${r.n}, ${RATINGS[r.n]}`))}
          ${card('Goals achieved by month', 'Goals marked Achieved, out of all the goals agreed for that month. Partly achieved and carried over goals count as not achieved. A dash means no goals were agreed.', columns(rateCols, 100, (r) => `${r.achieved} of ${r.set}`))}</div></div>
        ${d.reviews.length ? more(d.reviews, 3, 'Earlier', reviewRow) : ''}
        <div class="wk-pad">${self ? (review?.rating ? '' : add('review', review?.self_review ? `Change your ${monthName(due)} self review` : `Write your ${monthName(due)} self review`)) : add('review', review?.rating ? `Open the ${monthName(due)} review` : `Review ${monthName(due)}`)}<p class="small muted">Seen by ${self ? 'you, your managers' : `${first}, their managers`} and the platform's owner. Each look by someone else is recorded.</p></div>
        ${d.todo ? html`<div class="wk-pad" id="wk-mix">${add('mix', 'Show the To Do work mix')}<p class="small muted">Read live from the shared To Do list ${d.todo}. Nothing is stored or changed.</p></div>` : ''}` })}
      ${sectionGroup({ title: 'Areas to improve', meta: live.length ? `${live.length} open` : 'None open', open: live.length > 0, body: html`${live.length ? html`<ul class="wk-list">${live.map(areaRow)}</ul>` : none('Nothing open.')}${fixed.length ? html`<details class="p-det wk-pad"><summary><strong class="pl-main">Resolved (${fixed.length})</strong></summary><ul class="wk-list">${fixed.map(areaRow)}</ul></details>` : ''}
        <div class="wk-pad">${add('area', 'Add an area to improve')}<p class="small muted">Open one to turn it into a goal.</p></div>` })}
      ${sectionGroup({ title: 'Annual leave', meta: y.allowance == null ? 'No allowance set yet' : `${dayCount(y.left)} left`, open: true, body: html`<div class="wk-pad"><p class="small muted">Leave year ${fmtDate(y.from)} to ${fmtDate(y.to)}</p>${y.allowance == null ? html`<p class="muted">${w.admin ? 'Set an allowance in People and projects before leave can be booked.' : 'An Athlete Lab admin needs to set an allowance before leave can be booked.'}</p>`
          : html`<div class="wk-bals">${bal(Number(y.left), 'Left', Number(y.asked) ? `${dayCount(y.asked)} waiting for approval` : '')}${bal(Number(y.allowance), 'Allowance')}${bal(Number(y.carried), 'Carried over')}${bal(Number(y.taken), 'Taken')}${bal(Number(y.booked), 'Booked')}</div>`}${nx?.allowance != null && (Number(nx.booked) || Number(nx.asked) || nx.from <= addDays(today, 60)) ? html`<p class="small muted wk-next">From ${fmtDate(nx.from)}: ${dayCount(nx.allowance)} allowance${Number(nx.booked) ? `, ${dayCount(nx.booked)} booked` : ''}${Number(nx.asked) ? `, ${dayCount(nx.asked)} waiting for approval` : ''}, ${dayCount(nx.left)} left.</p>` : ''}</div>
        ${coming.length ? html`<ul class="wk-list">${coming.map(leaveRow)}</ul>` : none('No leave coming up.')}${past.length ? html`<details class="p-det wk-pad"><summary><strong class="pl-main">Past, declined or cancelled (${past.length})</strong></summary><ul class="wk-list">${past.map(leaveRow)}</ul></details>` : ''}
        <div class="wk-pad">${add('annual', self && !d.self_led ? 'Request annual leave' : 'Add annual leave')} <a class="linkbtn small" href="#/work/leave">Team calendar</a></div>` })}
      ${d.sees_sick ? sectionGroup({ title: 'Sick leave', meta: `${dayCount(d.sick.days)}, ${plural(d.sick.spells, 'spell')} in 12 months`, body: html`${sick.length ? more(sick, 5, 'Earlier', leaveRow) : none('None recorded.')}
        <div class="wk-pad">${add('sick', 'Record sick leave')}<p class="small muted">Seen only by ${self ? 'you, your manager' : `${first}, their manager`} and the platform's owner. A spell is one stretch of sickness: days off in between don't start a new one.</p></div>` }) : ''}
      ${d.log ? sectionGroup({ title: self ? 'Who has looked at your reviews and sick leave' : 'Who has looked at reviews and sick leave', meta: d.log.length ? plural(d.log.length, 'entry', 'entries') : 'Nobody yet', body: d.log.length ? more(d.log, 10, 'Earlier', (x) => html`<li class="wk-row"><span class="wk-open is-static"><span class="wk-title">${x.actor === w.me ? 'You' : w.name(x.actor)} ${{ viewed: 'looked at', added: 'added', changed: 'changed', cancelled: 'removed', exported: 'exported' }[x.action]} ${{ review: 'reviews', sick_leave: 'sick leave', export: 'your data' }[x.what]}</span><span class="small muted">${fmtDateTime(x.at)}</span></span></li>`) : none('Looks and changes by other people are listed here.') }) : ''}
      ${self ? html`<div id="wk-accounts"></div>` : ''}
      ${self ? sectionGroup({ title: 'Your data', meta: 'Download a copy', body: html`<form class="form wk-pad" id="wk-ex"><p class="small muted">A spreadsheet of your profile, goals, areas to improve and leave.</p><label class="check"><input type="checkbox" name="all"> Include my reviews and sick leave</label><div class="btns"><button class="btn secondary">Download my data</button></div></form>` }) : ''}</div></div>`);
  closeInfos(el);
  if (self) accountsOn($('#wk-accounts', el), w).catch(() => {});

  $('#wk-g-month', el).addEventListener('change', (e) => { goalMonth = e.target.value; again(); });
  $$('[data-go]', el).forEach((b) => b.addEventListener('click', () => { const s = $$('.tgroup', el).find((x) => $('.tg-title', x).textContent === b.dataset.go); if (!s) return; s.open = true; s.scrollIntoView({ block: 'start' }); $('summary', s).focus({ preventScroll: true }); }));
  const openMonth = async (m) => openReview(w, w.person(id), m, d.reviews.find((r) => r.month.startsWith(m)), !self && w.person(id)?.mine ? (await monthFacts(m)).of(id) : null, goals.filter((g) => g.month.startsWith(m)), again);
  const newGoal = (o) => editGoal(ctx, null, again, o);
  const adds = { goal: () => newGoal({ month: goalMonth >= thisMonth ? goalMonth : thisMonth }), area: () => editArea(ctx, null, again), annual: () => editLeave(w, ctx, 'annual', null, again), sick: () => editLeave(w, ctx, 'sick', null, again), about: () => editAbout(p.about, again), photo: () => editPhoto(p.photo, again) };
  $$('[data-add]', el).forEach((b) => b.addEventListener('click', () => { const k = b.dataset.add; if (k === 'review') return act(b, () => openMonth(due)); if (k === 'mix') return act(b, () => showMix($('#wk-mix', el))); adds[k](); }));
  $$('[data-goal]', el).forEach((b) => b.addEventListener('click', () => openGoal(w, ctx, goals.find((g) => g.id === b.dataset.goal), goals, again)));
  $$('[data-area]', el).forEach((b) => b.addEventListener('click', () => editArea(ctx, areas.find((a) => a.id === b.dataset.area), again, { toGoal: (a) => newGoal({ month: late ? next : thisMonth, area: a }) })));
  $$('[data-leave]', el).forEach((b) => b.addEventListener('click', () => openLeave(w, ctx, d.leave_rows.find((l) => l.id === b.dataset.leave), again)));
  $$('[data-review]', el).forEach((b) => b.addEventListener('click', () => act(null, () => openMonth(b.dataset.review))));
  $('#wk-ex', el)?.addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => downloadCsv(`my-work-data-${today}.csv`, exportRows(must(await db.rpc('work_export_me', { p_sensitive: formData(e.target).all })))));  });
}

function editAbout(about, done) {
  const d = openDrawer('Your introduction', html`<form class="form" id="wk-ab"><label class="f">A few lines about you and what you do<textarea name="about" rows="5" maxlength="1000">${about || ''}</textarea></label><p class="small muted">Seen by you, your managers and the platform's owner.</p><div class="btns"><button class="btn">Save</button></div></form>`);
  $('#wk-ab', d).addEventListener('submit', (e) => { e.preventDefault(); act(e.submitter, async () => { must(await db.rpc('work_save_about', { p_about: e.target.about.value })); toast('Saved.'); d.close(); done(); }); });
}

/** Any picture, cut to a small square in the browser, so only that leaves the device. @param {File} file */
async function square(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error('That picture can\'t be opened. Try a JPEG or PNG.'); });
  const side = Math.min(img.width, img.height), c = Object.assign(document.createElement('canvas'), { width: 360, height: 360 }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 360, 360);
  // Faces are usually nearer the top of a tall picture.
  x.drawImage(img, (img.width - side) / 2, (img.height - side) / 4, side, side, 0, 0, 360, 360);
  return c.toDataURL('image/jpeg', 0.82);
}

function editPhoto(photo, done) {
  let next = null;
  const d = openDrawer('Your photo', html`<form class="form" id="wk-ph"><div class="wk-ph-now" id="wk-ph-now">${photo ? html`<img src="${photo}" alt="Your photo now">` : ''}</div><label class="f">Choose a picture<input type="file" name="file" accept="image/*" required></label>
    <p class="small muted">A clear picture of your face works best. It's cut to a square and shown in black and white. Seen by you, your managers and the platform's owner. You don't have to add one.</p>
    <div class="btns"><button class="btn">Save photo</button>${photo ? html`<button type="button" class="btn danger" id="wk-ph-no">Remove photo</button>` : ''}</div></form>`);
  const f = $('#wk-ph', d), save = (b, p_photo, said) => act(b, async () => { must(await db.rpc('work_save_photo', { p_photo })); toast(said); d.close(); done(); });
  f.file.addEventListener('change', () => act(null, async () => { next = null; if (!f.file.files[0]) return; next = await square(f.file.files[0]); render($('#wk-ph-now', d), html`<img src="${next}" alt="How it will look">`); }));
  f.addEventListener('submit', (e) => { e.preventDefault(); if (next) save(e.submitter, next, 'Photo saved.'); else toast('Choose a picture first.', 'error'); });
  $('#wk-ph-no', d)?.addEventListener('click', (e) => save(e.currentTarget, null, 'Photo removed.'));
}

/** The shared To Do list's work mix, read live through your own Microsoft connection. */
async function showMix(box) {
  const { data, error } = await db.functions.invoke('work-microsoft', { body: { action: 'mix' } });
  if (error) { const said = await error.context?.json?.().catch(() => null); throw new Error(said?.error || 'That didn\'t load. Please try again.'); }
  const keys = ['Business development', 'Delivery', 'Admin', 'No category'];
  render(box, html`<h3>To Do: ${data.list}</h3><div class="wk-scroll"><table class="wk-table"><thead><tr><th scope="col">Month</th><th scope="col">Finished</th>${keys.map((k) => html`<th scope="col">${k}</th>`)}</tr></thead><tbody>${data.months.map((m) => html`<tr><th scope="row">${monthName(m.month)}</th><td>${m.done}</td>${keys.map((k) => html`<td>${m.done ? `${Math.round((100 * m.mix[k]) / m.done)}%` : '–'}</td>`)}</tr>`)}</tbody></table></div>
    <p class="small muted">This is the whole shared list. To Do doesn't say who finished each task. Nothing here is stored or changed.</p>`);
}

/** Everyone whose profile you can open, with where this month's and next month's goals stand. @param {any} el @param {any} w */
export async function people(el, w) {
  const now = ukToday().slice(0, 7), next = addMonths(now, 1);
  const [goals, faces] = await Promise.all([db.from('work_goals').select('person_id, month, status, person_ok_at, lead_ok_at').in('month', [`${now}-01`, `${next}-01`]).range(0, 999).then(must), facesOf([w.me, ...w.leads])]);
  if (!el.isConnected) return;
  const line = (id) => { const g = goals.filter((x) => x.person_id === id), r = goalRate(g, now), wait = g.filter((x) => goalNeeds(x) === (id === w.me ? 'person' : 'manager')).length, set = g.filter((x) => x.month.startsWith(next) && ['agreed', 'in_progress'].includes(x.status)).length;
    return html`<li><a class="wk-person" href="#/work/profile/${id}">${portrait(faces[id]?.photo, w.name(id))}<strong>${w.name(id)}${id === w.me ? ' (you)' : ''}</strong><span class="wk-person-r">${faces[id]?.job_title || ''}</span>
      <span class="wk-person-f"><span>${monthName(now)}</span><span>${r.set ? `${r.achieved} of ${plural(r.set, 'goal')} achieved` : 'No goals agreed'}</span></span><span class="wk-person-f"><span>${monthName(next)}</span><span>${set ? `${plural(set, 'goal')} agreed` : 'No goals agreed'}</span></span>${wait ? pill('amber', `${wait} to agree`, 'due') : ''}</a></li>`; };
  const tiles = (list) => html`<ul class="wk-people">${list.slice(0, 12).map((p) => line(p.id))}</ul>${list.length > 12 ? html`<details class="p-det"><summary><strong class="pl-main">More (${list.length - 12})</strong></summary><ul class="wk-people">${list.slice(12).map((p) => line(p.id))}</ul></details>` : ''}`;
  const led = w.people.filter((p) => w.leads.includes(p.id)), on = led.filter((p) => p.active), gone = led.filter((p) => !p.active);
  render(el, html`<div class="page-head"><div><h1>Profiles</h1><p>Goals, reviews, areas to improve and leave for you and the people you lead.</p></div><div class="btns"><a class="btn secondary" href="#/work/performance/reviews">Monthly reviews</a></div></div>
    <h2 class="wk-h2">You</h2>${tiles([{ id: w.me }])}
    <h2 class="wk-h2">People you lead <span>${plural(on.length, 'person', 'people')}</span></h2>${on.length ? tiles(on) : html`<p class="muted">Nobody yet.</p>`}
    ${gone.length ? html`<div class="wk-groups wk-second">${sectionGroup({ title: 'Taken out of Athlete Lab', meta: plural(gone.length, 'person', 'people'), body: tiles(gone) })}</div>` : ''}`);
}
