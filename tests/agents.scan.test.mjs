import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { assistant, title, makeClaudeDir, tmp } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const { createScanner } = require('../src/agents/scan.js');

function setup() {
  const game = tmp('kiln-game-');
  const fx = makeClaudeDir();
  let t = Date.now();
  const scanner = createScanner({ claudeDir: fx.claude, getProjects: () => [game], now: () => t, rediscoverMs: 0 });
  return { game, fx, scanner, advance: (ms) => { t += ms; }, clock: () => t };
}
const line = (s, o) => assistant({ ts: s.clock(), cwd: s.game, sessionId: 'sess1', msgId: 'm' + Math.random(), ...o });

test('subagent name, task, model and status come from its meta file', () => {
  const s = setup();
  s.fx.write('sess1/subagents/agent-a1.jsonl', [line(s, { agentId: 'a1', sidechain: true, usage: [100, 20], files: [path.join(s.game, 'src', 'ui', 'x.lua')] })]);
  s.fx.meta('sess1/subagents/agent-a1.meta.json', { agentType: 'builder', description: 'Build the shop', model: 'claude-sonnet-5-5', finished: false });
  fs.mkdirSync(path.join(s.game, '.workbench'));
  fs.writeFileSync(path.join(s.game, '.workbench', 'areas.json'), JSON.stringify({ areas: [{ name: 'UI', globs: ['src/ui/**'] }] }));
  s.scanner.tick();
  const [a] = s.scanner.snapshot();
  assert.equal(a.name, 'UI Agent'); assert.equal(a.type, 'builder'); assert.equal(a.task, 'Build the shop');
  assert.equal(a.status, 'working'); assert.equal(a.area, 'UI'); assert.equal(a.tokensOut, 20);
  s.fx.meta('sess1/subagents/agent-a1.meta.json', { agentType: 'builder', description: 'Build the shop', model: 'claude-sonnet-5-5', finished: true });
  s.advance(3000); s.scanner.tick();
  assert.equal(s.scanner.snapshot()[0].status, 'done');
});

test('main session: working while recently written, idle after, title becomes the task', () => {
  const s = setup();
  s.fx.write('sess1.jsonl', [title('Polish the HUD'), line(s, {})]);
  s.scanner.tick();
  assert.equal(s.scanner.snapshot()[0].status, 'working');
  assert.equal(s.scanner.snapshot()[0].task, 'Polish the HUD');
  const f = path.join(s.fx.proj, 'sess1.jsonl'); const old = new Date(s.clock() - 60000);
  fs.utimesSync(f, old, old);
  s.advance(1000);
  s.scanner.tick();
  assert.equal(s.scanner.snapshot()[0].status, 'idle');
});

test('appended lines are read once; a partial last line waits for its newline', () => {
  const s = setup();
  s.fx.write('sess1.jsonl', [line(s, { usage: [10, 1] })]);
  s.scanner.tick();
  const half = line(s, { usage: [10, 1] });
  s.fx.append('sess1.jsonl', half.slice(0, 40));
  s.scanner.tick();
  assert.equal(s.scanner.snapshot()[0].tokensIn, 10);
  s.fx.append('sess1.jsonl', half.slice(40) + '\n');
  s.scanner.tick(); s.scanner.tick();
  assert.equal(s.scanner.snapshot()[0].tokensIn, 20);
});

test('truncated file is re-read from the start; deleted file disappears; other projects are ignored', () => {
  const s = setup();
  const f = s.fx.write('sess1.jsonl', [line(s, { usage: [50, 1] }), line(s, { usage: [50, 1] })]);
  s.scanner.tick();
  assert.equal(s.scanner.snapshot()[0].tokensIn, 100);
  fs.writeFileSync(f, line(s, { usage: [7, 1] }) + '\n');
  s.scanner.tick();
  assert.equal(s.scanner.snapshot()[0].tokensIn, 7);
  s.fx.write('other.jsonl', [assistant({ ts: s.clock(), cwd: 'D:\\unrelated', sessionId: 'other', msgId: 'z' })]);
  s.scanner.tick();
  assert.equal(s.scanner.snapshot().length, 1);
  fs.rmSync(f); s.scanner.tick();
  assert.equal(s.scanner.snapshot().length, 0);
});

test('files untouched for more than 24 h are not tracked', () => {
  const s = setup();
  const f = s.fx.write('old.jsonl', [line(s, {})]);
  const old = new Date(s.clock() - 25 * 3600 * 1000); fs.utimesSync(f, old, old);
  s.scanner.tick();
  assert.equal(s.scanner.tracked(), 0);
});

test('a large transcript is read in chunks and totals stay correct', () => {
  const s = setup();
  const lines = Array.from({ length: 6000 }, (_, i) => line(s, { msgId: 'big' + i, usage: [1, 1] }));
  s.fx.write('sess1.jsonl', lines);
  s.scanner.tick();
  assert.equal(s.scanner.snapshot()[0].tokensIn, 6000);
});
