// Edits Claude Code's user settings file. Only entries carrying one of Kiln's markers are ever added or removed.
const fs = require('node:fs');
const path = require('node:path');

const MARK = '--kiln-hook';
const GATE_MARK = '--kiln-gate';
const STATUS_MARK = '--kiln-statusline';
const EVENTS = ['SessionStart', 'SessionEnd', 'SubagentStart', 'SubagentStop', 'UserPromptSubmit', 'Stop'];
const GATE_EVENTS = ['PreToolUse', 'UserPromptSubmit'];
const isArr = Array.isArray;

function read(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { exists: false, text: '', json: {} }; return { error: `cannot read: ${e.code || e.message}` }; }
  if (!text.trim()) return { exists: true, text, json: {} };
  try {
    const json = JSON.parse(text.replace(/^﻿/, ''));
    if (!json || typeof json !== 'object' || isArr(json)) return { error: 'settings file is not a JSON object' };
    return { exists: true, text, json };
  } catch (e) { return { error: `settings file is not valid JSON (${e.message})` }; }
}

function write(file, original, json) {
  const indent = /^\t/m.test(original) ? '\t' : 2;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let backup = null;
  if (original) { backup = `${file}.kiln-backup-${new Date().toISOString().replace(/[:.]/g, '-')}`; fs.writeFileSync(backup, original); }
  const tmp = `${file}.${process.pid}.kiln-tmp`;
  fs.writeFileSync(tmp, JSON.stringify(json, null, indent) + '\n');
  fs.renameSync(tmp, file);
  return backup;
}

// A hooks editor for one marker and one event list. Tracking hooks and gate hooks are two instances of this.
function hooksEditor({ mark, events, hook }) {
  const isOurs = (h) => h && typeof h.command === 'string' && h.command.includes(mark);

  function strip(json) {
    const hooks = json.hooks;
    if (!hooks || typeof hooks !== 'object' || isArr(hooks)) return;
    for (const ev of Object.keys(hooks)) {
      if (!isArr(hooks[ev])) continue;
      hooks[ev] = hooks[ev]
        .map((g) => (g && isArr(g.hooks) ? { ...g, hooks: g.hooks.filter((h) => !isOurs(h)) } : g))
        .filter((g) => !(g && isArr(g.hooks) && g.hooks.length === 0));
      if (hooks[ev].length === 0) delete hooks[ev];
    }
    if (Object.keys(hooks).length === 0) delete json.hooks;
  }
  function state(json) {
    const hooks = json.hooks && typeof json.hooks === 'object' ? json.hooks : {};
    const has = (ev) => isArr(hooks[ev]) && hooks[ev].some((g) => g && isArr(g.hooks) && g.hooks.some(isOurs));
    const n = events.filter(has).length;
    return n === 0 ? 'off' : n === events.length ? 'on' : 'partial';
  }
  return {
    events,
    status(file) {
      const r = read(file);
      if (r.error) return { state: 'error', error: r.error, file };
      return { state: state(r.json), disabledAll: r.json.disableAllHooks === true, file };
    },
    enable(file, command) {
      const r = read(file);
      if (r.error) throw new Error(r.error);
      const json = r.json;
      strip(json);
      if (json.hooks === undefined) json.hooks = {};
      if (typeof json.hooks !== 'object' || isArr(json.hooks)) throw new Error('"hooks" in the settings file is not an object');
      for (const ev of events) {
        if (json.hooks[ev] !== undefined && !isArr(json.hooks[ev])) throw new Error(`"hooks.${ev}" is not a list`);
        json.hooks[ev] = [...(json.hooks[ev] || []), { hooks: [{ type: 'command', command, ...hook }] }];
      }
      return { backup: write(file, r.text, json), disabledAll: json.disableAllHooks === true };
    },
    disable(file) {
      const r = read(file);
      if (r.error) throw new Error(r.error);
      if (state(r.json) === 'off') return { backup: null };
      strip(r.json);
      return { backup: write(file, r.text, r.json) };
    },
  };
}

const tracking = hooksEditor({ mark: MARK, events: EVENTS, hook: { async: true, timeout: 5 } });
const gate = hooksEditor({ mark: GATE_MARK, events: GATE_EVENTS, hook: { timeout: 10 } });

// Status line: Kiln becomes the statusLine command and remembers the original so it can be restored exactly.
const statusOurs = (sl) => sl && typeof sl === 'object' && typeof sl.command === 'string' && sl.command.includes(STATUS_MARK);

const statusLine = {
  status(file, originalFile) {
    const r = read(file);
    if (r.error) return { state: 'error', error: r.error, file };
    if (statusOurs(r.json.statusLine)) return { state: 'on', file };
    return { state: fs.existsSync(originalFile) ? 'changed' : 'off', file, hasOwn: Boolean(r.json.statusLine) };
  },
  enable(file, originalFile, command) {
    const r = read(file);
    if (r.error) throw new Error(r.error);
    if (statusOurs(r.json.statusLine)) return { backup: null };
    const original = r.json.statusLine;
    if (original !== undefined && (typeof original !== 'object' || original === null || isArr(original))) throw new Error('"statusLine" in the settings file has an unexpected shape');
    fs.mkdirSync(path.dirname(originalFile), { recursive: true });
    fs.writeFileSync(originalFile, JSON.stringify({ statusLine: original ?? null }, null, 2));
    r.json.statusLine = { ...(original || {}), type: 'command', command };
    return { backup: write(file, r.text, r.json) };
  },
  disable(file, originalFile) {
    const r = read(file);
    if (r.error) throw new Error(r.error);
    if (!statusOurs(r.json.statusLine)) {
      try { fs.rmSync(originalFile); } catch { /* already gone */ }
      return { backup: null, left: 'Your status line was changed outside Kiln, so it was not touched.' };
    }
    let original = null;
    try { original = JSON.parse(fs.readFileSync(originalFile, 'utf8')).statusLine; } catch { /* treated as none */ }
    if (original) r.json.statusLine = original; else delete r.json.statusLine;
    const backup = write(file, r.text, r.json);
    try { fs.rmSync(originalFile); } catch { /* ignore */ }
    return { backup };
  },
};

module.exports = {
  MARK, GATE_MARK, STATUS_MARK, EVENTS, GATE_EVENTS, hooksEditor,
  status: tracking.status, enable: tracking.enable, disable: tracking.disable,
  gate, statusLine,
};
