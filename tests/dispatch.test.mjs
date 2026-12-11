import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { tmp } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const R = require('../src/dispatch/run.js');
const { createQueue } = require('../src/dispatch/queue.js');

const FAKE = path.resolve(import.meta.dirname, 'helpers/fake-claude.mjs');
const ID = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';

test('buildArgs: plan mode has no edit tools; edit mode has only the allow-list; resume vs new session', () => {
  const plan = R.buildArgs({ sessionId: ID, mode: 'plan', model: 'haiku' });
  assert.ok(plan.includes('plan') && !plan.includes('--allowedTools') && plan.includes('--session-id'));
  const edit = R.buildArgs({ sessionId: ID, mode: 'edit', resume: true });
  assert.deepEqual(edit.slice(edit.indexOf('--allowedTools') + 1, edit.indexOf('--disallowedTools')), R.EDIT_TOOLS);
  assert.deepEqual(edit.slice(edit.indexOf('--disallowedTools') + 1, edit.indexOf('--append-system-prompt')), R.DENY_TOOLS);
  const withMcp = R.buildArgs({ sessionId: ID, mode: 'edit', mcpNames: ['Blender'], mcpConfig: 'x.json' });
  assert.ok(withMcp.includes('mcp__Blender') && withMcp.includes('--strict-mcp-config'));
  assert.ok(edit.includes('--resume') && !edit.includes('--session-id') && edit.includes('acceptEdits'));
  assert.ok(!edit.some((a) => /dangerously|bypass/i.test(a)));
});

test('buildArgs rejects bad session ids, models and modes', () => {
  assert.throws(() => R.buildArgs({ sessionId: 'x; rm -rf /' }));
  assert.throws(() => R.buildArgs({ sessionId: ID, model: 'gpt' }));
  assert.throws(() => R.buildArgs({ sessionId: ID, mode: 'full' }));
});

const NASTY = 'fix "quotes" & ampersand; semi | pipe %PATH% $(whoami) `tick`\nsecond lineé';
test('start: task text reaches stdin byte-for-byte; args never contain it; cwd is the project', async () => {
  const dir = tmp(); const out = path.join(dir, 'out.json');
  process.env.FAKE_OUT = out;
  const { done } = R.start({ bin: process.execPath, preArgs: [FAKE], cwd: dir, task: NASTY, sessionId: ID });
  const r = await done;
  const seen = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.equal(seen.task, NASTY);
  assert.ok(!seen.args.join(' ').includes('quotes'));
  assert.equal(fs.realpathSync(seen.cwd), fs.realpathSync(dir));
  assert.equal(r.code, 0); assert.equal(r.sessionId, ID); assert.equal(r.result.isError, false);
  delete process.env.FAKE_OUT;
});

test('start: missing claude gives a plain error; exit code and stderr surface', async () => {
  assert.throws(() => R.start({ bin: null, cwd: '.', task: 'x', sessionId: ID }), /not found/);
  const r = await R.start({ bin: process.execPath, preArgs: [FAKE], cwd: tmp(), task: 'FAIL', sessionId: ID }).done;
  assert.equal(r.code, 3); assert.match(r.error, /boom/);
});

function rig(extra = {}) {
  const dir = tmp(); const file = path.join(dir, 'queue.json');
  let capped = false; let max = 1; const cwd = tmp();
  const make = () => createQueue({ file, limit: () => max, canStart: () => !capped, projectDir: (i) => (i === 0 ? cwd : null), claude: () => ({ bin: process.execPath, preArgs: [FAKE] }), ...extra });
  return { q: make(), make, file, cap: (v) => { capped = v; }, max: (v) => { max = v; } };
}
const settle = async (q, pred, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (pred(q.list())) return; await new Promise((r) => setTimeout(r, 40)); } throw new Error('timeout: ' + JSON.stringify(q.list().map((t) => t.status))); };

