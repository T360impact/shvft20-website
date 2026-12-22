// Staff admins (owners only), on the Admin page: who has admin access,
// invitations still waiting, inviting someone, and taking access away.
//
// Staff admins open and support every project (through the logged support
// session), use Funding gap and set up projects. Only owners invite or remove
// admins and delete projects for good. Owners themselves are only changed in
// the database. The database checks all of this; this page only shows it.
import { db, html, render, $, $$, formData, toast, act, must, pill, fmtDate, fmtDateTime, sectionGroup } from '../lib.js';
import { adminCall, linkBox } from './team.js';

export const adminInviteLink = (token) => `${location.origin}/portal/?admin_invite=${encodeURIComponent(token)}`;

// Shown after the section reloads (the emailed note, or the link to copy).
let lastResult = null;

/** @param {HTMLElement} el */
export default async function staffAdmins(el) {
  const { admins, invitations } = must(await db.rpc('staff_admins'));
  const owners = admins.filter((a) => a.owner);
  const staff = admins.filter((a) => !a.owner);
  const person = (a) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${a.full_name || a.email}${a.you ? ' (you)' : ''}</strong>
    <span class="muted small">${a.email}${a.last_sign_in_at ? ` · last signed in ${fmtDateTime(a.last_sign_in_at)}` : ' · not signed in yet'}</span></span>
    <span class="lw-row-tags">${a.owner ? pill('blue', 'Owner') : html`${pill('green', 'Staff admin')}<button type="button" class="linkbtn small" data-remove="${a.id}" data-name="${a.full_name || a.email}">Remove access</button>`}</span></li>`;
  const waiting = (x) => html`<li class="lw-row static"><span class="lw-row-main"><strong>${x.full_name}</strong>
    <span class="muted small">${x.email} · invited by ${x.invited_by || 'an owner'} on ${fmtDate(x.created_at)}${x.sent_at ? '' : ' · not emailed'}</span></span>
    <span class="lw-row-tags">${x.expired ? pill('amber', 'Expired') : pill('blue', `Expires ${fmtDate(x.expires_at)}`)}
      <button type="button" class="btn secondary small" data-resend="${x.id}">Resend</button><button type="button" class="linkbtn small" data-cancel="${x.id}">Cancel</button></span></li>`;

  render(el, html`
    <h2>Staff admins</h2>
    <p class="muted small">Staff admins can open and support every project (each visit is logged with a reason), use Funding gap and set up projects.
      Only owners invite or remove admins and delete projects for good. Everyone with admin access uses two-step sign-in.</p>
    <div id="sa-out" style="margin-top:12px">${lastResult || ''}</div>
    ${sectionGroup({ title: 'Staff admins', meta: `${staff.length}`, open: true,
      body: staff.length ? html`<ul class="lw-list">${staff.map(person)}</ul>` : html`<p class="empty">No staff admins yet. Invite someone below.</p>` })}
    ${invitations.length ? sectionGroup({ title: 'Waiting to accept', meta: `${invitations.length}`, open: true,
      body: html`<p class="muted small">Each link works for 14 days, only for the address it was sent to. Resending gives a fresh link and stops the old one.</p>
        <ul class="lw-list">${invitations.map(waiting)}</ul>` }) : ''}
    ${sectionGroup({ title: 'Owners', meta: `${owners.length}`, body: html`<ul class="lw-list">${owners.map(person)}</ul>
      <p class="muted small">Owners are added or removed in the database, not here.</p>` })}
    <h3 class="small-head" style="margin-top:20px">Invite a staff admin</h3>
    <form class="form" id="sa-invite" autocomplete="off">
      <div class="fields"><label class="f">Full name<input name="full_name" required maxlength="120"></label>
        <label class="f">Email<input type="email" name="email" required></label></div>
      <label class="f">A personal message <span class="muted small">(optional)</span><textarea name="message" rows="3" maxlength="1000"></textarea></label>
      <div class="btns"><button class="btn">Send invitation</button></div>
    </form>`);
  lastResult = null;
  const again = () => staffAdmins(el);

  // Email the link, or show it to copy when email isn't available.
  const deliver = async (inv, who) => {
    const res = await adminCall({ action: 'send_admin_invite', invitation_id: inv.id, token: inv.token });
    const until = fmtDate(inv.expires_at);
    return res.sent ? html`<div class="banner info">Invitation emailed to ${who}. The link works until ${until}.</div>`
      : linkBox(adminInviteLink(inv.token), who, `${res.error || 'The portal can\'t send email yet, so send this yourself.'} It works once, only for their email address, until ${until}.`);
  };
  const wireCopy = () => $('#copy', el)?.addEventListener('click', async () => {
    const input = /** @type {HTMLInputElement} */ ($('#the-link', el));
    try { await navigator.clipboard.writeText(input.value); toast('Link copied.'); } catch { input.select(); }
  });
  wireCopy();

  $('#sa-invite', el).addEventListener('submit', (e) => {
    e.preventDefault();
    const form = /** @type {HTMLFormElement} */ (e.target);
    act(/** @type {SubmitEvent} */ (e).submitter, async () => {
      const f = formData(form);
      const inv = must(await db.rpc('create_admin_invitation', { p_email: f.email, p_full_name: f.full_name, p_message: f.message || null }));
      // The invitation exists even if sending fails; the link is shown instead.
      try { lastResult = await deliver(inv, f.full_name); } catch (err) {
        lastResult = linkBox(adminInviteLink(inv.token), f.full_name, `The email couldn't be sent (${err.message}). Send this yourself. It works once, only for their email address.`);
      }
      await again();
    });
  });
  $$('[data-resend]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => {
    const x = invitations.find((i) => i.id === b.dataset.resend);
    const inv = must(await db.rpc('resend_admin_invitation', { p_invitation: x.id }));
    toast(`Earlier links for ${x.full_name} have stopped working. Ask them to use the newest one.`);
    try { lastResult = await deliver(inv, x.full_name); } catch (err) {
      lastResult = linkBox(adminInviteLink(inv.token), x.full_name, `The email couldn't be sent (${err.message}). Send this yourself.`);
    }
    await again();
  })));
  $$('[data-cancel]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => {
    must(await db.rpc('cancel_admin_invitation', { p_invitation: b.dataset.cancel }));
    toast('Invitation cancelled. The link no longer works.');
    await again();
  })));
  $$('[data-remove]', el).forEach((b) => b.addEventListener('click', () => {
    if (!confirm(`Remove ${b.dataset.name}'s admin access? Any project they have open through support closes straight away. You can invite them again later.`)) return;
    act(b, async () => {
      must(await db.rpc('remove_staff_admin', { p_user: b.dataset.remove }));
      toast(`${b.dataset.name} no longer has admin access.`);
      await again();
    });
  }));
}
