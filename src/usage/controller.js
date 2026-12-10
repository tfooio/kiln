// Decides, after each new reading, which notifications to raise and whether the stop flag should exist.
const fs = require('node:fs');
const path = require('node:path');
const { compute } = require('./allowance');

const GRACE_MS = 10 * 60 * 1000;
const LEVELS = [0.5, 0.8, 1];

function createController({ dir, settings, readings, notify, now = Date.now }) {
  const stateFile = path.join(dir, 'cap-state.json');
  const flagFile = path.join(dir, 'cap.flag');
  let st = { notified: {}, overrideDay: null };
  try { st = { ...st, ...JSON.parse(fs.readFileSync(stateFile, 'utf8')) }; } catch { /* first run */ }
  let last = { allowance: { hasData: false }, capped: false };

  const save = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(st)); };
  const once = (key, fn) => {
    if (st.notified[key]) return;
    st.notified[key] = now();
    for (const k of Object.keys(st.notified)) if (now() - st.notified[k] > 3 * 24 * 3600 * 1000) delete st.notified[k]; // forget old days
    fn();
  };
  const clearFlag = () => { try { fs.rmSync(flagFile); } catch { /* none */ } };

  function tick() {
    const s = settings();
    const a = compute(readings(), { now: now(), dayStartHour: s.dayStartHour, capPct: s.capPct });
    const overridden = a.hasData && st.overrideDay === a.boundary;
    let reason = null;
    if (a.hasData) {
      if (s.notify) {
        if (a.ratio !== undefined) for (const lv of LEVELS) if (a.ratio >= lv) once(`d:${a.boundary}:${lv}`, () => notify('Kiln usage', lv >= 1 ? `Daily allowance reached (${s.capPct}% of the weekly limit).` : `${Math.round(lv * 100)}% of today's allowance used.`));
        if (a.five && a.five.pct >= 90) once(`f:${a.five.resetsAt}`, () => notify('Kiln usage', `5-hour window is ${Math.round(a.five.pct)}% used.`));
      }
      if (a.ratio !== undefined && a.ratio >= 1) reason = 'day';
      else if (a.five && a.five.pct >= s.fiveStop) reason = 'five';
    }
    const capped = Boolean(s.enforce && reason && !overridden);
    if (capped) {
      let prev = null; try { prev = JSON.parse(fs.readFileSync(flagFile, 'utf8')); } catch { /* new flag */ }
      if (!prev || prev.reason !== reason) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(flagFile, JSON.stringify({ reason, ts: now(), graceUntil: now() + GRACE_MS, resetsAt: reason === 'five' ? a.five.resetsAt : a.boundary + 24 * 3600 * 1000 }));
        once(`flag:${reason}:${reason === 'five' ? a.five.resetsAt : a.boundary}`, () => s.notify && notify('Kiln stopped your agents', 'They will stop at a safe checkpoint. Use Override in Kiln to continue.'));
      }
    } else clearFlag();
    last = { allowance: a, capped, reason: capped ? reason : null, overridden };
    save();
    return last;
  }

  return {
    tick,
    state: () => last,
    override() { if (last.allowance.hasData) { st.overrideDay = last.allowance.boundary; save(); } clearFlag(); return tick(); },
  };
}

module.exports = { createController, GRACE_MS };