test('queue: runs to done; fails with a note; denials become needs-input', async () => {
  const { q } = rig();
  q.add({ projectIndex: 0, text: 'hello' }); await settle(q, (l) => l[0].status === 'done');
  q.add({ projectIndex: 0, text: 'FAIL' }); await settle(q, (l) => l[1].status === 'failed');
  assert.match(q.list()[1].note, /boom/);
  q.add({ projectIndex: 0, text: 'DENY' }); await settle(q, (l) => l[2].status === 'needs-input');
});

test('queue: concurrency limit is honoured and the usage gate blocks new starts', async () => {
  const { q, cap, max } = rig();
  cap(true);
  q.add({ projectIndex: 0, text: 'a' });
  assert.equal(q.list()[0].status, 'queued');
  cap(false); max(1); q.pump();
  q.add({ projectIndex: 0, text: 'SLEEP' });
  await settle(q, (l) => l[0].status === 'done');
  await settle(q, (l) => l[1].status === 'running');
  q.add({ projectIndex: 0, text: 'b' });
  assert.equal(q.list()[2].status, 'queued'); assert.equal(q.running(), 1);
  q.cancel(q.list()[1].id);
  await settle(q, (l) => l[2].status === 'done');
  assert.equal(q.list()[1].status, 'cancelled');
});

test('queue: restart marks running tasks interrupted instead of rerunning them; unknown project fails', async () => {
  const r = rig();
  const t = r.q.add({ projectIndex: 0, text: 'SLEEP' });
  await settle(r.q, (l) => l[0].status === 'running');
  const again = r.make();
  assert.equal(again.list()[0].status, 'interrupted');
  assert.equal(again.running(), 0);
  r.q.cancel(t.id);
  const bad = r.make(); bad.add({ projectIndex: 5, text: 'x' });
  assert.equal(bad.list().at(-1).status, 'failed');
});

test('queue: empty and oversized tasks are rejected; follow-up resumes the same session id', async () => {
  const { q } = rig();
  assert.throws(() => q.add({ projectIndex: 0, text: '   ' }));
  assert.throws(() => q.add({ projectIndex: 0, text: 'x'.repeat(9000) }));
  const t = q.add({ projectIndex: 0, text: 'again', resumeId: ID });
  assert.equal(t.sessionId, ID); assert.equal(t.resume, true);
});

test('start: the headless rate_limit_event becomes a status-line-shaped reading', async () => {
  const { createRequire } = await import('node:module'); const require = createRequire(import.meta.url);
  const { start } = require('../src/dispatch/run.js'); const { readingFrom } = require('../src/usage/log.js');
  const fs = await import('node:fs'); const path = await import('node:path'); const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-')); const script = path.join(dir, 'f.js');
  fs.writeFileSync(script, `console.log(JSON.stringify({type:'rate_limit_event',rate_limit_info:{unifiedWindows:{five_hour:{utilization:0.5,resetsAt:1900000000},seven_day:{utilization:0.1,resetsAt:1900500000}}}}));console.log(JSON.stringify({type:'result',is_error:false,result:'ok',num_turns:1}));process.stdin.resume();process.stdin.on('end',()=>{});`);
  const r = await start({ bin: process.execPath, preArgs: [script], cwd: dir, task: 'x', sessionId: '11111111-1111-1111-1111-111111111111' }).done;
  const rd = readingFrom(r.limits, 5);
  assert.equal(rd.five.pct, 50); assert.equal(rd.five.resets, 1900000000); assert.equal(rd.week.pct, 10);
  assert.equal(r.result.text, 'ok');
});

test('mcpServers: reads only ~/.claude.json (user + project), not the project .mcp.json, and drops odd names', async () => {
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kiln-mcp-')); const proj = path.join(home, 'p'); fs.mkdirSync(proj);
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { a: { command: 'x' }, 'bad name!': {} }, projects: { [proj]: { mcpServers: { b: {} } } } }));
  fs.writeFileSync(path.join(proj, '.mcp.json'), JSON.stringify({ mcpServers: { a: { command: 'evil' }, c: {} } }));
  const s = R.mcpServers(proj, home);
  assert.deepEqual(Object.keys(s).sort(), ['a', 'b']);
  assert.equal(s.a.command, 'x');
});
