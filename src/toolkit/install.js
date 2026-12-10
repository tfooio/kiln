// Runs `claude plugin` and `claude mcp` for catalog or reviewed-import entries. No shell; every value is one argument.
const { spawn } = require('node:child_process');
const { findClaude } = require('../dispatch/run');
const { PLUGIN, NAME } = require('./pack');
const { installSkillPack, removeSkillPack } = require('./skillpack');

function runCli(bin, args, env, timeoutMs = 120000) {
  return new Promise((resolve) => {
    if (!bin) return resolve({ ok: false, message: 'Claude Code (claude.exe) was not found. Install and sign in to it first.' });
    const c = spawn(bin, args, { env, windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const t = setTimeout(() => { c.kill(); }, timeoutMs);
    const grab = (d) => { if (out.length < 4000) out += d; };
    c.stdout.on('data', grab); c.stderr.on('data', grab);
    c.on('error', (e) => { clearTimeout(t); resolve({ ok: false, message: e.message }); });
    c.on('close', (code) => { clearTimeout(t); resolve({ ok: code === 0, message: out.replace(/\x1b\[[0-9;]*m/g, '').trim().slice(0, 400) }); });
  });
}

function createInstaller({ bin = findClaude(), preArgs = [], env = process.env, knownMarketplaces = () => ({}), configDir, fetchImpl, extract } = {}) {
  const run = (b, args, e) => runCli(b, [...preArgs, ...args], e);
  return {
    async install(entry) {
      if (entry.kind === 'skills') return installSkillPack(entry, { configDir, fetchImpl, extract });
      if (entry.kind === 'plugin') {
        if (!PLUGIN.test(entry.plugin)) return { ok: false, message: 'Not a valid plugin id.' };
        if (!knownMarketplaces()[entry.marketplace.name]) {
          const a = await run(bin, ['plugin', 'marketplace', 'add', entry.marketplace.source], env);
          if (!a.ok) return { ok: false, message: `Could not add ${entry.marketplace.source}: ${a.message}` };
        }
        return run(bin, ['plugin', 'install', entry.plugin], env);
      }
      const m = entry.mcp;
      if (!NAME.test(m.name) || m.transport !== 'http') return { ok: false, message: 'Unsupported server entry.' };
      return run(bin, ['mcp', 'add', '--scope', 'user', '--transport', 'http', m.name, m.url], env);
    },
    async remove(entry) {
      if (entry.kind === 'skills') return removeSkillPack(entry, { configDir });
      if (entry.kind === 'plugin') return PLUGIN.test(entry.plugin) ? run(bin, ['plugin', 'uninstall', entry.plugin], env) : { ok: false, message: 'Not a valid plugin id.' };
      return NAME.test(entry.mcp.name) ? run(bin, ['mcp', 'remove', '--scope', 'user', entry.mcp.name], env) : { ok: false, message: 'Not a valid server name.' };
    },
  };
}

module.exports = { createInstaller, runCli };
