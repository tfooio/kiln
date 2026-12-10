export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const fmtInt = (n) => Math.round(n).toLocaleString();
export const fmtPct = (n) => `${Math.round(n)}%`;
export const fmtTokens = (n) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}k` : String(Math.round(n));
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
