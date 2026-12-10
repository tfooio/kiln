import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { compute } = require('../src/trends/metrics.js');
const { normalize, key } = require('../src/trends/names.js');

const NOW = Date.parse('2026-12-10T12:00:00Z'); const H = 3600000; const D = 24 * H;
const g = (id, name, players, genre = 'Action') => ({ id, place: id + 1, name, players, up: 1, down: 0, genre });
const iso = (daysAgo) => new Date(NOW - daysAgo * D).toISOString();

test('names: emoji, bracket tags, digits, case and stop words are removed', () => {
  assert.equal(normalize('[DAY 10 🎁] Adopt Me!'), 'adopt me');
  assert.equal(normalize('Throw Cat 2 (BETA)'), 'throw cat');
  assert.equal(key('Pixel Tycoon Simulator'), 'pixel');
});

test('genre share and change vs 24h ago; needs a day of history first', () => {
  const old = { ts: NOW - D, charts: { 'top-trending': [g(1, 'A', 100, 'Action'), g(2, 'B', 100, 'Puzzle')] } };
  const cur = { ts: NOW, charts: { 'top-trending': [g(1, 'A', 100, 'Action'), g(2, 'B', 300, 'Puzzle')] } };
  const one = compute([cur], { now: NOW });
  assert.equal(one.hasDay, false); assert.equal(one.genres[0].deltaShare, null);
  const two = compute([old, cur], { now: NOW });
  assert.equal(two.hasDay, true);
  const puzzle = two.genres.find((x) => x.genre === 'Puzzle');
  assert.ok(Math.abs(puzzle.share - 0.75) < 1e-9); assert.ok(Math.abs(puzzle.deltaShare - 0.25) < 1e-9);
  assert.equal(two.risingGenre.genre, 'Puzzle');
});

test('game growth: percent vs 24h ago, ignores tiny bases, none without history', () => {
  const old = { ts: NOW - D, charts: { 'top-trending': [g(1, 'A', 100), g(2, 'B', 10)] } };
  const cur = { ts: NOW, charts: { 'top-trending': [g(1, 'A', 300), g(2, 'B', 100)] } };
  const r = compute([old, cur], { now: NOW });
  assert.equal(r.fastestGame.id, 1); assert.equal(r.fastestGame.growth, 2);
  assert.equal(r.rows.find((x) => x.id === 2).growth, null);
  assert.equal(compute([cur], { now: NOW }).fastestGame, null);
});

test('waves: same title needs 3+ games from different creators; original is the oldest', () => {
  const cur = { ts: NOW, charts: { 'top-trending': [g(1, 'Throw a Cat [UPD]', 50), g(2, 'Throw A Cat 2', 40), g(3, '🐱 Throw a Cat', 30), g(4, 'Other', 10)] },
    details: { 1: { created: iso(2), creatorId: 11 }, 2: { created: iso(40), creatorId: 12 }, 3: { created: iso(5), creatorId: 13 }, 4: { created: iso(9), creatorId: 14 } } };
  const w = compute([cur], { now: NOW }).waves;
  assert.equal(w.length, 1); assert.equal(w[0].kind, 'title'); assert.equal(w[0].count, 3);
  assert.equal(w[0].original, 'Throw A Cat 2'); assert.equal(w[0].newThisWeek, 2);
  const same = { ...cur, details: { ...cur.details, 2: { created: iso(40), creatorId: 11 }, 3: { created: iso(5), creatorId: 11 } } };
  assert.equal(compute([same], { now: NOW }).waves.length, 0);
});

test('waves: same gameplay groups by genre and two shared distinctive words; fewer than 3 is no wave', () => {
  const games = [g(1, 'Pixel Dungeon Crawl', 5, 'RPG'), g(2, 'Dungeon Pixel Hero', 5, 'RPG'), g(3, 'Pixel Dungeon Run', 5, 'RPG'), g(4, 'Pixel Dungeon Farm', 5, 'Farm')];
  const r = compute([{ ts: NOW, charts: { 'up-and-coming': games } }], { now: NOW });
  const w = r.waves.find((x) => x.kind === 'gameplay');
  assert.ok(w); assert.equal(w.count, 3); assert.ok(w.label.includes('pixel') && w.label.includes('dungeon'));
  const two = compute([{ ts: NOW, charts: { 'up-and-coming': games.slice(0, 2) } }], { now: NOW });
  assert.equal(two.waves.length, 0);
});

test('phrases: early signal needs 3+ new games, rising total players, small biggest game; no signal without a day of history', () => {
  const det = { 1: { created: iso(3) }, 2: { created: iso(5) }, 3: { created: iso(20) }, 4: { created: iso(200) } };
  const mk = (ts, mult) => ({ ts, charts: {}, phrases: { throw: [g(1, 'a', 100 * mult), g(2, 'b', 100 * mult), g(3, 'c', 100 * mult), g(4, 'd', 1000)] }, details: ts === NOW ? det : {} });
  const r = compute([mk(NOW - D, 1), mk(NOW, 2)], { now: NOW, phraseList: ['throw'], ceiling: 25000 });
  const p = r.phrases[0];
  assert.equal(p.new30, 3); assert.equal(p.early, true); assert.ok(p.growth > 0); assert.ok(p.score > 0);
  const big = compute([mk(NOW - D, 1), mk(NOW, 2)], { now: NOW, phraseList: ['throw'], ceiling: 500 }).phrases[0];
  assert.equal(big.early, false);
  const none = compute([mk(NOW, 2)], { now: NOW, phraseList: ['throw'] }).phrases[0];
  assert.equal(none.early, false); assert.equal(none.needsHistory, true);
});

test('empty history is reported, not an error', () => { assert.equal(compute([], {}).empty, true); });
