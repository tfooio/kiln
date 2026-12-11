import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { tmp } from './helpers/transcripts.mjs';

const { check } = createRequire(import.meta.url)('../src/studio/check.js');
const w = (f, s = '') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };

test('studio check: empty machine is all false; never throws on missing files', () => {
  const home = tmp(); const la = tmp();
  const r = check({ home, localAppData: la, projectDir: path.join(home, 'nope') });
  assert.deepEqual([r.rojo, r.rojoPinned, r.rojoProject, r.rojoPlugin, r.studioMcp, r.claudeKnows], [false, false, false, false, false, false]);
  assert.ok(Object.values(r.plugins).every((v) => v === false));
});

test('studio check: detects rojo, project files, plugins by name, the launcher, and Claude config (user, project and .mcp.json)', () => {
  const home = tmp(); const la = tmp(); const proj = path.join(home, 'game');
  w(path.join(home, '.rokit', 'bin', 'rojo.exe')); w(path.join(proj, 'default.project.json'), '{}'); w(path.join(proj, 'rokit.toml'), '[tools]\nrojo = "rojo-rbx/rojo@7.7.1"');
  for (const f of ['RojoManagedPlugin.rbxm', 'VFX Studio StudioMCP.rbxm', 'Eclipse Animator - MCP.rbxm', 'Framewisp MCP.rbxm', 'MoonAnimator2-StudioMCP.rbxmx']) w(path.join(la, 'Roblox', 'Plugins', f));
  w(path.join(la, 'Roblox', 'mcp.bat'));
  const base = { home, localAppData: la, projectDir: proj };
  const r = check(base); assert.deepEqual([r.rojo, r.rojoPinned, r.rojoProject, r.rojoPlugin, r.studioMcp], [true, true, true, true, true]); assert.ok(Object.values(r.plugins).every(Boolean)); assert.equal(r.claudeKnows, false);
  w(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { Roblox_Studio: {} } })); assert.equal(check(base).claudeKnows, true);
  w(path.join(home, '.claude.json'), JSON.stringify({ projects: { [proj.replace(/\\/g, '/')]: { mcpServers: { roblox_studio: {} } } } })); assert.equal(check(base).claudeKnows, true);
  w(path.join(home, '.claude.json'), '{bad json'); w(path.join(proj, '.mcp.json'), JSON.stringify({ mcpServers: { Roblox_Studio: {} } })); assert.equal(check(base).claudeKnows, true);
});

test('studio check: rojo found on PATH; a tool file that does not list rojo is not "pinned"', () => {
  const home = tmp(); const la = tmp(); const bin = tmp(); const proj = path.join(home, 'g'); w(path.join(bin, 'rojo.exe')); w(path.join(proj, 'aftman.toml'), '[tools]\nstylua = "x"');
  const r = check({ home, localAppData: la, projectDir: proj, pathDirs: [bin] }); assert.equal(r.rojo, true); assert.equal(r.rojoPinned, false);
});

test('plugin import: copies real model files, skips duplicates, fakes, odd names and oversize; never overwrites', () => {
  const { copyPlugins } = createRequire(import.meta.url)('../src/studio/import.js');
  const src = tmp(); const dest = path.join(tmp(), 'Plugins');
  w(path.join(src, 'Good.rbxm'), '<roblox!\x89\xff\r\n\x1a\n'); w(path.join(src, 'Xml.rbxmx'), '<roblox xmlns="x">'); w(path.join(src, 'fake.rbxm'), 'MZ not a model'); w(path.join(src, 'run.exe'), '<roblox!'); w(path.join(src, 'Dup.rbxm'), '<roblox!'); w(path.join(dest, 'Dup.rbxm'), 'mine');
  const r = copyPlugins({ files: ['Good.rbxm', 'Xml.rbxmx', 'fake.rbxm', 'run.exe', 'Dup.rbxm', 'missing.rbxm'].map((f) => path.join(src, f)), destDir: dest });
  assert.deepEqual(r.copied.sort(), ['Good.rbxm', 'Xml.rbxmx']); assert.deepEqual(r.skipped.map((s) => s.name).sort(), ['Dup.rbxm', 'fake.rbxm', 'missing.rbxm', 'run.exe']);
  assert.equal(fs.readFileSync(path.join(dest, 'Dup.rbxm'), 'utf8'), 'mine');
});

test('studio check: finds default.project.json one folder down and under games/<name>, ignores node_modules and deeper', () => {
  const home = tmp(); const la = tmp();
  const mk = (rel) => { const p = path.join(home, 'g', ...rel); w(p, '{}'); return path.join(home, 'g'); };
  const probe = () => check({ home, localAppData: la, projectDir: path.join(home, 'g') }).rojoProject;
  assert.equal((fs.mkdirSync(path.join(home, 'g'), { recursive: true }), probe()), false);
  mk(['node_modules', 'x', 'default.project.json']); assert.equal(probe(), false);
  mk(['a', 'b', 'c', 'default.project.json']); assert.equal(probe(), false);
  mk(['games', 'throw', 'default.project.json']); assert.equal(probe(), true);
  fs.rmSync(path.join(home, 'g', 'games'), { recursive: true }); mk(['sub', 'default.project.json']); assert.equal(probe(), true);
});
