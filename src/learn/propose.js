// Turns a retrospective agent's reply into validated proposals. The reply is data: only well-formed, new entries survive.
const MAX_LESSON = 200; const MAX_PER_AREA = 5;
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function extractJson(text) {
  const s = String(text ?? '');
  for (let i = s.indexOf('['); i !== -1; i = s.indexOf('[', i + 1)) {
    for (let j = s.lastIndexOf(']'); j > i; j = s.lastIndexOf(']', j - 1)) {
      try { const v = JSON.parse(s.slice(i, j + 1)); if (Array.isArray(v)) return v; } catch { /* try a shorter slice */ }
    }
  }
  return [];
}

// existing: [{ area, text }] of lessons already accepted, rejected or proposed. areas: allowed area names.
function parseProposals(reply, { areas, existing = [] }) {
  const seen = new Set(existing.map((l) => `${l.area}|${norm(l.text)}`));
  const per = new Map(); const out = [];
  for (const p of extractJson(reply)) {
    if (!p || typeof p !== 'object') continue;
    const area = typeof p.area === 'string' ? p.area.trim() : '';
    const text = typeof p.lesson === 'string' ? p.lesson.replace(/\s+/g, ' ').trim() : '';
    if (!areas.includes(area) || text.length < 8 || text.length > MAX_LESSON) continue;
    const kind = p.kind === 'worked' ? 'worked' : 'mistake';
    const k = `${area}|${norm(text)}`;
    if (seen.has(k) || (per.get(area) || 0) >= MAX_PER_AREA) continue;
    seen.add(k); per.set(area, (per.get(area) || 0) + 1);
    const evidence = (Array.isArray(p.evidence) ? p.evidence : []).filter((e) => typeof e === 'string').map((e) => e.slice(0, 80)).slice(0, 5);
    out.push({ area, text, kind, evidence });
  }
  return out;
}

module.exports = { parseProposals, extractJson, MAX_LESSON };
