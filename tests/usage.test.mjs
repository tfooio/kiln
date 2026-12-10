import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmp } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const A = require('../src/usage/allowance.js');
const L = require('../src/usage/log.js');
const S = require('../src/hooks/settings.js');

const H = 3600 * 1000;
const at = (y, m, d, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const rd = (ts, week, five = null, weekResets = null) => ({ ts, week: week === null ? null : { pct: week, resets: weekResets }, five: five === null ? null : { pct: five, resets: null } });

test('readingFrom keeps only the two windows and a time; ignores everything else', () => {
  const payload = { model: { id: 'SENTINEL-MODEL' }, cwd: 'C:\\SENTINEL', cost: { total: 9 }, rate_limits: { five_hour: { used_percentage: 41.5, resets_at: 1800000000, extra: 'SENTINEL' }, seven_day: { used_percentage: 120, resets_at: 1800500000 } } };
  const r = L.readingFrom(payload, 123);
  assert.deepEqual(r, { ts: 123, five: { pct: 41.5, resets: 1800000000 }, week: { pct: 100, resets: 1800500000 } });
  assert.ok(!JSON.stringify(r).includes('SENTINEL'));
  assert.equal(L.readingFrom({}), null);
  assert.equal(L.readingFrom({ rate_limits: {} }), null);
  assert.equal(L.readingFrom({ rate_limits: { five_hour: { used_percentage: 'x' } } }), null);
  assert.deepEqual(L.readingFrom({ rate_limits: { seven_day: { used_percentage: 5 } } }, 1), { ts: 1, five: null, week: { pct: 5, resets: null } });
});

test('day boundary: before and after the hour, and across a DST change', () => {
  assert.equal(A.dayBoundary(at(2026, 6, 10, 9), 4), at(2026, 6, 10, 4));
  assert.equal(A.dayBoundary(at(2026, 6, 10, 2), 4), at(2026, 6, 9, 4));
  assert.equal(A.dayBoundary(at(2026, 3, 8, 12), 0), at(2026, 3, 8, 0));
});

test('used today = weekly now minus the last reading before the boundary', () => {
  const now = at(2026, 6, 10, 15);
  const rs = [rd(at(2026, 6, 9, 20), 30), rd(at(2026, 6, 10, 9), 34), rd(at(2026, 6, 10, 14, 50), 38)];
  const r = A.compute(rs, { now, dayStartHour: 4, capPct: 10 });
  assert.equal(r.used, 8); assert.equal(r.ratio, 0.8); assert.equal(r.partial, false); assert.equal(r.stale, false);
});

test('no reading before the boundary: first reading of the day is the baseline and the day is flagged partial', () => {
  const now = at(2026, 6, 10, 15);
  const r = A.compute([rd(at(2026, 6, 10, 9), 34), rd(at(2026, 6, 10, 14), 38)], { now, dayStartHour: 4, capPct: 10 });
  assert.equal(r.used, 4); assert.equal(r.partial, true);
});

test('a weekly reset after the boundary counts from zero', () => {
  const now = at(2026, 6, 10, 15);
  const weekResets = (at(2026, 6, 10, 8) + 7 * 24 * H) / 1000;
  const rs = [rd(at(2026, 6, 9, 20), 90, null, (at(2026, 6, 10, 8)) / 1000), rd(at(2026, 6, 10, 12), 6, null, weekResets)];
  const r = A.compute(rs, { now, dayStartHour: 4, capPct: 15 });
  assert.equal(r.used, 6);
});

test('stale readings, expired windows, out-of-order and duplicate lines', () => {
  const now = at(2026, 6, 10, 15);
  assert.equal(A.compute([rd(now - 31 * 60000, 10)], { now }).stale, true);
  const expired = A.compute([{ ts: now - 1000, week: { pct: 10, resets: (now - 1) / 1000 }, five: { pct: 50, resets: (now - 1) / 1000 } }], { now });
  assert.equal(expired.week, null); assert.equal(expired.five, null); assert.equal(expired.fiveExpired, true);
  const dup = A.compute([rd(at(2026, 6, 9, 20), 30), rd(at(2026, 6, 9, 20), 30), rd(at(2026, 6, 10, 9), 33)], { now, dayStartHour: 4, capPct: 10 });
  assert.equal(dup.used, 3);
  assert.equal(A.compute([], { now }).hasData, false);
});

test('pace is the share of the week that has elapsed', () => {
  const now = at(2026, 6, 10, 12);
  const r = A.compute([rd(now - 1000, 40, null, (now + 3.5 * 24 * H) / 1000)], { now });
  assert.equal(Math.round(r.pace), 50);
});

test('log: append, rotate, read back sorted, ignore junk and very old lines', () => {
  const f = path.join(tmp(), 'usage.jsonl');
  L.append(f, { ts: 2000, five: null, week: { pct: 5, resets: null } });
  L.append(f, { ts: 1000, five: null, week: { pct: 4, resets: null } });
  fs.appendFileSync(f, 'junk\n{"ts":"x"}\n');
  assert.deepEqual(L.readAll(f, 3000).map((r) => r.ts), [1000, 2000]);
  assert.equal(L.readAll(f, 3000 + 40 * 24 * H).length, 0);
});

const NODE = process.execPath;
const CLI = path.resolve(import.meta.dirname, '../src/hooks/statusline-cli.js');
function runCli(dir, payload, extraEnv = {}) {
  return spawnSync(NODE, [CLI], { input: payload, env: { ...process.env, KILN_DATA_DIR: dir, ...extraEnv }, encoding: 'utf8', timeout: 8000 });
}

test('wrapper: passes the original output through unchanged and records only rate limits', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'statusline-original.json'), JSON.stringify({ statusLine: { type: 'command', command: 'echo hello-original' } }));
  const payload = JSON.stringify({ cwd: 'C:\\SENTINEL', rate_limits: { five_hour: { used_percentage: 12, resets_at: 1800000000 }, seven_day: { used_percentage: 3, resets_at: 1800500000 } } });
  const r = runCli(dir, payload);
  assert.equal(r.status, 0);
  assert.equal(r.stdout.trim(), 'hello-original');
  const line = fs.readFileSync(path.join(dir, 'usage.jsonl'), 'utf8');
  assert.ok(!line.includes('SENTINEL'));
  assert.equal(JSON.parse(line).week.pct, 3);
});

