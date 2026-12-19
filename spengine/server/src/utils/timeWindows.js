// Timezone-aware week/season boundaries. Leaderboards reset on the course's local Monday
// 00:00 and seasons on its local month start, so windows must be computed in the course's
// timezone, not the server's. Uses Intl (no external tz dependency); DST-correct because the
// offset is resolved at the boundary instant.

function partsInTz(date, timeZone) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const o = {};
  for (const p of dtf.formatToParts(date)) if (p.type !== 'literal') o[p.type] = +p.value;
  return o; // { year, month, day, hour, minute, second }
}

// Milliseconds to add to a UTC instant to get the same wall-clock reading in `timeZone`.
function tzOffsetMs(date, timeZone) {
  const p = partsInTz(date, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - date.getTime();
}

// The UTC instant of a civil wall-clock time (y,m,d 00:00) in `timeZone`.
function zonedMidnightToUtc(y, m, d, timeZone) {
  const guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  return new Date(guess - tzOffsetMs(new Date(guess), timeZone));
}

const pad = (n) => String(n).padStart(2, '0');
const civilWeekday = (y, m, d) => (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // Mon=0
function addCivilDays(y, m, d, n) {
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + n);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

// Week window containing `now`, keyed by its Monday's local date (stable, unambiguous).
export function weekWindow(now, timeZone) {
  const p = partsInTz(now, timeZone);
  const mon = addCivilDays(p.year, p.month, p.day, -civilWeekday(p.year, p.month, p.day));
  const start = zonedMidnightToUtc(mon.y, mon.m, mon.d, timeZone);
  const end = new Date(start.getTime() + 7 * 864e5);
  return { key: `${mon.y}-${pad(mon.m)}-${pad(mon.d)}`, start, end };
}

// The week immediately before the one containing `now` (what a Monday reset finalizes).
export function previousWeekWindow(now, timeZone) {
  const cur = weekWindow(now, timeZone);
  return weekWindow(new Date(cur.start.getTime() - 864e5), timeZone);
}

// Calendar-month window in the course timezone, keyed "YYYY-MM".
export function seasonWindow(now, timeZone) {
  const p = partsInTz(now, timeZone);
  const start = zonedMidnightToUtc(p.year, p.month, 1, timeZone);
  const next = p.month === 12 ? { y: p.year + 1, m: 1 } : { y: p.year, m: p.month + 1 };
  const end = zonedMidnightToUtc(next.y, next.m, 1, timeZone);
  return { key: `${p.year}-${pad(p.month)}`, start, end };
}
