import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { tmp } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const { createKeystore } = require('../src/roblox/keystore.js');
const { createApi, usernames } = require('../src/roblox/api.js');

const fakeSafe = (avail = true) => ({ isEncryptionAvailable: () => avail, encryptString: (s) => Buffer.from('ENC:' + Buffer.from(s).toString('base64')), decryptString: (b) => Buffer.from(b.toString().slice(4), 'base64').toString() });
const KEY = 'k'.repeat(40);
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

test('keystore: stores encrypted (never plain text), validates, refuses without OS encryption, clears', () => {
  const file = path.join(tmp(), 'k.bin'); const ks = createKeystore({ file, safeStorage: fakeSafe() });
  assert.equal(ks.set('short').ok, false); assert.equal(ks.set('has space in it ' + 'x'.repeat(30)).ok, false);
  assert.equal(ks.set(KEY).ok, true); assert.ok(!fs.readFileSync(file).toString().includes(KEY));
  assert.equal(ks.get(), KEY); assert.equal(ks.has(), true);
  ks.clear(); assert.equal(ks.has(), false); assert.equal(ks.get(), null);
  const no = createKeystore({ file: path.join(tmp(), 'n.bin'), safeStorage: fakeSafe(false) });
  assert.equal(no.set(KEY).ok, false); assert.equal(no.has(), false);
});

function rig(handler) { const calls = []; const f = async (url, opts) => { calls.push({ url, opts }); return handler(url, opts); };
  const ks = createKeystore({ file: path.join(tmp(), 'k.bin'), safeStorage: fakeSafe() }); ks.set(KEY); return { api: createApi({ keystore: ks, fetchImpl: f }), calls, ks }; }

test('api: no key means no request; requests go to apis.roblox.com with the key header and no cookies', async () => {
  const ks = createKeystore({ file: path.join(tmp(), 'k.bin'), safeStorage: fakeSafe() }); let n = 0;
  assert.equal((await createApi({ keystore: ks, fetchImpl: async () => { n++; return json({}); } }).group(1)).ok, false); assert.equal(n, 0);
  const { api, calls } = rig(() => json({ displayName: 'Team', memberCount: 3, owner: 'users/9' }));
  const r = await api.group(123); assert.equal(r.group.name, 'Team');
  assert.ok(calls[0].url.startsWith('https://apis.roblox.com/cloud/v2/groups/123')); assert.equal(calls[0].opts.headers['x-api-key'], KEY); assert.equal(calls[0].opts.credentials, 'omit');
});

test('api: roles, members, requests are normalised; ids must be positive integers', async () => {
  const { api } = rig((url) => json(url.includes('/roles') ? { groupRoles: [{ path: 'groups/1/roles/10', displayName: 'Guest', rank: 1 }, { path: 'groups/1/roles/20', displayName: 'Owner', rank: 255, memberCount: 1 }] }
    : url.includes('/memberships') ? { groupMemberships: [{ path: 'groups/1/memberships/MEM1', user: 'users/55', role: 'groups/1/roles/10' }], nextPageToken: 'n' }
    : { groupJoinRequests: [{ path: 'groups/1/join-requests/R1', user: 'users/77' }] }));
  assert.deepEqual((await api.roles(1)).roles.map((r) => r.name), ['Owner', 'Guest']);
  const m = await api.members(1); assert.deepEqual(m.members[0], { membership: 'MEM1', userId: 55, roleId: 10 }); assert.equal(m.next, 'n');
  assert.equal((await api.requests(1)).requests[0].userId, 77);
  await assert.rejects(api.group('1/../2')); await assert.rejects(api.group(-1)); await assert.rejects(api.roles(1.5));
});

test('api: assign/unassign/answer use the documented paths and bodies', async () => {
  const { api, calls } = rig(() => json({}));
  await api.assign(5, 'groups/5/memberships/MEM9', 30, true); await api.assign(5, 'MEM9', 30, false); await api.answer(5, 'R2', true); await api.answer(5, 'R2', false);
  assert.deepEqual(calls.map((c) => c.url.replace('https://apis.roblox.com', '')), ['/cloud/v2/groups/5/memberships/MEM9:assignRole', '/cloud/v2/groups/5/memberships/MEM9:unassignRole', '/cloud/v2/groups/5/join-requests/R2:accept', '/cloud/v2/groups/5/join-requests/R2:decline']);
  assert.deepEqual(JSON.parse(calls[0].opts.body), { role: 'groups/5/roles/30' }); assert.equal(calls[2].opts.body, '{}');
});

