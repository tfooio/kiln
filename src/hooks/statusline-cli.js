// Entry for `ELECTRON_RUN_AS_NODE=1 Kiln.exe statusline-cli.js`. Records the rate limits, then runs the user's own status line unchanged.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { readingFrom, append } = require('../usage/log');

const base = process.env.KILN_DATA_DIR || path.join(process.env.APPDATA || '', 'Kiln');

function original() {
  try { const s = JSON.parse(fs.readFileSync(path.join(base, 'statusline-original.json'), 'utf8')).statusLine; return s && typeof s.command === 'string' ? s.command : null; } catch { return null; }
}

function runOriginal(command, input) {
  return new Promise((resolve) => {
    const bash = process.env.KILN_SHELL || 'bash';
    const done = (() => { let d = false; return () => { if (!d) { d = true; resolve(); } }; })();
    const timer = setTimeout(done, 2500);
    const go = (cmd, args, opts) => {
      const c = spawn(cmd, args, { stdio: ['pipe', 'inherit', 'ignore'], windowsHide: true, ...opts });
      c.on('error', (e) => { if (e.code === 'ENOENT' && cmd === bash) go(command, [], { shell: true }); else done(); });
      c.on('close', () => { clearTimeout(timer); done(); });
      c.stdin.on('error', () => {});
      c.stdin.end(input);
      timer.unref();
    };
    go(bash, ['-c', command], {});
  });
}

async function main() {
  const chunks = []; let size = 0;
  await new Promise((r) => {
    const t = setTimeout(r, 1500);
    process.stdin.on('data', (c) => { size += c.length; if (size < 512 * 1024) chunks.push(c); });
    process.stdin.on('end', () => { clearTimeout(t); r(); });
    process.stdin.on('error', r);
  });
  const input = Buffer.concat(chunks);
  try { const reading = readingFrom(JSON.parse(input.toString('utf8'))); if (reading) append(path.join(base, 'usage.jsonl'), reading); } catch { /* never break the status line */ }
  const cmd = original();
  if (cmd) await runOriginal(cmd, input);
}
main().then(() => process.exit(0), () => process.exit(0));
