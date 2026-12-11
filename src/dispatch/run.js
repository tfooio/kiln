// Starts Claude Code sessions for dispatched tasks. No shell is ever involved; the task goes in on stdin.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const MODELS = { haiku: 'haiku', sonnet: 'sonnet', opus: 'opus' };
// Edit mode is the user's own agent on their own machine: files, shell and every MCP server they configured.
const EDIT_TOOLS = ['Read', 'Grep', 'Glob', 'Edit', 'Write', 'Bash', 'PowerShell'];

// `mcp__<server>` allows every tool of one server; "mcp__*" is not accepted by Claude Code, so list the configured servers.
// Only servers in the user's own ~/.claude.json: a cloned project's .mcp.json is not trusted. claude.ai connectors and plugin servers are not listed either.
function mcpTools(cwd, home = os.homedir()) {
  const names = new Set();
  const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
  const cfg = read(path.join(home, '.claude.json'));
  Object.keys(cfg.mcpServers || {}).forEach((n) => names.add(n));
  const proj = Object.entries(cfg.projects || {}).find(([k]) => cwd && path.resolve(k).toLowerCase() === path.resolve(cwd).toLowerCase());
  Object.keys(proj?.[1]?.mcpServers || {}).forEach((n) => names.add(n));
  return [...names].filter((n) => /^[\w-]+$/.test(n)).map((n) => `mcp__${n}`);
}

const DEFAULT_RULES = [
  'This task was dispatched from Kiln.',
  'Do not commit, push or publish. Do not delete files outside this task.',
  'When finished, or if you are stopped, write a short handoff note to specs/<task>-handoff.md saying what is done and what is next.',
  'If a tool is refused with a Kiln usage stop, finish or revert the edit in progress, write the handoff note and stop.',
].join(' ');

function findClaude(env = process.env) {
  for (const dir of (env.PATH || env.Path || '').split(path.delimiter)) {
    if (!dir) continue;
    const f = path.join(dir, 'claude.exe');
    if (fs.existsSync(f)) return f;
  }
  const home = path.join(os.homedir(), '.local', 'bin', 'claude.exe');
  return fs.existsSync(home) ? home : null;
}

function buildArgs({ sessionId, resume = false, model = 'sonnet', mode = 'plan', rules = DEFAULT_RULES, extraTools = [] }) {
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) throw new Error('bad session id');
  if (!MODELS[model]) throw new Error('unknown model');
  if (mode !== 'plan' && mode !== 'edit') throw new Error('unknown mode');
  return ['-p', '--output-format', 'stream-json', '--verbose', '--model', MODELS[model],
    '--permission-mode', mode === 'plan' ? 'plan' : 'acceptEdits',
    ...(mode === 'edit' ? ['--allowedTools', ...EDIT_TOOLS, ...extraTools] : []),
    '--append-system-prompt', rules,
    ...(resume ? ['--resume', sessionId] : ['--session-id', sessionId])];
}

// Returns { child, done: Promise<{code, result}> }. bin/preArgs exist so tests can substitute a fake program.
function start({ bin, preArgs = [], cwd, task, ...opts }) {
  if (!bin) throw new Error('Claude Code (claude.exe) was not found. Install it or add it to PATH.');
  const child = spawn(bin, [...preArgs, ...buildArgs({ ...opts, extraTools: opts.mode === 'edit' ? mcpTools(cwd) : [] })], { cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, shell: false });
  let buf = ''; let result = null; let sessionId = null; let err = ''; let limits = null;
  const onLine = (l) => {
    try {
      const d = JSON.parse(l);
      if (d.session_id) sessionId = d.session_id;
      if (d.type === 'rate_limit_event') {
        const w = d.rate_limit_info?.unifiedWindows; const one = (x) => (x && Number.isFinite(x.utilization) && Number.isFinite(x.resetsAt) ? { used_percentage: x.utilization * 100, resets_at: x.resetsAt } : undefined);
        if (w) limits = { rate_limits: { five_hour: one(w.five_hour), seven_day: one(w.seven_day) } };
      }
      if (d.type === 'result') result = { isError: d.is_error === true, subtype: d.subtype || null, turns: d.num_turns ?? null, text: typeof d.result === 'string' ? d.result.slice(0, 20000) : null, denials: Array.isArray(d.permission_denials) ? d.permission_denials.length : 0, denied: Array.isArray(d.permission_denials) ? [...new Set(d.permission_denials.map((x) => x.tool_name).filter(Boolean))].slice(0, 5) : [] };
    } catch { /* not a JSON line */ }
  };
  child.stdout.on('data', (c) => { buf += c; const parts = buf.split('\n'); buf = parts.pop(); parts.forEach(onLine); });
  child.stderr.on('data', (c) => { if (err.length < 2000) err += c; });
  child.stdin.on('error', () => {});
  child.stdin.end(task);
  const done = new Promise((resolve) => {
    child.on('error', (e) => resolve({ code: -1, result, limits, sessionId, error: e.message }));
    child.on('close', (code) => { if (buf.trim()) onLine(buf); resolve({ code, result, limits, sessionId, error: code === 0 ? null : err.trim().slice(0, 300) || null }); });
  });
  return { child, done };
}

// Kills Kiln's own child and anything it started, by pid.
function kill(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  else child.kill('SIGKILL');
}

module.exports = { mcpTools, findClaude, buildArgs, start, kill, DEFAULT_RULES, EDIT_TOOLS, MODELS };
