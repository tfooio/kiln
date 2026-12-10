const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = { capPct: 15, dayStartHour: 4, fiveStop: 95, enforce: false, notify: true };
const int = (v, lo, hi, d) => (Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : d);

function clean(o = {}) {
  return { capPct: int(o.capPct, 1, 100, DEFAULTS.capPct), dayStartHour: int(o.dayStartHour, 0, 23, DEFAULTS.dayStartHour),
    fiveStop: int(o.fiveStop, 50, 100, DEFAULTS.fiveStop), enforce: o.enforce === true, notify: o.notify !== false };
}

function createSettings(file) {
  let cur;
  try { cur = clean(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { cur = clean(); }
  return {
    get: () => cur,
    set(patch) {
      cur = clean({ ...cur, ...patch });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(cur, null, 2));
      return cur;
    },
  };
}

module.exports = { createSettings, clean, DEFAULTS };
