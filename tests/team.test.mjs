import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { tmp } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const { createKeystore } = require('../src/team/../roblox/keystore.js');
const { createTeam } = require('../src/team/client.js');
const { sanitize } = require('../src/team/status.js');

const safe = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() };
const kv = () => { const m = new Map(); return { m, put: async (k, v) => m.set(k, v), get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), delete: async (k) => m.delete(k), list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) }; };
const OWNER = 'o'.repeat(32);

async function rig() {
  const { default: w } = await import('../relay/worker.js'); const env = { TEAM: kv(), OWNER_TOKEN: OWNER };
  const f = (url, opts) => w.fetch(new Request(url, opts), env);
  const mk = (agents = []) => { const dir = tmp(); return createTeam({ dir, memberKeys: createKeystore({ file: path.join(dir, 'm.bin'), safeStorage: safe }), ownerKeys: createKeystore({ file: path.join(dir, 'o.bin'), safeStorage: safe }), getAgents: () => agents, fetchImpl: f }); };
  return { w, env, f, mk };
}

test('status: only allowlisted fields survive; prompts, tasks, paths and tokens are dropped', () => {
  const s = sanitize({ agents: [{ name: 'UI Agent', area: 'UI', status: 'working', model: 'sonnet', kind: 'subagent', task: 'secret prompt', path: 'C:\\x', tokensIn: 9, id: 'abc' }, null, { status: 'weird' }] });
  assert.deepEqual(Object.keys(s.agents[0]).sort(), ['area', 'kind', 'model', 'name', 'status']); assert.equal(s.agents[2].status, 'idle');
  assert.ok(!JSON.stringify(s).includes('secret prompt')); assert.equal(sanitize({ agents: Array.from({ length: 99 }, () => ({})) }).agents.length, 30);
});

test('relay: invite needs the owner token, is single use, and join gives a member token', async () => {
  const { f, mk } = await rig(); const owner = mk(); const a = mk();
  owner.configure({ url: 'https://relay.example', name: 'Owner' }); a.configure({ url: 'https://relay.example', name: 'Ann' });
  assert.equal((await owner.invite()).ok, false);
  owner.setOwnerToken(OWNER); const inv = await owner.invite(); assert.equal(inv.ok, true);
  assert.equal((await a.join('WRONGCODE1')).ok, false);
  assert.equal((await a.join(inv.code)).ok, true);
  const again = mk(); again.configure({ url: 'https://relay.example', name: 'Bob' });
  assert.match((await again.join(inv.code)).error, /wrong or expired/);
  assert.equal((await f('https://relay.example/invite', { method: 'POST', headers: { authorization: 'Bearer nope' } })).status, 401);
});

test('team: members see each other\'s allowlisted status only when sharing; leave and removal void access', async () => {
  const { mk } = await rig();
  const ann = mk([{ name: 'UI Agent', area: 'UI', status: 'working', model: 'sonnet', kind: 'main', task: 'private prompt' }]); const bob = mk([{ name: 'Data Agent', area: 'Data', status: 'idle' }]); const owner = mk();
  for (const [t, n] of [[ann, 'Ann'], [bob, 'Bob']]) t.configure({ url: 'https://relay.example', name: n });
  owner.configure({ url: 'https://relay.example', name: 'Owner' }); owner.setOwnerToken(OWNER);
  await ann.join((await owner.invite()).code); await bob.join((await owner.invite()).code);
  await ann.tick(); await bob.tick();
  assert.equal(ann.view().members.length, 2); assert.equal(ann.view().members.find((m) => m.name === 'Bob').online, false);
  ann.setSharing(true); bob.setSharing(true); await ann.tick(); await bob.tick(); await ann.tick();
  const seen = ann.view().members.find((m) => m.name === 'Bob'); assert.equal(seen.agents[0].name, 'Data Agent'); assert.equal(seen.online, true);
  assert.ok(!JSON.stringify(bob.view()).includes('private prompt'));
  const bobId = ann.view().members.find((m) => m.name === 'Bob').id;
  assert.equal((await owner.remove(bobId)).ok, true); await bob.tick(); assert.equal(bob.view().joined, false); assert.equal(bob.view().sharing, false);
  await ann.leave(); assert.equal(ann.view().joined, false);
});

test('client: sharing is off by default, cannot be enabled before joining, https only, offline relay fails soft', async () => {
  const { mk } = await rig(); const t = mk();
  assert.equal(t.view().sharing, false); t.setSharing(true); assert.equal(t.view().sharing, false);
  t.configure({ url: 'http://insecure.example', name: 'X' }); assert.equal(t.view().url, '');
  assert.equal((await t.join('ABCDEFGHJK')).ok, false);
  const dir = tmp(); const down = createTeam({ dir, memberKeys: createKeystore({ file: path.join(dir, 'm'), safeStorage: safe }), ownerKeys: createKeystore({ file: path.join(dir, 'o'), safeStorage: safe }), getAgents: () => [], fetchImpl: async () => { throw new Error('offline'); } });
  down.configure({ url: 'https://relay.example', name: 'Z' }); assert.match((await down.join('ABCDEFGHJK')).error, /Could not reach/);
});

test('team code: one pasted string carries the relay address and invite; bad codes fail cleanly', async () => {
  const { mk } = await rig(); const owner = mk(); const a = mk();
  owner.configure({ url: 'https://relay.example', name: 'Owner' }); owner.setOwnerToken(OWNER);
  const inv = await owner.invite(); assert.match(inv.teamCode, /^KILN-/);
  a.configure({ name: 'Ann' }); assert.equal((await a.join(inv.teamCode)).ok, true); assert.equal(a.view().url, 'https://relay.example');
  const b = mk(); b.configure({ name: 'Bob' }); assert.match((await b.join('KILN-%%%')).error, /not valid/);
  const evil = 'KILN-' + Buffer.from(JSON.stringify({ u: 'http://evil.example', c: 'x' })).toString('base64url');
  assert.match((await b.join(evil)).error, /not valid/);
});

test('team code: cannot redirect a joined client, failed join keeps the old relay, moving relays drops the owner token', async () => {
  const { mk } = await rig(); const owner = mk(); const a = mk();
  owner.configure({ url: 'https://relay.example', name: 'O' }); owner.setOwnerToken(OWNER);
  const code = (u, c) => 'KILN-' + Buffer.from(JSON.stringify({ u, c })).toString('base64url');
  a.configure({ url: 'https://relay.example', name: 'Ann' }); a.setOwnerToken(OWNER);
  assert.equal((await a.join(code('https://other.example', 'zzzzzzzzzz'))).ok, false); assert.equal(a.view().url, 'https://relay.example'); assert.equal(a.view().isOwner, true);
  assert.equal((await a.join((await owner.invite()).teamCode)).ok, true);
  assert.match((await a.join(code('https://other.example', 'x'))).error, /Leave it/); assert.equal(a.view().url, 'https://relay.example');
});

test('configure: a relay address without https:// is accepted; http or junk is refused and keeps the old one', async () => {
  const { mk } = await rig(); const t = mk();
  assert.equal(t.configure({ url: 'kiln-team-relay.x.workers.dev/' }).ok, true); assert.equal(t.view().url, 'https://kiln-team-relay.x.workers.dev');
  assert.equal(t.configure({ url: 'http://evil.example' }).ok, false); assert.equal(t.configure({ url: 'not a url' }).ok, false); assert.equal(t.view().url, 'https://kiln-team-relay.x.workers.dev');
});
