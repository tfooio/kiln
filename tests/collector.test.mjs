import { test } from 'node:test';
import assert from 'node:assert/strict';

const kv = () => { const m = new Map(); return { m, put: async (k, v) => m.set(k, v), get: async (k) => JSON.parse(m.get(k)), list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name })) }) }; };

test('worker: scheduled run stores a snapshot; fetch needs the token and pages by since', async () => {
  const { default: w } = await import('../collector/worker.js');
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => ({ ok: true, status: 200, json: async () => (String(url).includes('get-sort-content') ? { games: [{ universeId: 1, name: 'G', playerCount: 5, genreL1: 'Action' }] } : String(url).includes('omni-search') ? { searchResults: [] } : { data: [{ id: 1, created: '2026-12-01T00:00:00Z' }] }) });
  try {
    const env = { SNAPSHOTS: kv(), TOKEN: 's3cret', PHRASES: 'throw' };
    await w.scheduled({}, env);
    assert.equal(env.SNAPSHOTS.m.size, 1);
    assert.equal((await w.fetch(new Request('https://x/snapshots'), env)).status, 401);
    assert.equal((await w.fetch(new Request('https://x/snapshots', { headers: { authorization: 'Bearer wrong' } }), env)).status, 401);
    const ok = await (await w.fetch(new Request('https://x/snapshots?since=0', { headers: { authorization: 'Bearer s3cret' } }), env)).json();
    assert.equal(ok.snapshots.length, 1); assert.equal(ok.more, false);
    const none = await (await w.fetch(new Request(`https://x/snapshots?since=${ok.snapshots[0].ts}`, { headers: { authorization: 'Bearer s3cret' } }), env)).json();
    assert.equal(none.snapshots.length, 0);
    assert.equal((await w.fetch(new Request('https://x/other', { headers: { authorization: 'Bearer s3cret' } }), env)).status, 404);
    assert.equal((await w.fetch(new Request('https://x/snapshots'), { SNAPSHOTS: env.SNAPSHOTS })).status, 401);
  } finally { globalThis.fetch = real; }
});
