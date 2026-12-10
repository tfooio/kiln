import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { assistant, user, title, SENTINELS } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const { parseLine, emptyState, fold, foldText, totals } = require('../src/agents/parse.js');
const cwd = 'C:\\games\\demo';

test('output never contains prompt text, tool results or account ids', () => {
  const state = emptyState();
  const lines = [user({ ts: 1, cwd, sessionId: 's1' }), assistant({ ts: 2, cwd, sessionId: 's1', msgId: 'm1', files: [`${cwd}\\src\\a.lua`] })];
  for (const l of lines) fold(state, parseLine(l));
  const dump = JSON.stringify({ state: { ...state, usage: [...state.usage], files: [...state.files] }, recs: lines.map(parseLine) });
  for (const s of SENTINELS) assert.ok(!dump.includes(s), `leaked ${s}`);
});

test('duplicate message ids count once; last usage wins', () => {
  const st = emptyState();
  foldText(st, [assistant({ ts: 1, cwd, sessionId: 's', msgId: 'm1', usage: [100, 5, 0, 7] }), assistant({ ts: 2, cwd, sessionId: 's', msgId: 'm1', usage: [100, 40, 0, 7] }), assistant({ ts: 3, cwd, sessionId: 's', msgId: 'm2', usage: [10, 3, 20, 0] })].join('\n'));
  assert.deepEqual(totals(st), { input: 110, output: 43, cacheCreate: 20, cacheRead: 7 });
});

test('only edit-style tool calls yield files; model and title are kept', () => {
  const st = emptyState();
  foldText(st, [title('Fix the shop'), assistant({ ts: 1, cwd, sessionId: 's', msgId: 'm', model: 'claude-opus-5-5', files: ['C:\\games\\demo\\a.lua'] })].join('\n'));
  assert.deepEqual([...st.files.keys()], ['C:\\games\\demo\\a.lua']);
  assert.equal(st.model, 'claude-opus-5-5');
  assert.equal(st.title, 'Fix the shop');
});

test('malformed, empty and unknown lines are ignored without throwing', () => {
  const st = emptyState();
  foldText(st, ['', 'not json', '[1]', '{"type":"something-new","x":1}', '{"type":"assistant","message":5}'].join('\n'));
  assert.equal(st.usage.size, 0);
});

test('sidechain and agent id are recorded', () => {
  const r = parseLine(assistant({ ts: 1, cwd, sessionId: 's', agentId: 'abc', sidechain: true, msgId: 'm' }));
  assert.equal(r.agentId, 'abc');
  assert.equal(r.sidechain, true);
});
