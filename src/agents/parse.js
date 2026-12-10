// Turns Claude Code transcript lines into agent facts. It reads an allowlist of fields and returns
// nothing else: transcripts also hold prompt text, account and organization ids, which must never leave here.
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : undefined);

// One transcript line -> allowlisted record, or null for lines that carry nothing we use.
function parseLine(line) {
  let d;
  try { d = JSON.parse(line); } catch { return null; }
  if (!d || typeof d !== 'object') return null;
  const rec = { ts: str(d.timestamp, 40), cwd: str(d.cwd), sessionId: str(d.sessionId, 80), agentId: str(d.agentId, 80), sidechain: d.isSidechain === true };
  if (d.type === 'ai-title') { rec.title = str(d.aiTitle, 120); return rec.title ? rec : null; }
  if (d.type !== 'assistant' || !d.message || typeof d.message !== 'object') return rec.cwd || rec.ts ? rec : null;
  const m = d.message;
  rec.msgId = str(m.id, 80);
  rec.model = str(m.model, 80);
  const u = m.usage;
  if (u && typeof u === 'object') {
    rec.usage = { input: num(u.input_tokens), output: num(u.output_tokens), cacheCreate: num(u.cache_creation_input_tokens), cacheRead: num(u.cache_read_input_tokens) };
  }
  if (Array.isArray(m.content)) {
    rec.files = m.content
      .filter((b) => b && b.type === 'tool_use' && EDIT_TOOLS.has(b.name) && b.input && typeof b.input.file_path === 'string')
      .map((b) => b.input.file_path.slice(0, 500));
  }
  return rec;
}

function emptyState() {
  return { cwd: null, sessionId: null, agentId: null, sidechain: false, first: null, last: null, model: null, title: null, usage: new Map(), files: new Map(), seq: 0 };
}

// Folds records into one agent's state. Usage is kept per message id (last write wins) so a message
// that appears on several lines is counted once.
function fold(state, rec) {
  if (!rec) return state;
  state.cwd ??= rec.cwd ?? null;
  state.sessionId ??= rec.sessionId ?? null;
  state.agentId ??= rec.agentId ?? null;
  if (rec.sidechain) state.sidechain = true;
  if (rec.ts) { state.first ??= rec.ts; state.last = rec.ts; }
  if (rec.title) state.title = rec.title;
  if (rec.model && rec.model !== '<synthetic>') state.model = rec.model;
  if (rec.usage) state.usage.set(rec.msgId || `anon-${state.usage.size}`, rec.usage);
  for (const f of rec.files || []) {
    const prev = state.files.get(f);
    state.files.set(f, { count: (prev?.count || 0) + 1, seq: ++state.seq });
  }
  return state;
}

function totals(state) {
  const t = { input: 0, output: 0, cacheCreate: 0, cacheRead: 0 };
  for (const u of state.usage.values()) { t.input += u.input; t.output += u.output; t.cacheCreate += u.cacheCreate; t.cacheRead += u.cacheRead; }
  return t;
}

// Parses a text chunk of complete lines.
function foldText(state, text) {
  for (const line of text.split('\n')) if (line.trim()) fold(state, parseLine(line));
  return state;
}

module.exports = { parseLine, emptyState, fold, foldText, totals };
