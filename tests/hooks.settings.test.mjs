import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { tmp } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const S = require('../src/hooks/settings.js');
const H = require('../src/hooks/hook-main.js');
const { createEvents } = require('../src/hooks/events.js');
const CMD = '"C:\\Kiln\\Kiln.exe" --kiln-hook';

const file = (content) => { const f = path.join(tmp(), 'settings.json'); if (content !== undefined) fs.writeFileSync(f, typeof content === 'string' ? content : JSON.stringify(content, null, 2)); return f; };
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const backups = (f) => fs.readdirSync(path.dirname(f)).filter((n) => n.includes('kiln-backup'));
const THEIRS = { hooks: { Stop: [{ matcher: '', hooks: [{ type: 'command', command: 'echo mine' }] }], PreToolUse: [{ hooks: [{ type: 'command', command: 'lint' }] }] }, model: 'x', permissions: { allow: ['Read'] } };

test('enable on an absent file creates it; status says on; no backup because nothing existed', () => {
  const f = file();
  const r = S.enable(f, CMD);
  assert.equal(r.backup, null);
  assert.equal(S.status(f).state, 'on');
  for (const ev of S.EVENTS) assert.equal(json(f).hooks[ev][0].hooks[0].async, true);
});

test('enable on empty and on a file with other hooks keeps everything else', () => {
  assert.equal(S.status((() => { const f = file(''); S.enable(f, CMD); return f; })()).state, 'on');
  const f = file(THEIRS);
  const r = S.enable(f, CMD);
  assert.ok(r.backup && backups(f).length === 1);
  const j = json(f);
  assert.equal(j.model, 'x'); assert.deepEqual(j.permissions, THEIRS.permissions);
  assert.equal(j.hooks.Stop.length, 2); assert.equal(j.hooks.Stop[0].hooks[0].command, 'echo mine');
  assert.deepEqual(j.hooks.PreToolUse, THEIRS.hooks.PreToolUse);
});

test('enabling twice equals enabling once; on then off restores deep-equal JSON', () => {
  const f = file(THEIRS);
  S.enable(f, CMD); const once = json(f);
  S.enable(f, CMD); assert.deepEqual(json(f), once);
  S.disable(f); assert.deepEqual(json(f), THEIRS);
  assert.equal(S.status(f).state, 'off');
});

test('off removes only our entries, even when edited into other groups', () => {
  const f = file({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'mine' }, { type: 'command', command: CMD, async: true }] }] } });
  S.disable(f);
  assert.deepEqual(json(f), { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'mine' }] }] } });
});

test('unparsable or wrong-shaped files are refused and left byte-identical', () => {
  for (const bad of ['{ nope', '[1,2]', '{"hooks": []}', '{"hooks": {"Stop": 5}}']) {
    const f = file(bad);
    assert.throws(() => S.enable(f, CMD));
    assert.equal(fs.readFileSync(f, 'utf8'), bad);
    assert.equal(backups(f).length, 0);
  }
  assert.equal(S.status(file('{ nope')).state, 'error');
});

test('partial state (edited outside Kiln) is reported and Repair = enable', () => {
  const f = file(THEIRS); S.enable(f, CMD);
  const j = json(f); delete j.hooks.SessionEnd; fs.writeFileSync(f, JSON.stringify(j));
  assert.equal(S.status(f).state, 'partial');
  S.enable(f, CMD); assert.equal(S.status(f).state, 'on');
  assert.equal(json(f).hooks.Stop.length, 2);
});

test('disableAllHooks is surfaced; tab indentation and BOM survive', () => {
  const f = file({ disableAllHooks: true });
  assert.equal(S.enable(f, CMD).disabledAll, true);
  const g = file('\uFEFF{\n\t"a": 1\n}\n'); S.enable(g, CMD);
  assert.ok(fs.readFileSync(g, 'utf8').includes('\n\t"a": 1'));
});

test('hook-main keeps only allowlisted fields, ignores junk, always resolves', async () => {
  const ev = path.join(tmp(), 'events.jsonl');
  const payload = { hook_event_name: 'SubagentStop', session_id: 's1', agent_id: 'a1', agent_type: 'builder', cwd: 'C:\\g', transcript_path: 'C:\\t.jsonl', prompt: 'SENTINEL-PROMPT', tool_input: { command: 'SENTINEL-CMD' }, last_assistant_message: 'SENTINEL-MSG' };
  const { Readable } = await import('node:stream');
  await H.run(ev, Readable.from([JSON.stringify(payload)]));
  await H.run(ev, Readable.from(['garbage']));
  await H.run(ev, Readable.from([]));
  const text = fs.readFileSync(ev, 'utf8');
  assert.ok(!text.includes('SENTINEL'));
  const lines = text.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 1);
  assert.deepEqual(Object.keys(lines[0]).sort(), ['agent_id', 'agent_type', 'cwd', 'hook_event_name', 'session_id', 'transcript_path', 'ts'].sort());
});

test('events reader tracks working, idle, ended and subagent done; survives partial lines and truncation', () => {
  const ev = path.join(tmp(), 'events.jsonl');
  const line = (o) => JSON.stringify(o) + '\n';
  fs.writeFileSync(ev, line({ hook_event_name: 'UserPromptSubmit', session_id: 's1' }) + line({ hook_event_name: 'SubagentStop', session_id: 's1', agent_id: 'a1' }));
  const e = createEvents(ev); e.tick();
  assert.equal(e.session('s1'), 'working'); assert.ok(e.agentDone('a1'));
  fs.appendFileSync(ev, '{"hook_event_name":"Sto'); e.tick();
  assert.equal(e.session('s1'), 'working');
  fs.appendFileSync(ev, 'p","session_id":"s1"}\n'); e.tick();
  assert.equal(e.session('s1'), 'idle');
  fs.writeFileSync(ev, line({ hook_event_name: 'SessionEnd', session_id: 's1' })); e.tick();
  assert.equal(e.session('s1'), 'ended');
});
