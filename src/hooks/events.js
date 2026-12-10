// Reads %APPDATA%/Kiln/events.jsonl (written by --kiln-hook) and answers: is this session/subagent working or done.
const fs = require('node:fs');

function createEvents(file) {
  let offset = 0; let carry = '';
  const sessions = new Map(); const done = new Set();
  const apply = (e) => {
    const ev = e.hook_event_name; const sid = e.session_id;
    if (ev === 'UserPromptSubmit') sessions.set(sid, 'working');
    else if (ev === 'Stop' || ev === 'SessionStart') sessions.set(sid, 'idle');
    else if (ev === 'SessionEnd') sessions.set(sid, 'ended');
    else if (ev === 'SubagentStart' && e.agent_id) { done.delete(e.agent_id); sessions.set(sid, 'working'); }
    else if (ev === 'SubagentStop' && e.agent_id) done.add(e.agent_id);
  };
  function tick() {
    let st; try { st = fs.statSync(file); } catch { return; }
    if (st.size < offset) { offset = 0; carry = ''; }
    if (st.size === offset) return;
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(st.size - offset);
      fs.readSync(fd, buf, 0, buf.length, offset);
      offset = st.size;
      const lines = (carry + buf.toString('utf8')).split('\n');
      carry = lines.pop();
      for (const l of lines) { try { apply(JSON.parse(l)); } catch { /* skip */ } }
    } finally { fs.closeSync(fd); }
  }
  return { tick, session: (id) => sessions.get(id), agentDone: (id) => done.has(id) };
}

module.exports = { createEvents };
