// The only data about agents that may leave this PC for a team: name, area, state, model, kind. No prompts, tasks, paths, tokens or ids.
const s = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '');
const STATES = new Set(['working', 'idle', 'done']);

function sanitize(input) {
  const list = Array.isArray(input?.agents) ? input.agents : [];
  return { agents: list.slice(0, 30).map((a) => ({ name: s(a?.name, 40) || 'Agent', area: s(a?.area, 40), status: STATES.has(a?.status) ? a.status : 'idle', model: s(a?.model, 40), kind: a?.kind === 'subagent' ? 'subagent' : 'main' })) };
}

module.exports = { sanitize };
