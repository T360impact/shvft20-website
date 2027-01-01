// Staff admin invitations: the link the Admin page builds is the one the
// portal reads on start-up, accepted with the staff admin functions, and the
// delete-for-good step is only offered to an owner or the project's lead.
// Run: node --test portal/tests/staff-admins.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const app = read('app.js');
const page = read('views/staff-admins.js');
const home = read('views/home.js');

test('the Admin page builds /portal/?admin_invite=<token> links', () => {
  assert.match(page, /\$\{location\.origin\}\/portal\/\?admin_invite=\$\{encodeURIComponent\(token\)\}/);
});

test('the portal reads ?admin_invite= and keeps it apart from project invitations', () => {
  assert.match(app, /startParams\.get\('admin_invite'\)/);
  assert.match(app, /kind: inviteKindFromUrl/);
  assert.match(app, /pendingKind\(\) === 'project' \? inviteView : staffInviteView/);
});

test('staff admin and Athlete Lab invitations each use their own functions, never the project ones', () => {
  const kinds = app.slice(app.indexOf('const STAFF_INVITE = {'), app.indexOf('async function staffInviteView'));
  const admin = kinds.slice(0, kinds.indexOf('  work: {')), work = kinds.slice(kinds.indexOf('  work: {'));
  for (const k of ["info: 'admin_invitation_info'", "accept: 'accept_admin_invitation'", "call: 'accept_admin_new'"]) assert.ok(admin.includes(k), k);
  for (const k of ["info: 'work_invitation_info'", "accept: 'accept_work_invitation'", "call: 'accept_work_new'"]) assert.ok(work.includes(k), k);
  assert.doesNotMatch(work, /admin_invitation|accept_admin/);
  const start = app.indexOf("if (pendingInvite() && pendingKind() !== 'project') {");
  assert.ok(start > 0);
  assert.doesNotMatch(app.slice(start, app.indexOf('} else if (pendingInvite())', start)), /'accept_invitation'/);
});

test('Athlete Lab\'s page builds the ?work_invite= link the portal reads', () => {
  assert.match(read('views/work-settings.js'), /\/portal\/\?work_invite=\$\{encodeURIComponent\(token\)\}/);
  assert.match(app, /startParams\.get\('work_invite'\)/);
});

test('the Staff admins section only uses the owner functions', () => {
  for (const fn of ['staff_admins', 'create_admin_invitation', 'resend_admin_invitation', 'cancel_admin_invitation', 'remove_staff_admin']) assert.match(page, new RegExp(`db\\.rpc\\('${fn}'`));
  assert.match(page, /action: 'send_admin_invite'/);
  assert.match(read('views/admin.js'), /profile\.is_platform_owner \? html`<section/);
});

test('deleting a project for good is offered only to an owner or its consortium lead', () => {
  assert.match(home, /const mayDelete = owner \|\| w\.role === 'lead';/);
  assert.match(home, /\$\{mayDelete \? html`<section style="margin-top:24px"><h3 class="small-head">Delete permanently/);
  assert.match(home, /!!state\.profile\.is_platform_owner/);
});
