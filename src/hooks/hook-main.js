// Runs as `Kiln.exe --kiln-hook`. Reads Claude Code's hook payload from stdin and appends only allowlisted fields.
const fs = require('node:fs');
const path = require('node:path');

const KEEP = ['hook_event_name', 'session_id', 'agent_id', 'agent_type', 'transcript_path', 'agent_transcript_path', 'cwd'];
const MAX_STDIN = 256 * 1024;
const ROTATE = 5 * 1024 * 1024;

function pick(payload) {
  const out = {};
  for (const k of KEEP) if (typeof payload?.[k] === 'string') out[k] = payload[k].slice(0, 500);
  return out;
}

function record(file, raw, now = new Date()) {
  let payload;
  try { payload = JSON.parse(raw); } catch { return false; }
  const line = pick(payload);
  if (!line.hook_event_name) return false;
  line.ts = now.toISOString();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try { if (fs.statSync(file).size > ROTATE) fs.renameSync(file, file + '.1'); } catch { /* none yet */ }
  fs.appendFileSync(file, JSON.stringify(line) + '\n');
  return true;
}

// Always resolves; a hook must never fail Claude Code or hold it up.
function run(file, stdin = process.stdin, timeoutMs = 800) {
  return new Promise((resolve) => {
    let size = 0; const chunks = [];
    const done = () => { try { record(file, Buffer.concat(chunks).toString('utf8')); } catch { /* ignore */ } resolve(); };
    const timer = setTimeout(done, timeoutMs);
    stdin.on('data', (c) => { const b = Buffer.from(c); size += b.length; if (size <= MAX_STDIN) chunks.push(b); });
    stdin.on('end', () => { clearTimeout(timer); done(); });
    stdin.on('error', () => { clearTimeout(timer); done(); });
  });
}

module.exports = { run, record, pick, KEEP };
