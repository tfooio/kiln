// Stand-in for claude.exe. Writes its args and stdin to $FAKE_OUT, then acts on the task text.
import fs from 'node:fs';
const chunks = []; for await (const c of process.stdin) chunks.push(c);
const task = Buffer.concat(chunks).toString('utf8');
if (process.env.FAKE_OUT) fs.writeFileSync(process.env.FAKE_OUT, JSON.stringify({ args: process.argv.slice(2), task, cwd: process.cwd() }));
const sid = process.argv[process.argv.indexOf('--session-id') + 1] || process.argv[process.argv.indexOf('--resume') + 1];
const out = (o) => console.log(JSON.stringify({ session_id: sid, ...o }));
out({ type: 'system', subtype: 'init' });
if (task.includes('SLEEP')) await new Promise((r) => setTimeout(r, 30000));
if (task.includes('FAIL')) { console.error('boom happened'); process.exit(3); }
out({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, permission_denials: task.includes('DENY') ? [{ tool_name: 'Bash' }] : [] });