test('wrapper: nothing recorded without rate_limits; broken, missing or absent original still exits 0', () => {
  const dir = tmp();
  assert.equal(runCli(dir, '{"cwd":"x"}').status, 0);
  assert.ok(!fs.existsSync(path.join(dir, 'usage.jsonl')));
  fs.writeFileSync(path.join(dir, 'statusline-original.json'), JSON.stringify({ statusLine: { command: 'definitely-not-a-command-xyz' } }));
  const r = runCli(dir, '{"rate_limits":{"seven_day":{"used_percentage":1}}}');
  assert.equal(r.status, 0);
  assert.equal(runCli(dir, 'garbage').status, 0);
  assert.equal(runCli(dir, '').status, 0);
});

const CMD = '"C:\\K\\kiln-statusline.cmd" --kiln-statusline';
const sfile = (c) => { const d = tmp(); const f = path.join(d, 'settings.json'); if (c !== undefined) fs.writeFileSync(f, JSON.stringify(c, null, 2)); return { f, orig: path.join(d, 'orig.json') }; };
const jf = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

test('statusLine editor: wrap then unwrap restores the original exactly, including padding', () => {
  const orig = { model: 'x', statusLine: { type: 'command', command: '~/my.sh', padding: 2 } };
  const { f, orig: o } = sfile(orig);
  S.statusLine.enable(f, o, CMD);
  assert.equal(S.statusLine.status(f, o).state, 'on');
  assert.deepEqual(jf(f).statusLine, { type: 'command', command: CMD, padding: 2 });
  S.statusLine.enable(f, o, CMD);
  assert.equal(JSON.parse(fs.readFileSync(o, 'utf8')).statusLine.command, '~/my.sh');
  S.statusLine.disable(f, o);
  assert.deepEqual(jf(f), orig);
  assert.equal(S.statusLine.status(f, o).state, 'off');
});

test('statusLine editor: absent original is removed again on unwrap; edited-outside is not overwritten', () => {
  const { f, orig: o } = sfile({ model: 'x' });
  S.statusLine.enable(f, o, CMD); S.statusLine.disable(f, o);
  assert.deepEqual(jf(f), { model: 'x' });
  S.statusLine.enable(f, o, CMD);
  const j = jf(f); j.statusLine = { type: 'command', command: 'theirs' }; fs.writeFileSync(f, JSON.stringify(j));
  assert.equal(S.statusLine.status(f, o).state, 'changed');
  const r = S.statusLine.disable(f, o);
  assert.ok(r.left); assert.equal(jf(f).statusLine.command, 'theirs');
});

test('statusLine editor: bad files and shapes write nothing', () => {
  const { f, orig: o } = sfile(); fs.writeFileSync(f, '{ nope');
  assert.throws(() => S.statusLine.enable(f, o, CMD));
  assert.equal(fs.readFileSync(f, 'utf8'), '{ nope'); assert.ok(!fs.existsSync(o));
  const g = sfile({ statusLine: 'a string' });
  assert.throws(() => S.statusLine.enable(g.f, g.orig, CMD));
});

test('gate editor adds only PreToolUse and UserPromptSubmit, synchronously, and leaves tracking hooks alone', () => {
  const { f } = sfile({});
  S.enable(f, '"x" --kiln-hook');
  S.gate.enable(f, '"g" --kiln-gate');
  const j = jf(f);
  assert.equal(j.hooks.PreToolUse[0].hooks[0].async, undefined);
  assert.equal(j.hooks.UserPromptSubmit.length, 2);
  S.gate.disable(f);
  assert.equal(S.status(f).state, 'on'); assert.equal(S.gate.status(f).state, 'off');
  assert.equal(jf(f).hooks.PreToolUse, undefined);
});
