// Read-only check against the real ~/.claude/projects (never prints content). Run: node tests/real-scan.mjs [projectDir...]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createScanner } = require('../src/agents/scan.js');

const claudeDir = path.join(os.homedir(), '.claude');
const projects = process.argv.slice(2).length ? process.argv.slice(2) : [path.resolve(import.meta.dirname, '..')];
const sc = createScanner({ claudeDir, getProjects: () => projects, rediscoverMs: 0 });
const t0 = performance.now();
sc.tick();
const first = performance.now() - t0;
const t1 = performance.now();
for (let i = 0; i < 10; i++) sc.tick();
const steady = (performance.now() - t1) / 10;
const snap = sc.snapshot();
const subs = snap.filter((a) => a.kind === 'subagent');

// ground truth straight from the meta files for the same agents
let mismatches = 0, checked = 0;
const root = path.join(claudeDir, 'projects');
for (const a of subs) {
  for (const p of fs.readdirSync(root)) for (const s of safe(() => fs.readdirSync(path.join(root, p)), [])) {
    const m = path.join(root, p, s, 'subagents', a.id + '.meta.json');
    if (fs.existsSync(m)) { const fin = JSON.parse(fs.readFileSync(m, 'utf8')).finished; checked++; if (fin === true && a.status !== 'done') mismatches++; if (fin === false && a.status === 'done') mismatches++; }
  }
}
function safe(fn, d) { try { return fn(); } catch { return d; } }
const mem = process.memoryUsage().rss / 1048576;
console.log(JSON.stringify({ tracked: sc.tracked(), agentsForProject: snap.length, subagents: subs.length, working: snap.filter((a) => a.status === 'working').length, checkedAgainstMeta: checked, mismatches, firstScanMs: Math.round(first), steadyTickMs: +steady.toFixed(1), rssMB: Math.round(mem) }));
