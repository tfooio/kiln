// Pure maths for the daily allowance: how much of the weekly limit was used since the day boundary, against a cap.
const WEEK = 7 * 24 * 3600 * 1000;
const STALE_MS = 30 * 60 * 1000;

// Most recent local time at `hour`:00 that is not after `now`. Built from calendar fields so 23 and 25 hour days work.
function dayBoundary(now, hour) {
  const d = new Date(now);
  let b = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, 0, 0, 0);
  if (b.getTime() > now) b = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, hour, 0, 0, 0);
  return b.getTime();
}

function compute(readings, { now, dayStartHour = 4, capPct = 15 }) {
  const latest = [...readings].reverse().find((r) => r.week || r.five) || null;
  if (!latest) return { hasData: false, capPct };
  const boundary = dayBoundary(now, dayStartHour);
  const lastWeek = [...readings].reverse().find((r) => r.week);
  const out = { hasData: true, capPct, boundary, stale: now - latest.ts > STALE_MS, updatedAt: latest.ts };

  const five = latest.five;
  out.five = five && !(five.resets && five.resets * 1000 <= now) ? { pct: five.pct, resetsAt: five.resets ? five.resets * 1000 : null } : null;
  out.fiveExpired = Boolean(five && five.resets && five.resets * 1000 <= now);

  if (lastWeek && !(lastWeek.week.resets && lastWeek.week.resets * 1000 <= now)) {
    const w = lastWeek.week;
    const weekResets = w.resets ? w.resets * 1000 : null;
    const sameWeek = (r) => r.week && (!weekResets || !r.week.resets || r.week.resets * 1000 === weekResets);
    const before = [...readings].reverse().find((r) => r.ts <= boundary && sameWeek(r));
    const weekStart = weekResets ? weekResets - WEEK : null;
    let baseline; let partial = false;
    if (before) baseline = before.week.pct;
    else if (weekStart !== null && weekStart > boundary) baseline = 0; // the week itself began after today's boundary
    else { const first = readings.find((r) => r.ts > boundary && sameWeek(r)); baseline = first ? first.week.pct : w.pct; partial = true; }
    const used = Math.max(0, w.pct - baseline);
    out.week = { pct: w.pct, resetsAt: weekResets };
    out.used = used;
    out.ratio = capPct > 0 ? used / capPct : 0;
    out.partial = partial;
    out.pace = weekResets ? Math.min(1, Math.max(0, 1 - (weekResets - now) / WEEK)) * 100 : null;
  } else out.week = null;
  return out;
}

module.exports = { compute, dayBoundary, STALE_MS, WEEK };
