import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { tmp } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const { loadAreas, assignArea, globToRegExp, UNSORTED } = require('../src/agents/areas.js');
const { loadNames, setName } = require('../src/agents/names.js');

test('globs: ** crosses folders, * does not, case and slash style are ignored', () => {
  assert.ok(globToRegExp('src/ui/**').test('src/ui/menus/shop.lua'));
  assert.ok(globToRegExp('src/*.lua').test('src/a.lua'));
  assert.ok(!globToRegExp('src/*.lua').test('src/x/a.lua'));
  assert.ok(globToRegExp('SRC\\Ui\\**').test('src/ui/a.lua'));
});

function project(areas) {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, '.workbench'));
  if (areas !== undefined) fs.writeFileSync(path.join(dir, '.workbench', 'areas.json'), typeof areas === 'string' ? areas : JSON.stringify(areas));
  return dir;
}
const files = (dir, rels) => new Map(rels.map((r, i) => [path.join(dir, r), { count: 1, seq: i + 1 }]));

test('area with most touched files wins; ties go to the most recent; no match is Unsorted', () => {
  const dir = project({ areas: [{ name: 'UI', globs: ['src/ui/**'] }, { name: 'Models', globs: ['src/models/**'] }] });
  const areas = loadAreas(dir);
  assert.equal(assignArea(files(dir, ['src/ui/a.lua', 'src/ui/b.lua', 'src/models/m.lua']), dir, areas), 'UI');
  assert.equal(assignArea(files(dir, ['src/ui/a.lua', 'src/models/m.lua']), dir, areas), 'Models');
  assert.equal(assignArea(files(dir, ['docs/x.md']), dir, areas), UNSORTED);
  assert.equal(assignArea(new Map([['D:\\elsewhere\\src\\ui\\a.lua', { count: 1, seq: 1 }]]), dir, areas), UNSORTED);
});

test('missing, broken or malformed areas.json falls back to no areas', () => {
  for (const bad of [undefined, '{broken', { areas: 'x' }, { areas: [{ name: 5, globs: [] }, { name: 'A' }] }]) assert.deepEqual(loadAreas(project(bad)), []);
});

test('renames persist, can be cleared, are cleaned and pruned after 30 days', () => {
  const dir = tmp();
  const day = 24 * 3600 * 1000;
  setName(dir, 'agent-1', '  Shop\u0007  Agent ', 1000);
  assert.equal(loadNames(dir)['agent-1'].name, 'Shop Agent');
  setName(dir, 'agent-2', 'Old', 1000);
  setName(dir, 'agent-3', 'New', 1000 + 31 * day);
  assert.deepEqual(Object.keys(loadNames(dir)), ['agent-3']);
  setName(dir, 'agent-3', '', 2000 + 31 * day);
  assert.deepEqual(loadNames(dir), {});
  assert.throws(() => setName(dir, '../evil', 'x'));
});
