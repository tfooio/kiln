import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmp } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const { createController } = require('../src/usage/controller.js');
const { createSettings } = require('../src/usage/settings.js');
const { decide } = require('../src/hooks/gate.js');

const at = (d, h = 0, mi = 0) => new Date(2026, 5, d, h, mi).getTime();
const week = (ts, pct, five = null) => ({ ts, week: { pct, resets: null }, five: five === null ? null : { pct: five, resets: (ts + 3 * 3600 * 1000) / 1000 } });

function rig(over = {}) {
  const dir = tmp(); let t = at(10, 9); const notes = []; let rs = []; let s = { capPct: 10, dayStartHour: 4, fiveStop: 95, enforce: true, notify: true, ...over };
  const make = () => createController({ dir, settings: () => s, readings: () => rs, notify: (a, b) => notes.push(b), now: () => t });
  return { dir, c: make(), make, notes, set: (x) => { rs = x; }, time: (x) => { t = x; }, flag: () => fs.existsSync(path.join(dir, 'cap.flag')), cfg: (x) => { s = { ...s, ...x }; } };
}

test('settings: defaults, clamping of bad values, persistence', () => {
  const f = path.join(tmp(), 's.json');
  const s = createSettings(f);
  assert.deepEqual(s.get(), { capPct: 15, dayStartHour: 4, fiveStop: 95, enforce: false, notify: true });
  s.set({ capPct: 500, dayStartHour: -3, enforce: 'yes' });
  assert.deepEqual(createSettings(f).get(), { capPct: 15, dayStartHour: 4, fiveStop: 95, enforce: false, notify: true });
  s.set({ capPct: 20, enforce: true });
  assert.equal(createSettings(f).get().capPct, 20);
});

test('notifications fire once per level per day; none below the first level', () => {
  const r = rig();
  r.set([week(at(9, 20), 30), week(at(10, 8), 32)]); r.c.tick(); assert.equal(r.notes.length, 0);
  r.set([week(at(9, 20), 30), week(at(10, 8), 35.5)]); r.time(at(10, 8, 5)); r.c.tick(); r.c.tick();
  assert.equal(r.notes.length, 1);
  r.set([week(at(9, 20), 30), week(at(10, 8), 38.5)]); r.c.tick();
  assert.equal(r.notes.length, 2);
  r.time(at(10, 8, 10)); r.set([week(at(9, 20), 30), week(at(10, 8), 41)]); r.c.tick(); r.c.tick();
  assert.equal(r.notes.length, 4);
  const again = r.make(); again.tick();
  assert.equal(r.notes.length, 4);
});

test('flag appears at 100% only with enforcement on; clears on the next day and on override', () => {
  const r = rig({ enforce: false });
  r.time(at(10, 12, 5)); r.set([week(at(9, 20), 30), week(at(10, 12), 41)]); r.c.tick();
  assert.equal(r.flag(), false);
  r.cfg({ enforce: true }); r.c.tick();
  assert.equal(r.flag(), true); assert.equal(r.c.state().capped, true);
  const again = r.make(); again.tick(); assert.equal(r.flag(), true);
  r.c.override(); assert.equal(r.flag(), false); assert.equal(r.c.state().overridden, true);
  r.time(at(11, 5)); r.set([week(at(10, 20), 41), week(at(11, 4, 30), 41.5)]); r.c.tick();
  assert.equal(r.flag(), false);
});

test('5-hour window at 95% sets the flag even with the day under its cap; clears when it resets', () => {
  const r = rig();
  r.time(at(10, 12, 5)); r.set([week(at(10, 12), 33, 96)]); r.c.tick();
  assert.equal(r.flag(), true); assert.equal(r.c.state().reason, 'five');
  r.time(at(10, 16)); r.set([week(at(10, 15, 55), 33)]); r.c.tick();
  assert.equal(r.flag(), false);
});

test('a clock jump back does not re-notify', () => {
  const r = rig();
  r.time(at(10, 12, 5)); r.set([week(at(9, 20), 30), week(at(10, 12), 41)]); r.c.tick();
  const n = r.notes.length; r.time(at(10, 11)); r.c.tick();
  assert.equal(r.notes.length, n);
});

const flag = { reason: 'day', ts: 1000, graceUntil: 5000, resetsAt: 9000 };
const pre = (tool_name, tool_input = {}) => ({ hook_event_name: 'PreToolUse', tool_name, tool_input });

test('gate: no flag allows everything; read-only tools allowed; edits, shell and subagents denied', () => {
  assert.equal(decide(pre('Bash'), null).block, false);
  assert.equal(decide(pre('Read'), flag, 2000).block, false);
  for (const t of ['Bash', 'Edit', 'Write', 'Task', 'Agent', 'WebFetch']) assert.equal(decide(pre(t, { file_path: 'a.lua' }), flag, 2000).block, true, t);
  assert.match(decide(pre('Bash'), flag, 2000).message, /safe checkpoint/);
});

test('gate: handoff notes may be written only during the grace period', () => {
  assert.equal(decide(pre('Write', { file_path: 'C:\\g\\specs\\shop-handoff.md' }), flag, 2000).block, false);
  assert.equal(decide(pre('Write', { file_path: 'C:\\g\\specs\\shop-handoff.md' }), flag, 6000).block, true);
  assert.equal(decide(pre('Write', { file_path: 'C:\\g\\src\\x.lua' }), flag, 2000).block, true);
});

test('gate: new prompts are blocked with the reset time; other events pass', () => {
  const d = decide({ hook_event_name: 'UserPromptSubmit' }, flag);
  assert.equal(d.block, true); assert.match(d.message, /Override/);
  assert.equal(decide({ hook_event_name: 'Stop' }, flag).block, false);
});

const CLI = path.resolve(import.meta.dirname, '../src/hooks/gate-cli.js');
const run = (dir, input) => spawnSync(process.execPath, [CLI], { input, env: { ...process.env, KILN_DATA_DIR: dir }, encoding: 'utf8', timeout: 8000 });

test('gate cli: exit 0 without a flag or on garbage; exit 2 with the message on stderr when blocking', () => {
  const dir = tmp();
  assert.equal(run(dir, JSON.stringify(pre('Bash'))).status, 0);
  fs.writeFileSync(path.join(dir, 'cap.flag'), JSON.stringify({ reason: 'day', ts: 1, graceUntil: 1 }));
  const r = run(dir, JSON.stringify(pre('Bash')));
  assert.equal(r.status, 2); assert.match(r.stderr, /Kiln usage stop/);
  assert.equal(run(dir, JSON.stringify(pre('Read'))).status, 0);
  assert.equal(run(dir, 'garbage').status, 0);
  assert.equal(run(dir, '').status, 0);
});
