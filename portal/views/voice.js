// What young people say: totals from the anonymous Fully Heard survey, by
// theme. Counts only; no answer, comment or detail about anyone comes here.
import { db, html, render, $$, fmtDate, fmtNum } from '../lib.js';
import { voiceThemes, voiceTerms, termLabel } from '../calc.js';

/** The totals, or null if they aren't available. The page works without them. */
export const loadVoice = (ctx) => db.rpc('survey_voice', { p_consortium: ctx.consortium.id }).then((r) => (r.data?.connected ? r.data : null), () => null);

const bar = (share) => html`<span class="g-track"><span class="g-fill tone-brand" style="width:${share}%"></span></span>`;

/** Draws the panel into `box`. `org` shows one partner; `pick` offers each partner in turn.
 * @param {any} ctx @param {any} box @param {any} data @param {{ org?: string|null, name?: string, pick?: boolean }} [opts] */
export function drawVoice(ctx, box, data, opts = {}) {
  if (!box || !data) return;
  let org = opts.org || null;
  let term = null;
  const partners = opts.pick ? ctx.orgs.filter((o) => (data.partners || []).some((r) => r.org === o.id)) : [];
  const draw = () => {
    const terms = voiceTerms(data, org);
    if (!term || !terms.includes(term)) term = terms[0];
    const themes = term ? voiceThemes(data, term, org) : [];
    const from = opts.org ? `${opts.name || 'this partner'}'s young people` : 'young people';
    render(box, html`<section class="panel g-panel voice"><header><div><h2>What young people say</h2>
        ${themes.length ? html`<p class="small muted">The share of answers that agreed, from the anonymous survey. Choose a theme to see each question.</p>` : ''}</div>
        ${terms.length > 1 ? html`<select data-voice="term" aria-label="Term">${terms.map((t) => html`<option value="${t}" ${t === term ? 'selected' : ''}>${termLabel(t)}</option>`)}</select>`
          : term ? html`<span class="small muted">${termLabel(term)}</span>` : ''}
        ${partners.length ? html`<select data-voice="org" aria-label="Partner"><option value="">Every partner</option>${partners.map((o) => html`<option value="${o.id}" ${o.id === org ? 'selected' : ''}>${o.name}</option>`)}</select>` : ''}</header>
      ${themes.length ? themes.map((t) => html`<details class="p-det"><summary><span class="pl-main"><strong>${t.theme}</strong><span class="small muted">${t.outcomes.length} question${t.outcomes.length === 1 ? '' : 's'}</span></span>
          <span class="voice-bar">${bar(t.share)}</span><b class="voice-n">${t.share}%</b></summary>
          <ul class="g-bars">${t.outcomes.map((o) => html`<li class="g-bar"><div class="g-bar-top"><span class="g-bar-name">${o.label}</span><span class="g-bar-val"><strong>${o.share}%</strong></span></div>
            ${bar(o.share)}<span class="g-state small">${fmtNum(o.positive)} of ${fmtNum(o.answers)} answers agreed</span></li>`)}</ul></details>`)
        : html`<p class="empty">${data.open ? `Results from ${from} show here once five have answered.` : 'Results show here once the survey is open and five young people have answered.'}</p>`}
      <p class="small muted">${data.checked_at ? `Last checked ${fmtDate(data.checked_at)}. ` : ''}Totals only, updated every night in groups of five so nobody can be picked out.</p>
      ${data.problem ? html`<p class="small voice-problem"><strong>Last night's update didn't work.</strong> ${data.problem} Any results here are the last ones we have.</p>` : ''}</section>`);
    $$('[data-voice]', box).forEach((s) => s.addEventListener('change', () => {
      if (s.dataset.voice === 'org') org = s.value || null; else term = s.value;
      draw();
    }));
  };
  draw();
}
