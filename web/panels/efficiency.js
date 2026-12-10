import { h } from '../lib/dom.js';
import { pills } from '../lib/pills.js';
import { isNum, fmtInt, fmtPct, fmtTokens, plural } from '../lib/format.js';

const firstPass = (t) => t.passed === true && (t.retries || 0) === 0;

// Pure: log rows in, numbers out. Rows without data are excluded, never counted as zero.
export function compute(tasks) {
  const accepted = tasks.filter((t) => t.passed === true);
  const priced = accepted.filter((t) => isNum(t.tokens) && t.tokens > 0);
  const flags = tasks.map(firstPass);
  let run = 0;
  const esc = tasks.map((t) => (isNum(t.escalations) ? t.escalations : 0));
  const tested = tasks.filter((t) => isNum(t.tests_total) && t.tests_total > 0 && isNum(t.tests_passed));
  return {
    tokensPerFeature: priced.length ? priced.reduce((s, t) => s + t.tokens, 0) / priced.length : null,
    tokenSeries: priced.map((t) => t.tokens),
    accepted: accepted.length,
    unpriced: accepted.length - priced.length,
    firstPassPct: tasks.length ? (100 * flags.filter(Boolean).length) / tasks.length : null,
    firstPassCount: flags.filter(Boolean).length,
    firstPassSeries: flags.map((f, i) => (run += f, (100 * run) / (i + 1))),
    escalations: esc.reduce((a, b) => a + b, 0),
    escalatedTasks: esc.filter((n) => n > 0).length,
    escSeries: esc,
    testsPassed: tested.reduce((s, t) => s + t.tests_passed, 0),
    testsTotal: tested.reduce((s, t) => s + t.tests_total, 0),
    testedTasks: tested.length,
    testSeries: tested.map((t) => (100 * t.tests_passed) / t.tests_total),
  };
}

function summary(project) {
  const t = project.tasks;
  if (!t.length) return [];
  const m = compute(t);
  return [
    {
      key: 'tokens', label: 'Tokens per accepted feature',
      num: m.tokensPerFeature, fmt: fmtTokens, series: m.tokenSeries,
      note: m.tokensPerFeature == null ? 'No accepted task has token data' :
        `${plural(m.accepted - m.unpriced, 'accepted task')}` + (m.unpriced ? ` · ${m.unpriced} without token data left out` : ''),
      help: 'Mean tokens over accepted tasks (passed = true). Tasks logged with tokens = 0 are treated as not measured and left out.',
    },
    {
      key: 'first-pass', label: 'First-pass acceptance',
      num: m.firstPassPct, fmt: fmtPct, series: m.firstPassSeries,
      note: `${m.firstPassCount} of ${plural(t.length, 'task')} passed with no retries`,
      help: 'Share of tasks that passed with retries = 0. The log has no dedicated first-pass field, so this is a proxy. The sparkline is the running rate.',
    },
    {
      key: 'escalations', label: 'Escalations', home: false,
      num: m.escalations, fmt: fmtInt, series: m.escSeries,
      note: m.escalations ? `${plural(m.escalatedTasks, 'task')} stepped up a model tier` : `None in ${plural(t.length, 'task')}`,
      help: 'Total of the escalations field: times a task moved to a stronger model or effort after a failed retry.',
    },
    {
      key: 'tests', label: 'Test pass counts', home: false,
      num: m.testedTasks ? m.testsPassed : null,
      fmt: (n) => `${fmtInt(n)}/${fmtInt(m.testsTotal)}`, series: m.testSeries,
      note: m.testedTasks ? `${m.testedTasks} of ${plural(t.length, 'task')} report test counts` :
        'No task has tests_passed / tests_total fields yet',
      help: 'Sum of tests_passed over tests_total. These optional fields are not part of the base log schema; free-text notes are never parsed.',
    },
  ];
}

function detail(project) {
  const all = project.tasks;
  const filters = {
    all: () => true,
    passed: (t) => t.passed === true,
    failed: (t) => t.passed !== true,
    retried: (t) => (t.retries || 0) > 0,
  };
  const options = [['all', 'All'], ['passed', 'Passed'], ['failed', 'Failed'], ['retried', 'Retried']]
    .map(([key, label]) => ({ key, label, count: all.filter(filters[key]).length }));
  const root = h('div', {});
  const hasTests = all.some((t) => isNum(t.tests_total));
  const num = (v, zeroIsMissing) => (isNum(v) && !(zeroIsMissing && v === 0) ? fmtInt(v) : '\u2014');

  function paint() {
    const bar = pills('efficiency', options, paint);
    const matching = all.filter(filters[bar.current]);
    const rows = matching.slice(-50).reverse();
    root.replaceChildren(bar.el, h('div', { class: 'panel' },
      h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {},
          h('th', {}, 'Task'), h('th', { class: 'r' }, 'Tokens'), h('th', { class: 'r' }, 'Retries'),
          h('th', { class: 'r' }, 'Escalations'), hasTests && h('th', { class: 'r' }, 'Tests'), h('th', {}, 'Result'))),
        h('tbody', {}, rows.map((t) => h('tr', {},
          h('td', { class: 'name', title: t.notes || null }, String(t.task ?? '')),
          h('td', { class: 'r', title: t.tokens === 0 ? 'not recorded' : null }, num(t.tokens, true)),
          h('td', { class: 'r' }, num(t.retries)),
          h('td', { class: 'r' }, num(t.escalations)),
          hasTests && h('td', { class: 'r' }, isNum(t.tests_total) ? `${t.tests_passed}/${t.tests_total}` : '\u2014'),
          h('td', { class: t.passed ? 'good' : 'bad' }, t.passed ? 'Passed' : 'Failed'))))),
      matching.length > 50 && h('p', { class: 'foot' }, `Showing the latest 50 of ${matching.length} tasks.`)));
  }
  paint();
  return root;
}

export default {
  id: 'efficiency', nav: 'Efficiency', tag: 'claude', icon: 'bars', title: 'Claude · Efficiency',
  blurb: 'How many tokens and rounds a feature takes, and how often it lands first time.',
  source: 'tasks', file: 'tasks.jsonl', summary, detail,
};
