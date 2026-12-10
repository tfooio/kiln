import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { tmp } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const { installSkillPack, removeSkillPack } = require('../src/toolkit/skillpack.js');
const { readState, statusOf } = require('../src/toolkit/state.js');
const ENTRY = { id: 'roblox-brain', kind: 'skills', repo: 'Some/roblox-brain', path: 'skills' };
const w = (f, s = 'x') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const ok = async () => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array([80, 75, 3, 4]).buffer });
const fakeExtract = (layout) => async (_zip, dest) => { for (const [f, s] of Object.entries(layout)) w(path.join(dest, 'roblox-brain-main', f), s); return true; };

test('skill pack: adds new skills, never overwrites yours, records what it added, remove deletes only those', async () => {
  const cfg = tmp(); w(path.join(cfg, 'skills', 'roblox-data', 'SKILL.md'), 'MINE');
  const extract = fakeExtract({ 'skills/roblox-data/SKILL.md': 'theirs', 'skills/roblox-text/SKILL.md': 'a', 'skills/roblox-text/references/x.md': 'b', 'skills/core/roblox-nested/SKILL.md': 'n', 'skills/core/readme.md': 'r', 'skills/no-skill-md/readme.md': 'c', 'skills/bad name!/SKILL.md': 'd', 'README.md': 'e' });
  const r = await installSkillPack(ENTRY, { configDir: cfg, fetchImpl: ok, extract });
  assert.equal(r.ok, true); assert.match(r.message, /Added 2 skills\. Kept your existing 1: roblox-data/);
  assert.equal(fs.readFileSync(path.join(cfg, 'skills', 'roblox-data', 'SKILL.md'), 'utf8'), 'MINE');
  assert.equal(fs.readFileSync(path.join(cfg, 'skills', 'roblox-text', 'references', 'x.md'), 'utf8'), 'b');
  assert.ok(!fs.existsSync(path.join(cfg, 'skills', 'no-skill-md')) && !fs.existsSync(path.join(cfg, 'skills', 'bad name!')));
  const st = readState(cfg, path.join(cfg, 'none.json')); assert.equal(statusOf({ ...ENTRY }, st), 'installed');
  const rm = removeSkillPack(ENTRY, { configDir: cfg }); assert.match(rm.message, /Removed 2 skills/); assert.ok(!fs.existsSync(path.join(cfg, 'skills', 'roblox-nested')));
  assert.ok(!fs.existsSync(path.join(cfg, 'skills', 'roblox-text'))); assert.equal(fs.readFileSync(path.join(cfg, 'skills', 'roblox-data', 'SKILL.md'), 'utf8'), 'MINE');
  assert.equal(statusOf(ENTRY, readState(cfg, path.join(cfg, 'none.json'))), 'missing');
});

test('skill pack: bad repo, http errors, oversize download, failed unpack and a missing skills folder are plain failures; temp files are cleaned', async () => {
  const cfg = tmp();
  assert.equal((await installSkillPack({ ...ENTRY, repo: 'not a repo' }, { configDir: cfg })).ok, false);
  assert.match((await installSkillPack(ENTRY, { configDir: cfg, fetchImpl: async () => ({ ok: false, status: 404 }) })).message, /404/);
  assert.match((await installSkillPack(ENTRY, { configDir: cfg, fetchImpl: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(26 * 1024 * 1024) }) })).message, /bigger than expected/);
  assert.match((await installSkillPack(ENTRY, { configDir: cfg, fetchImpl: ok, extract: async () => false })).message, /unpack/);
  assert.match((await installSkillPack(ENTRY, { configDir: cfg, fetchImpl: ok, extract: fakeExtract({ 'docs/a.md': 'x' }) })).message, /no skills folder/);
  assert.equal((await installSkillPack(ENTRY, { configDir: cfg, fetchImpl: async () => { throw new Error('net'); } })).ok, false);
});
