import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('window is locked down', () => {
  const w = read('src/window.js');
  for (const flag of ['contextIsolation: true', 'nodeIntegration: false', 'sandbox: true']) assert.ok(w.includes(flag), flag);
  assert.ok(w.includes("default-src 'self'"));
  assert.ok(w.includes('will-navigate') && w.includes("action: 'deny'"));
});

test('the page can only ask for data by index, never by path', () => {
  const pre = read('preload.js');
  const calls = [...pre.matchAll(/(\w+): \(([^)]*)\) =>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(calls.filter(([, arg]) => arg && !['fn', 'index', 'index, id, name', 'on', 'patch', 'index, patch', 'index, text, model, name, resumeId, area', 'id', 'keys', 'place', 'index, id, action, text', 'index, area', 'key', 'membership, role, on', 'request, accept', 'opts', 'which', 'code'].includes(arg)), []);
  assert.ok(!/require\(['"]fs/.test(read('web/app.js')));
});

test('no network code besides the updater', () => {
  for (const f of ['main.js', 'preload.js', 'src/projects.js', 'src/store.js', 'src/window.js']) {
    assert.ok(!/https?:\/\/|net\.request|fetch\(/.test(read(f).replace(/\/\/.*$/gm, '')), f);
  }
});
