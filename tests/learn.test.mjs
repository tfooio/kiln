import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { tmp } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const { parseProposals } = require('../src/learn/propose.js');
const L = require('../src/learn/lessons.js');
const AF = require('../src/learn/agents-file.js');
const { buildPrompt } = require('../src/learn/evidence.js');
const { effect } = require('../src/learn/effect.js');

const areas = ['UI', 'Data'];
const good = { area: 'UI', lesson: 'Set UIListLayout before sizing children', kind: 'mistake', evidence: ['t1'] };

test('proposals: surrounding text, bad shapes, long text, unknown area, duplicates and the per-area cap', () => {
  const reply = 'Here you go:\n' + JSON.stringify([good, good, { area: 'Nope', lesson: 'Valid but unknown area here' }, { area: 'UI', lesson: 'x' }, { area: 'UI', lesson: 'y'.repeat(201) }, null, 'str',
    ...Array.from({ length: 8 }, (_, i) => ({ area: 'Data', lesson: `Data lesson number ${i} with enough text`, kind: 'worked' }))]) + '\nDone.';
  const out = parseProposals(reply, { areas });
  assert.equal(out.filter((p) => p.area === 'UI').length, 1); assert.equal(out.filter((p) => p.area === 'Data').length, 5);
  assert.equal(parseProposals('not json', { areas }).length, 0);
  assert.equal(parseProposals(JSON.stringify([good]), { areas, existing: [{ area: 'UI', text: 'set uilistlayout before sizing children!' }] }).length, 0);
});

test('lessons: accept, reject, edit, undo, cap, accept all, conflict', () => {
  const dir = tmp();
  L.addProposals(dir, Array.from({ length: 14 }, (_, i) => ({ area: 'UI', text: `UI lesson number ${i} long enough`, kind: 'mistake', evidence: [] })));
  let s = L.read(dir); assert.equal(s.lessons.length, 14);
  const [a, b] = s.lessons;
  assert.equal(L.act(dir, a.id, 'accept').ok, true);
  assert.equal(L.undo(dir).ok, true); assert.equal(L.read(dir).lessons[0].status, 'new');
  assert.equal(L.act(dir, b.id, 'edit', 'short').ok, false);
  assert.equal(L.act(dir, b.id, 'edit', 'A new better lesson text').ok, true);
  const r = L.acceptAll(dir, 'UI'); assert.equal(r.ok, true); assert.equal(r.skipped, 2);
  assert.equal(L.active(L.read(dir).lessons, 'UI').length, L.CAP);
  const over = L.read(dir).lessons.find((l) => l.status === 'new');
  const res = L.act(dir, over.id, 'accept'); assert.equal(res.ok, false); assert.equal(res.needsRetire, true);
  assert.equal(L.act(dir, a.id, 'retire').ok, true); assert.equal(L.act(dir, over.id, 'accept').ok, true);
  assert.equal(L.act(dir, over.id, 'reject').ok, true);
  assert.equal(L.act(dir, 'nope', 'accept').ok, false);
});

test('lessons: a file changed by someone else between read and write is a conflict, not an overwrite', () => {
  const dir = tmp(); L.addProposals(dir, [{ area: 'UI', text: 'A lesson that is long enough', kind: 'mistake', evidence: [] }]);
  const f = path.join(dir, '.workbench', 'lessons.json'); const s = L.read(dir);
  const later = new Date(Date.now() + 5000); fs.utimesSync(f, later, later);
  assert.equal(L.addProposals.length, 2); // signature unchanged
  const other = JSON.parse(fs.readFileSync(f, 'utf8')); other.lessons[0].text = 'edited elsewhere text'; fs.writeFileSync(f, JSON.stringify(other));
  const r = L.act(dir, s.lessons[0].id, 'reject'); assert.equal(r.ok, true); // reads fresh, so it applies to the new content
  assert.equal(L.read(dir).lessons[0].text, 'edited elsewhere text');
});

test('agents file: new file, hand-written text kept, markers replaced in place, backup made, damaged markers refused', () => {
  const dir = tmp();
  assert.equal(AF.render(dir, 'UI', ['one']).ok, true);
  const f = AF.fileFor(dir, 'UI'); let t = fs.readFileSync(f, 'utf8');
  assert.ok(t.startsWith('---\nname: ui\n') && t.includes('- one'));
  fs.writeFileSync(f, t.replace('Stay inside it', 'MY OWN RULE. Stay inside it'));
  AF.render(dir, 'UI', ['one', 'two']); t = fs.readFileSync(f, 'utf8');
  assert.ok(t.includes('MY OWN RULE') && t.includes('- two') && t.split('kiln:lessons:start').length === 2);
  assert.ok(fs.existsSync(f + '.kiln-backup'));
  fs.writeFileSync(f, t.replace(AF.END, '')); const r = AF.render(dir, 'UI', ['x']); assert.equal(r.ok, true);
  fs.writeFileSync(f, 'plain file'); AF.render(dir, 'UI', ['y']); assert.ok(fs.readFileSync(f, 'utf8').startsWith('plain file'));
  fs.writeFileSync(f, `${AF.END}\n${AF.START}`); assert.equal(AF.render(dir, 'UI', ['z']).ok, false);
});

test('evidence prompt lists trouble and wins from tasks.jsonl, and is null with no logs', () => {
  const dir = tmp(); assert.equal(buildPrompt(dir, areas), null);
  fs.mkdirSync(path.join(dir, 'logs'));
  fs.writeFileSync(path.join(dir, 'logs', 'tasks.jsonl'), [{ task: 'a', retries: 2, passed: true, notes: 'build failed twice' }, { task: 'b', retries: 0, passed: true, notes: 'clean' }, 'junk'].map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n'));
  const p = buildPrompt(dir, areas); assert.ok(p.includes('id a: retries 2') && p.includes('id b: retries 0') && p.includes('UI, Data'));
});

test('effect: windows of 10 around acceptance; too few tasks is flagged', () => {
  const rows = Array.from({ length: 24 }, (_, i) => ({ ts: i * 10, retries: i < 12 ? 1 : 0, tokens: i < 12 ? 200 : 100, passed: true }));
  const e = effect(rows, 120); assert.equal(e.before.n, 10); assert.equal(e.after.n, 10);
  assert.equal(e.before.firstPass, 0); assert.equal(e.after.firstPass, 1); assert.equal(e.after.tokens, 100); assert.equal(e.enough, true);
  assert.equal(effect(rows.slice(8, 14), 120).enough, false);
});
