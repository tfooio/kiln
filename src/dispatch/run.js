// Starts Claude Code sessions for dispatched tasks. No shell is ever involved; the task goes in on stdin.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const MODELS = { haiku: 'haiku', sonnet: 'sonnet', opus: 'opus' };
// Edit mode is the user's own agent on their own machine: files, shell and every MCP server they configured.
const EDIT_TOOLS = ['Read', 'Grep', 'Glob', 'Edit', 'Write', 'Bash', 'PowerShell'];

// The user's own servers from ~/.claude.json (user level, plus this project's entry). A cloned project's .mcp.json is never read.
function mcpServers(cwd, home = os.homedir()) {
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(path.join(home, '.claude.json'), 'utf8')); } catch { /* none configured */ }
  const proj = Object.entries(cfg.projects || {}).find(([k]) => cwd && path.resolve(k).toLowerCase() === path.resolve(cwd).toLowerCase());
  const all = { ...(cfg.mcpServers || {}), ...(proj?.[1]?.mcpServers || {}) };
  return Object.fromEntries(Object.entries(all).filter(([n]) => /^[\w-]+$/.test(n)));
}

// Enforce "no commit, push or publish" with deny rules instead of trusting the prompt.
const DENY_TOOLS = ['Bash(git push:*)', 'Bash(git commit:*)', 'Bash(gh release:*)', 'Bash(gh pr:*)', 'PowerShell(git push:*)', 'PowerShell(git commit:*)', 'PowerShell(gh release:*)', 'PowerShell(gh pr:*)'];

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

function buildArgs({ sessionId, resume = false, model = 'sonnet', mode = 'plan', rules = DEFAULT_RULES, mcpNames = [], mcpConfig = null }) {
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) throw new Error('bad session id');
  if (!MODELS[model]) throw new Error('unknown model');
  if (mode !== 'plan' && mode !== 'edit') throw new Error('unknown mode');
  return ['-p', '--output-format', 'stream-json', '--verbose', '--model', MODELS[model],
    '--permission-mode', mode === 'plan' ? 'plan' : 'acceptEdits',
    ...(mode === 'edit' ? ['--allowedTools', ...EDIT_TOOLS, ...mcpNames.map((n) => `mcp__${n}`), '--disallowedTools', ...DENY_TOOLS] : []),
    ...(mcpConfig ? ['--mcp-config', mcpConfig, '--strict-mcp-config'] : []),
    '--append-system-prompt', rules,
    ...(resume ? ['--resume', sessionId] : ['--session-id', sessionId])];
}

// Returns { child, done: Promise<{code, result}> }. bin/preArgs exist so tests can substitute a fake program.
function start({ bin, preArgs = [], cwd, task, ...opts }) {
  if (!bin) throw new Error('Claude Code (claude.exe) was not found. Install it or add it to PATH.');
  let mcpFile = null; let mcpNames = [];
  if (opts.mode === 'edit') {
    const servers = mcpServers(cwd); mcpNames = Object.keys(servers);
    // The config can hold tokens, so it goes in a temp file (not argv) and is removed when the run ends.
    mcpFile = path.join(os.tmpdir(), `kiln-mcp-${process.pid}-${Date.now()}.json`);
    fs.writeFileSync(mcpFile, JSON.stringify({ mcpServers: servers }), { mode: 0o600 });
  }
  const dropFile = () => { if (mcpFile) try { fs.unlinkSync(mcpFile); } catch { /* already gone */ } };
  let child;
  try { child = spawn(bin, [...preArgs, ...buildArgs({ ...opts, mcpNames, mcpConfig: mcpFile })], { cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, shell: false }); } catch (e) { dropFile(); throw e; }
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
    child.on('error', (e) => { dropFile(); resolve({ code: -1, result, limits, sessionId, error: e.message }); });
    child.on('close', (code) => { dropFile(); if (buf.trim()) onLine(buf); resolve({ code, result, limits, sessionId, error: code === 0 ? null : err.trim().slice(0, 300) || null }); });
  });
  return { child, done };
}

// Kills Kiln's own child and anything it started, by pid.
function kill(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  else child.kill('SIGKILL');
}

module.exports = { mcpServers, DENY_TOOLS, findClaude, buildArgs, start, kill, DEFAULT_RULES, EDIT_TOOLS, MODELS };
