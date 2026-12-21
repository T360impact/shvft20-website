// Edit project details (Grow4mation): name, funder, programme, start and end
// dates and grant value, in one drawer, from the Dashboard or the Programme
// page. The project's own record (consortia) is the one source for these;
// the summary draft is kept in step so the two never disagree.
import { db, html, $, act, toast, must, formData, openDrawer } from '../lib.js';

export function editDetailsButton(ctx) {
  return ctx.manages ? html`<button type="button" class="btn secondary small" data-edit-details>Edit project details</button>` : '';
}

export function bindEditDetails(ctx, el) {
  el.querySelectorAll('[data-edit-details]').forEach((b) => b.addEventListener('click', () => openDetails(ctx)));
}

export function openDetails(ctx) {
  const c = ctx.consortium;
  const live = c.stage === 'live';
  const d = openDrawer('Project details', html`<form class="form" id="details-form">
    <label class="f">Project name<input name="name" required maxlength="200" value="${c.name || ''}"></label>
    <div class="fields">
      <label class="f">Funder<input name="funder" maxlength="120" value="${c.funder || ''}"></label>
      <label class="f">Programme<input name="programme" maxlength="160" value="${c.programme || ''}"></label></div>
    <div class="fields">
      <label class="f">Starts<input type="date" name="start_date" value="${c.start_date || ''}" ${live ? 'required' : ''}></label>
      <label class="f">Ends<input type="date" name="end_date" value="${c.end_date || ''}" ${live ? 'required' : ''}></label></div>
    ${!live ? html`<label class="f">Bid deadline<input type="date" name="bid_deadline" value="${c.bid_deadline || ''}"></label>` : ''}
    <label class="f">Grant value (£)<span class="hint">Only Grow4mation and the consortium lead see this.</span><input type="number" name="grant_value" min="0" step="1" value="${c.grant_value ?? ''}"></label>
    <p class="small muted">Changing the dates moves the programme clock, the years targets count in, and the dates on the Dashboard.</p>
    <div class="btns"><button class="btn">Save</button></div></form>`);
  $('#details-form', d).addEventListener('submit', (e) => {
    e.preventDefault();
    act(e.submitter, async () => {
      const f = formData(e.target);
      if (f.start_date && f.end_date && f.end_date <= f.start_date) throw new Error('The end date must be after the start date.');
      const row = { name: f.name.trim(), funder: f.funder?.trim() || null, programme: f.programme?.trim() || null,
        start_date: f.start_date || null, end_date: f.end_date || null, grant_value: f.grant_value === '' ? null : Number(f.grant_value) };
      if (!live) row.bid_deadline = f.bid_deadline || null;
      must(await db.from('consortia').update(row).eq('id', c.id));
      // Keep the summary draft in step (it only exists once a summary has been started).
      must(await db.from('workspace_summary').update({ funder_name: row.funder, programme_name: row.programme, start_date: row.start_date, end_date: row.end_date }).eq('consortium_id', c.id));
      d.close();
      toast('Project details saved.');
      await ctx.reload();
    });
  });
}
