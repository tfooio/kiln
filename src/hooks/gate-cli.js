// `ELECTRON_RUN_AS_NODE=1 Kiln.exe gate-cli.js`. Exit 2 blocks with the message on stderr; any problem lets Claude Code continue.
const fs = require('node:fs');
const path = require('node:path');
const { decide } = require('./gate');

const base = process.env.KILN_DATA_DIR || path.join(process.env.APPDATA || '', 'Kiln');
let flag = null;
try { flag = JSON.parse(fs.readFileSync(path.join(base, 'cap.flag'), 'utf8')); } catch { process.exit(0); }

const chunks = [];
const t = setTimeout(() => process.exit(0), 1500);
process.stdin.on('data', (c) => chunks.push(c));
process.stdin.on('error', () => process.exit(0));
process.stdin.on('end', () => {
  clearTimeout(t);
  let d = { block: false };
  try { d = decide(JSON.parse(Buffer.concat(chunks).toString('utf8')), flag); } catch { /* fail open */ }
  if (d.block) { process.stderr.write(d.message + '\n'); process.exit(2); }
  process.exit(0);
});
