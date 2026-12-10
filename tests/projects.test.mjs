import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { readJsonl, loadProject, loadAll } = require('../src/projects.js');
const { createStore } = require('../src/store.js');
const root = path.resolve(import.meta.dirname, '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kiln-'));

test('missing file is null, not an error', () => {
  assert.deepEqual(readJsonl(path.join(tmp(), 'nope.jsonl')), { rows: null, skipped: 0 });
});

test('empty file has no rows and nothing skipped', () => {
  const f = path.join(tmp(), 'a.jsonl');
  fs.writeFileSync(f, '');
  assert.deepEqual(readJsonl(f), { rows: [], skipped: 0 });
});

test('malformed lines and non-objects are skipped and counted; CRLF is fine', () => {
  const f = path.join(tmp(), 'a.jsonl');
  fs.writeFileSync(f, '{"task":"a","tokens":0}\r\n\r\nnot json\r\n[1,2]\r\n{"task":"b"}\r\n');
  const { rows, skipped } = readJsonl(f);
  assert.deepEqual(rows.map((r) => r.task), ['a', 'b']);
  assert.equal(skipped, 2);
});

test('project reports which log files are missing', () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'logs'));
  fs.writeFileSync(path.join(dir, 'logs', 'tasks.jsonl'), '{"task":"a"}\n');
  const p = loadProject(dir);
  assert.deepEqual(p.missing, ['asset-experiments.jsonl']);
  assert.equal(p.tasks.length, 1);
  const none = loadProject(path.join(dir, 'does-not-exist'));
  assert.deepEqual(none.missing.sort(), ['asset-experiments.jsonl', 'tasks.jsonl']);
});

test('duplicate folder names get a suffix', () => {
  const a = tmp(), b = tmp();
  const same = [path.join(a, 'game'), path.join(b, 'game')];
  same.forEach((d) => fs.mkdirSync(d));
  assert.deepEqual(loadAll(same).map((p) => p.name), ['game', 'game (2)']);
});

test('store adds once, removes by index, ignores bad input and corrupt files', () => {
  const f = path.join(tmp(), 'sub', 'projects.json');
  const s = createStore(f);
  assert.deepEqual(s.list(), []);
  const d = tmp();
  s.add(d); s.add(d);
  assert.equal(s.list().length, 1);
  assert.equal(s.remove(5).length, 1);
  assert.equal(s.remove('0').length, 1);
  assert.equal(s.remove(0).length, 0);
  fs.writeFileSync(f, '{broken');
  assert.deepEqual(s.list(), []);
});

test('sample project loads through the same code path the app uses', () => {
  const p = loadProject(path.join(root, 'examples', 'sample'));
  assert.ok(p.tasks.length > 0 && p.assets.length > 0 && p.missing.length === 0);
});

test('real reference logs keep the schema (skipped when the local folder is absent)', (t) => {
  const dir = path.join(root, 'reference');
  if (!fs.existsSync(path.join(dir, 'logs', 'tasks.jsonl'))) return t.skip('no reference/ folder');
  const p = loadProject(dir);
  assert.ok(p.tasks.length > 0 && p.skipped.tasks === 0 && p.skipped.assets === 0);
  const keys = ['task', 'phase', 'models', 'effort', 'escalations', 'tokens', 'seconds', 'retries', 'passed', 'notes'];
  assert.ok(p.tasks.every((r) => keys.every((k) => k in r)));
});
