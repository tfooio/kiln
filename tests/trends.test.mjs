import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { tmp } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const { createReader, makeGet } = require('../src/trends/fetch.js');
const { createHistory } = require('../src/trends/history.js');
const { createCollector } = require('../src/trends/collect.js');

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const G = (id, extra = {}) => ({ universeId: id, name: `Game ${id}`, playerCount: 100 + id, totalUpVotes: 5, totalDownVotes: 1, genreL1: 'Action', ...extra });

function fakeFetch(handler) { const calls = []; const f = async (url, opts) => { calls.push({ url, opts }); return handler(url, opts); }; f.calls = calls; return f; }

test('reader: parses charts, search and details; ignores junk entries', async () => {
  const f = fakeFetch((url) => {
    if (url.includes('get-sort-content')) return json({ games: [G(1), { universeId: 'x' }, null, G(2, { genreL1: undefined, playerCount: -5 })] });
    if (url.includes('omni-search')) return json({ searchResults: [{ contentGroupType: 'Game', contents: [G(3)] }, { contentGroupType: 'User', contents: [G(4)] }] });
    return json({ data: [{ id: 1, created: '2026-12-01T00:00:00Z', visits: 9, favoritedCount: 2, creator: { id: 7 } }, { id: 'bad' }] });
  });
  const r = createReader({ fetchImpl: f });
  const chart = await r.chart('top-trending');
  assert.deepEqual(chart.map((g) => [g.id, g.players, g.genre]), [[1, 101, 'Action'], [2, 0, 'Unknown']]);
  assert.deepEqual((await r.search('throw')).map((g) => g.id), [3]);
  const d = await r.details([1, 1, 2, 'x']);
  assert.deepEqual([...d.keys()], [1]); assert.equal(d.get(1).creatorId, 7);
});

test('reader: only allow-listed https hosts, no credentials, bad ids rejected, details batched by 30', async () => {
  const f = fakeFetch(() => json({}));
  await assert.rejects(makeGet(f)('https://evil.example.com/x'), /blocked/);
  await assert.rejects(makeGet(f)('http://apis.roblox.com/x'), /blocked/);
  const r = createReader({ fetchImpl: f });
  await assert.rejects(r.chart('../x'));
  await r.chart('top-trending');
  assert.equal(f.calls.at(-1).opts.credentials, 'omit'); assert.ok(!f.calls.at(-1).opts.headers.cookie);
  const before = f.calls.length; await r.details(Array.from({ length: 65 }, (_, i) => i + 1));
  assert.equal(f.calls.length - before, 3);
});

test('reader: 429 is flagged, non-JSON and http errors throw', async () => {
  await assert.rejects(createReader({ fetchImpl: fakeFetch(() => json({}, 429)) }).chart('top-trending'), (e) => e.rateLimited === true);
  await assert.rejects(createReader({ fetchImpl: fakeFetch(() => json({}, 500)) }).chart('top-trending'), /500/);
  await assert.rejects(createReader({ fetchImpl: fakeFetch(() => ({ ok: true, status: 200, json: async () => { throw new Error('not json'); } })) }).chart('top-trending'));
});

test('history: appends per day, reads sorted, skips corrupt lines, prunes after 30 days, clear removes all', () => {
  const dir = path.join(tmp(), 'h'); const day = 86400000; const t0 = Date.parse('2026-12-10T12:00:00Z');
  const h = createHistory(dir, () => t0);
  h.append({ ts: t0 - 40 * day, charts: {} }); h.append({ ts: t0 - day, charts: {} }); h.append({ ts: t0, charts: {} });
  fs.appendFileSync(path.join(dir, '2026-12-10.jsonl'), 'junk\n{"no":"ts"}\n');
  assert.equal(h.readAll().length, 3);
  h.prune(); assert.equal(h.readAll().length, 2);
  h.clear(); assert.equal(h.readAll().length, 0);
});

