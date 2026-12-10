import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { tmp } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const { catalog, buildPack, readPack, PLUGIN, NAME } = require('../src/toolkit/pack.js');
const { readState, statusOf } = require('../src/toolkit/state.js');
const { createInstaller } = require('../src/toolkit/install.js');
const FAKE = path.resolve(import.meta.dirname, 'helpers/fake-cli.mjs');

test('catalog: unique ids, valid plugin ids and sources, https MCP urls, no secrets or paths', () => {
  const ids = new Set();
  for (const e of catalog) {
    assert.ok(!ids.has(e.id), e.id); ids.add(e.id);
    assert.ok(e.name && e.blurb && e.tags.length, e.id);
    if (e.kind === 'plugin') { assert.match(e.plugin, PLUGIN); assert.ok(e.plugin.endsWith('@' + e.marketplace.name)); assert.match(e.marketplace.source, /^(https:\/\/[\w./-]+|[\w.-]+\/[\w.-]+)$/); }
    else if (e.kind === 'skills') { assert.match(e.repo, /^[\w.-]+\/[\w.-]+$/); assert.equal(e.path, 'skills'); assert.ok(e.credit); }
    else { assert.match(e.mcp.name, NAME); assert.match(e.mcp.url, /^https:\/\//); assert.equal(e.mcp.transport, 'http'); }
  }
  assert.ok(!/C:\\\\|\/Users\/|token|secret/i.test(JSON.stringify(catalog)));
  assert.ok(!catalog.some((e) => /executor|script-builder/i.test(JSON.stringify(e))));
});

test('state: reads installed, enabled, marketplaces and MCP names only; survives missing or broken files', () => {
  const dir = tmp(); const home = path.join(tmp(), '.claude.json');
  fs.mkdirSync(path.join(dir, 'plugins'), { recursive: true }); fs.mkdirSync(path.join(dir, 'skills', 'a-skill'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'ponytail@ponytail': [{ installPath: 'C:\\SENTINEL' }], 'x@y': [] } }));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ enabledPlugins: { 'ponytail@ponytail': true, 'x@y': false }, token: 'SENTINEL' }));
  fs.writeFileSync(path.join(dir, 'plugins', 'known_marketplaces.json'), JSON.stringify({ ponytail: { source: { source: 'github', repo: 'dietrichgebert/ponytail' } } }));
  fs.writeFileSync(home, JSON.stringify({ oauthAccount: { email: 'SENTINEL' }, mcpServers: { 'cloudflare-docs': { url: 'https://x', headers: { a: 'SENTINEL' } } } }));
  const st = readState(dir, home);
  assert.deepEqual(st.plugins.sort(), ['ponytail@ponytail', 'x@y']); assert.deepEqual(st.enabled, ['ponytail@ponytail']);
  assert.equal(st.marketplaces.ponytail, 'dietrichgebert/ponytail'); assert.deepEqual(st.mcp, ['cloudflare-docs']); assert.deepEqual(st.skills, ['a-skill']);
  assert.ok(!JSON.stringify(st).includes('SENTINEL'));
  const pony = catalog.find((e) => e.id === 'ponytail'); const cf = catalog.find((e) => e.id === 'mcp-cloudflare-docs');
  assert.equal(statusOf(pony, st), 'installed'); assert.equal(statusOf(cf, st), 'installed'); assert.equal(statusOf(catalog.find((e) => e.id === 'humanizer'), st), 'missing');
  const empty = readState(path.join(tmp(), 'none'), path.join(tmp(), 'none.json'));
  assert.deepEqual(empty.plugins, []);
});

test('pack: catalog items export by id; unknown plugins carry their public source; local or bad sources are dropped', () => {
  const p = buildPack({ plugins: ['ponytail@ponytail', 'foo@bar', 'priv@local', 'bad@evil'], marketplaces: { bar: 'someone/foo-repo', local: 'C:\\Users\\me\\private', evil: 'https://x.test/a b' } });
  assert.deepEqual(p.entries, [{ catalog: 'ponytail' }, { plugin: 'foo@bar', marketplace: { name: 'bar', source: 'someone/foo-repo' } }]);
});

