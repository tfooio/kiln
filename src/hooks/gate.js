// Pure decision for the stop gate. Used by gate-cli.js on every PreToolUse and UserPromptSubmit while the cap flag exists.
const READ_ONLY = new Set(['Read', 'Grep', 'Glob', 'LS', 'NotebookRead', 'TodoWrite', 'ExitPlanMode', 'ToolSearch']);
const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit']);

const when = (flag) => (flag.resetsAt ? new Date(flag.resetsAt).toLocaleString() : 'the next reset');
const WHY = (flag) => (flag.reason === 'five' ? 'the 5-hour usage window is nearly full' : "today's usage allowance is used up");

const CHECKPOINT = 'Bring your work to a safe checkpoint now: finish or revert the edit in progress so the files are consistent, make no commits and run no destructive commands, write a short handoff note (specs/<task>-handoff.md) saying what is done and what is next, then stop and tell the user.';

function decide(payload, flag, now = Date.now()) {
  if (!flag) return { block: false };
  const ev = payload?.hook_event_name;
  if (ev === 'UserPromptSubmit') return { block: true, message: `Kiln paused new work: ${WHY(flag)}. Resets ${when(flag)}. Use Override in Kiln to continue.` };
  if (ev !== 'PreToolUse') return { block: false };
  const tool = payload.tool_name;
  if (READ_ONLY.has(tool)) return { block: false };
  const target = payload.tool_input?.file_path;
  if (WRITE_TOOLS.has(tool) && typeof target === 'string' && /handoff/i.test(target) && now < (flag.graceUntil || 0)) return { block: false };
  return { block: true, message: `Kiln usage stop: ${WHY(flag)}. ${CHECKPOINT}` };
}

module.exports = { decide, READ_ONLY };