test('api: createExperience sends template, publish flag and optional groupId', async () => {
  const { api, calls } = rig(() => json({ universeId: 7, rootPlaceId: 8 }));
  const r = await api.createExperience({ templatePlaceId: 111, groupId: 5, publish: false }); assert.equal(r.universeId, 7);
  assert.ok(calls[0].url.endsWith('/universes/v1/universes/create?groupId=5')); assert.deepEqual(JSON.parse(calls[0].opts.body), { templatePlaceId: 111, isPublish: false });
  await api.createExperience({ templatePlaceId: 111 }); assert.ok(calls[1].url.endsWith('/universes/create'));
  await assert.rejects(api.createExperience({ templatePlaceId: 'x' }));
});

test('api: errors are plain, mapped by status, and never contain the key', async () => {
  for (const [st, re] of [[401, /did not accept/], [403, /lacks permission/], [404, /find/], [429, /too many/], [500, /500/]]) {
    const r = await rig(() => json({ message: KEY }, st)).api.group(1); assert.equal(r.ok, false); assert.match(r.error, re); assert.ok(!JSON.stringify(r).includes(KEY));
  }
  const net = await createApi({ keystore: rig(() => json({})).ks, fetchImpl: async () => { throw new Error(KEY); } }).group(1); assert.ok(!JSON.stringify(net).includes(KEY));
});

test('api: a 403 shows Roblox\'s own reason on every status, trimmed, and never the key', async () => {
  const r = await rig(() => json({ message: 'Insufficient scope for this resource.' }, 403)).api.group(1); assert.match(r.error, /lacks permission.*Roblox says: Insufficient scope/);
  const long = await rig(() => json({ message: 'x'.repeat(900) }, 404)).api.group(1); assert.ok(long.error.length < 400); assert.match(long.error, /^Roblox could not find that\. Roblox says: x/);
  const none = await rig(() => ({ ok: false, status: 403, json: async () => { throw new Error('no body'); } })).api.group(1); assert.ok(!/Roblox says/.test(none.error));
});

test('usernames: batches ids, skips junk, fails soft', async () => {
  let body; const f = async (u, o) => { body = JSON.parse(o.body); return json({ data: [{ id: 5, name: 'Alice' }, { id: 'x', name: 'bad' }] }); };
  const m = await usernames([5, 5, -1, 'a', 6], f); assert.deepEqual(body.userIds, [5, 6]); assert.equal(m.get(5), 'Alice'); assert.equal(m.size, 1);
  assert.equal((await usernames([1], async () => { throw new Error('x'); })).size, 0);
});

test('keystore accepts a very long real-world key (Roblox keys are well over 600 characters) but still rejects junk and absurd sizes', () => {
  const dir = tmp(); const safe = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() };
  const ks = createKeystore({ file: path.join(dir, 'k.bin'), safeStorage: safe });
  assert.equal(ks.set('A'.repeat(1200)).ok, true); assert.equal(ks.get().length, 1200);
  assert.equal(ks.set('has space ' + 'a'.repeat(30)).ok, false); assert.equal(ks.set('short').ok, false); assert.equal(ks.set('a'.repeat(5000)).ok, false);
});

test('createExperience: names the root place after creating, reports a rename failure without hiding the create, and skips rename when no name', async () => {
  const calls = [];
  const f = (renameStatus) => async (u, o) => { calls.push([o.method, u.replace('https://apis.roblox.com', ''), o.body]); return u.includes('/universes/create') ? json({ universeId: 11, rootPlaceId: 22 }) : json({}, renameStatus); };
  const a = await rig(f(200)).api.createExperience({ templatePlaceId: 95206881, groupId: 5, publish: false, name: '  Destroy the City [DEV]  ' });
  assert.equal(a.ok, true); assert.equal(a.renameError, undefined);
  assert.deepEqual(calls[1], ['PATCH', '/cloud/v2/universes/11/places/22?updateMask=displayName', JSON.stringify({ displayName: 'Destroy the City [DEV]' })]); assert.match(calls[0][1], /groupId=5/);
  calls.length = 0; const b = await rig(f(403)).api.createExperience({ templatePlaceId: 95206881, groupId: 5, name: 'X Y' });
  assert.equal(b.ok, true); assert.equal(b.universeId, 11); assert.match(b.renameError, /lacks permission/);
  calls.length = 0; await rig(f(200)).api.createExperience({ templatePlaceId: 95206881 }); assert.equal(calls.length, 1);
});