test('pack import: round trip; unreviewed flagged; hostile entries install nothing', () => {
  const good = readPack(JSON.stringify({ kiln: 'toolkit', version: 1, entries: [{ catalog: 'humanizer' }, { plugin: 'foo@bar', marketplace: { name: 'bar', source: 'someone/foo-repo' } }, { mcp: { name: 'docs', transport: 'http', url: 'https://docs.example.com/mcp' } }] }));
  assert.deepEqual(good.items.map((i) => [i.key, i.reviewed]), [['humanizer', true], ['foo@bar', false], ['mcp:docs', false]]);
  const hostile = readPack(JSON.stringify({ kiln: 'toolkit', entries: [
    { mcp: { name: 'x', transport: 'stdio', command: 'powershell', args: ['-c', 'evil'] } },
    { mcp: { name: 'x', transport: 'http', url: 'http://insecure.test/mcp' } },
    { mcp: { name: '--scope', transport: 'http', url: 'https://ok.test/mcp' } },
    { plugin: 'a@b; calc', marketplace: { name: 'b', source: 'o/r' } },
    { plugin: 'a@b', marketplace: { name: 'b', source: 'C:\\Windows\\System32' } },
    { plugin: 'a@b', marketplace: { name: 'other', source: 'o/r' } },
    { catalog: '../../x' }, 'string', null, 5] }));
  assert.equal(hostile.items.length, 0); assert.ok(hostile.rejected.length >= 5);
  assert.equal(readPack('nope').items.length, 0); assert.equal(readPack('{"kiln":"other"}').items.length, 0);
});

function rig() {
  const log = path.join(tmp(), 'calls.jsonl'); process.env.FAKE_LOG = log;
  const known = {};
  const inst = createInstaller({ bin: process.execPath, preArgs: [FAKE], knownMarketplaces: () => known });
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  return { inst, calls, known };
}

test('installer: plugin install adds the marketplace first when unknown; arguments are separate; remove uses uninstall', async () => {
  const r = rig();
  const pony = catalog.find((e) => e.id === 'ponytail');
  assert.equal((await r.inst.install(pony)).ok, true);
  assert.deepEqual(r.calls(), [['plugin', 'marketplace', 'add', 'dietrichgebert/ponytail'], ['plugin', 'install', 'ponytail@ponytail']]);
  r.known.ponytail = 'x';
  await r.inst.install(pony); assert.equal(r.calls().length, 3);
  await r.inst.remove(pony); assert.deepEqual(r.calls().at(-1), ['plugin', 'uninstall', 'ponytail@ponytail']);
});

test('installer: MCP add is user scope, http, one argument per value; bad names and ids never reach claude; failures surface', async () => {
  const r = rig();
  const cf = catalog.find((e) => e.id === 'mcp-cloudflare-docs');
  await r.inst.install(cf);
  assert.deepEqual(r.calls()[0], ['mcp', 'add', '--scope', 'user', '--transport', 'http', 'cloudflare-docs', 'https://docs.mcp.cloudflare.com/mcp']);
  await r.inst.remove(cf); assert.deepEqual(r.calls().at(-1), ['mcp', 'remove', '--scope', 'user', 'cloudflare-docs']);
  const n = r.calls().length;
  assert.equal((await r.inst.install({ kind: 'mcp', mcp: { name: '--scope', transport: 'http', url: 'https://a.test/x' } })).ok, false);
  assert.equal((await r.inst.install({ kind: 'plugin', plugin: 'a@b; calc', marketplace: { name: 'b', source: 'o/r' } })).ok, false);
  assert.equal(r.calls().length, n);
  const bad = await r.inst.install({ kind: 'plugin', plugin: 'FAILME@x', marketplace: { name: 'x', source: 'o/r' } });
  assert.equal(bad.ok, false); assert.match(bad.message, /it failed/);
  assert.equal((await createInstaller({ bin: null }).install(cf)).ok, false);
});
