// Before/after view for one area: the 10 task rows before and after the first acceptance of a batch. No claim of cause.
const N = 10;
const firstPass = (r) => !Number(r.retries) && !Number(r.escalations) && r.passed !== false;
const stat = (rows) => ({ n: rows.length, firstPass: rows.length ? rows.filter(firstPass).length / rows.length : null, tokens: rows.length ? rows.reduce((a, r) => a + (Number(r.tokens) || 0), 0) / rows.length : null });

// rows must carry numeric ts; sorted oldest first here. acceptedAt: ms.
function effect(rows, acceptedAt) {
  const s = rows.filter((r) => Number.isFinite(Number(r.ts))).sort((a, b) => a.ts - b.ts);
  const before = stat(s.filter((r) => r.ts < acceptedAt).slice(-N)); const after = stat(s.filter((r) => r.ts >= acceptedAt).slice(0, N));
  return { before, after, enough: before.n >= 5 && after.n >= 5 };
}

module.exports = { effect };