test('collector: stores a snapshot with details for new games only; respects the interval; backs off on errors; force overrides the gap', async () => {
  let t = Date.parse('2026-12-10T12:00:00Z'); const dir = path.join(tmp(), 'h');
  let fail = false;
  const f = fakeFetch((url) => {
    if (fail) return json({}, 429);
    if (url.includes('get-sort-content')) return json({ games: [G(1), G(2)] });
    if (url.includes('omni-search')) return json({ searchResults: [{ contentGroupType: 'Game', contents: [G(2), G(3)] }] });
    return json({ data: [1, 2, 3].map((id) => ({ id, created: '2026-12-01T00:00:00Z' })) });
  });
  const c = createCollector({ reader: createReader({ fetchImpl: f }), history: createHistory(dir), getPhrases: () => ['throw'], now: () => t });
  const r1 = await c.refresh(); assert.equal(r1.games, 3);
  const calls = f.calls.length; assert.equal((await c.refresh()).ran, false); assert.equal(f.calls.length, calls);
  t += 31 * 60000; await c.refresh();
  const snaps = createHistory(dir).readAll();
  assert.equal(snaps.length, 2); assert.deepEqual(Object.keys(snaps[1].details), []);
  fail = true; t += 31 * 60000;
  const bad = await c.refresh(); assert.equal(bad.error, 'rate limited');
  t += 60000; assert.equal((await c.refresh()).ran, false);
  assert.equal((await c.refresh(true)).ran, true);
  assert.ok(c.status().failures >= 1);
});

const { createTrends } = require('../src/trends/service.js');

test('service: off by default and makes no request at all; turning on collects; settings are cleaned; clear wipes history', async () => {
  const dir = tmp(); const f = fakeFetch(() => { throw new Error('network must not be used'); });
  const t = createTrends({ dir, reader: createReader({ fetchImpl: f }) });
  assert.equal(t.settings().enabled, false);
  await t.tick(); await t.refreshNow(); t.view();
  assert.equal(f.calls.length, 0);
  const ok = fakeFetch((url) => (url.includes('get-sort-content') ? json({ games: [G(1)] }) : url.includes('omni-search') ? json({ searchResults: [] }) : json({ data: [{ id: 1, created: '2026-12-01T00:00:00Z' }] })));
  const t2 = createTrends({ dir, reader: createReader({ fetchImpl: ok }) });
  t2.set({ enabled: true, phrases: ['  Throw ', 'throw', '', 'x'.repeat(99)], ceiling: -5 });
  assert.deepEqual(t2.settings().phrases, ['throw', 'x'.repeat(40)]); assert.equal(t2.settings().ceiling, 25000);
  await t2.refreshNow();
  assert.equal(t2.view().result.snapshots, 1);
  t2.clear(); assert.equal(t2.view().result.empty, true);
  const t3 = createTrends({ dir, reader: createReader({ fetchImpl: ok }) }); assert.equal(t3.settings().enabled, true);
});

test('sync: pulls pages from the collector, skips duplicates and malformed entries, needs a token, reports 401', async () => {
  const dir = tmp(); const snap = (ts) => ({ ts, charts: { 'top-trending': [] }, phrases: {}, details: {} });
  const calls = [];
  const f = async (url, opts) => { calls.push({ url, opts });
    if (opts.headers.authorization !== 'Bearer tok') return { ok: false, status: 401 };
    const since = Number(new URL(url).searchParams.get('since'));
    return json(since < 2 ? { snapshots: [snap(1), snap(2), { ts: 'bad' }, null], more: true } : { snapshots: [snap(2), snap(3)], more: false }); };
  const t = createTrends({ dir, reader: createReader({ fetchImpl: fakeFetch(() => json({})) }) });
  assert.equal((await t.sync(f)).ok, false);
  t.set({ enabled: true, remote: { url: 'http://insecure.example', token: 'tok' } }); assert.equal(t.settings().remote.url, '');
  t.set({ remote: { url: 'https://c.example.workers.dev/', token: 'tok' } });
  assert.equal(t.settings().remote.url, 'https://c.example.workers.dev');
  const r = await t.sync(f); assert.deepEqual([r.ok, r.added], [true, 3]);
  assert.equal((await t.sync(f)).added, 0);
  assert.equal(calls[0].opts.credentials, 'omit'); assert.ok(!JSON.stringify(t.view()).includes('tok"'));
  t.set({ remote: { url: 'https://c.example.workers.dev', token: 'wrong' } });
  assert.match((await t.sync(f)).error, /refused/);
});
