// Synthetic Claude Code transcripts. Sentinels prove nothing but the allowlist ever leaves the parser.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SENTINELS = ['SENTINEL-PROMPT-TEXT', 'acct-0000-SENTINEL', 'org-0000-SENTINEL', 'SENTINEL-TOOL-RESULT'];

export const tmp = (p = 'kiln-t-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
const iso = (ms) => new Date(ms).toISOString();

export function assistant({ ts, cwd, sessionId, agentId, sidechain = false, msgId, model = 'claude-sonnet-5-5', usage, files = [] }) {
  return JSON.stringify({
    type: 'assistant', timestamp: iso(ts), cwd, sessionId, ...(agentId ? { agentId } : {}), isSidechain: sidechain,
    accountUuid: SENTINELS[1], organizationUuid: SENTINELS[2],
    message: { id: msgId, model, usage: { input_tokens: usage?.[0] ?? 10, output_tokens: usage?.[1] ?? 5, cache_creation_input_tokens: usage?.[2] ?? 0, cache_read_input_tokens: usage?.[3] ?? 0 },
      content: [{ type: 'text', text: SENTINELS[0] }, ...files.map((f) => ({ type: 'tool_use', name: 'Edit', input: { file_path: f, old_string: SENTINELS[0] } })), { type: 'tool_use', name: 'Bash', input: { command: SENTINELS[0] } }] },
  });
}
export const user = ({ ts, cwd, sessionId }) => JSON.stringify({ type: 'user', timestamp: iso(ts), cwd, sessionId, message: { role: 'user', content: SENTINELS[0] }, toolUseResult: SENTINELS[3] });
export const title = (t) => JSON.stringify({ type: 'ai-title', aiTitle: t });

// Builds <claude>/projects/<proj>/<session>.jsonl and subagent files; returns paths.
export function makeClaudeDir() {
  const claude = tmp('kiln-claude-');
  const proj = path.join(claude, 'projects', 'proj-a');
  fs.mkdirSync(proj, { recursive: true });
  return {
    claude, proj,
    write(rel, lines) { const f = path.join(proj, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, lines.join('\n') + '\n'); return f; },
    append(rel, text) { fs.appendFileSync(path.join(proj, rel), text); },
    meta(rel, obj) { fs.writeFileSync(path.join(proj, rel), JSON.stringify(obj)); },
  };
}
