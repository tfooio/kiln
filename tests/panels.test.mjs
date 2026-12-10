import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compute as eff } from '../web/panels/efficiency.js';
import { compute as ast } from '../web/panels/assets.js';

const rows = (f) => readFileSync(new URL(`../examples/sample/logs/${f}`, import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

// empty input must not produce NaN or fake zeros
const none = eff([]);
assert.equal(none.tokensPerFeature, null);
assert.equal(none.firstPassPct, null);

// zero tokens are "not measured": left out of the mean, counted separately
const m = eff([
  { passed: true, tokens: 100, retries: 0 },
  { passed: true, tokens: 0, retries: 1 },
  { passed: false, tokens: 900, retries: 0, escalations: 2 },
]);
assert.equal(m.tokensPerFeature, 100);
assert.equal(m.unpriced, 1);
assert.equal(m.firstPassCount, 1);
assert.equal(m.escalations, 2);
assert.equal(m.testedTasks, 0);

const s = eff(rows('tasks.jsonl'));
assert.equal(s.accepted, 13);
assert.equal(s.unpriced, 2);
assert.equal(s.escalations, 4);
assert.ok(s.testedTasks > 0 && s.testsPassed <= s.testsTotal);
assert.equal(s.firstPassSeries.length, 14);

const a = ast(rows('asset-experiments.jsonl'));
assert.equal(a.models[0].model, 'image-model-a');
assert.ok(a.rating > 0);
assert.deepEqual(ast([]).models, []);
assert.equal(ast([{ model: 'x' }]).rating, null);
console.log('panels ok');
