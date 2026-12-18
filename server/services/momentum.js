// Self-regulated learning momentum and mentor early-warning helpers.
// Read-only over existing Spurti data — never computes or modifies SP.
// Feature-flagged off by default (MOMENTUM_ENABLED=1 to enable).

const DAY_MS = 86400000;
const IST_MS = 5.5 * 3600 * 1000;
const STANDUP_MIN_PER_DAY = 60;
const STANDUP_TARGET_MIN = 3600;

export const DEFAULT_SLOW_DAYS = 7;
export const DEFAULT_RECOVERY_DAYS = 14;

export function momentumConfig(env = process.env) {
  const enabled = env.MOMENTUM_ENABLED === '1';
  const rawSlow = Number(env.MOMENTUM_SLOW_DAYS);
  const rawRec = Number(env.MOMENTUM_RECOVERY_DAYS);
  const slowDays = Number.isFinite(rawSlow) && rawSlow >= 1 ? Math.floor(rawSlow) : DEFAULT_SLOW_DAYS;
  const recoveryBase = Number.isFinite(rawRec) && rawRec >= 1 ? Math.floor(rawRec) : DEFAULT_RECOVERY_DAYS;
  const recoveryDays = Math.max(slowDays, recoveryBase);
  return { enabled, slowDays, recoveryDays };
}

const utcDay = d => {
  const x = new Date(d);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
};

const istDay = d => {
  const x = new Date(new Date(d).getTime() + IST_MS);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
};

// Working days (Mon–Sat) from startDate through today (inclusive).
export function workingDaysCount(startDate, now = new Date()) {
  if (!startDate) return 0;
  const from = utcDay(startDate);
  const to = istDay(now);
  if (Number.isNaN(from.getTime()) || from > to) return 0;
  let count = 0;
  for (let d = new Date(from); d <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() !== 0) count += 1;
  }
  return count;
}

// Days since the student's most recent positive SP event.
// Ignores the joining 'initial' grant when other positive activity exists, so
// only real participation counts; falls back to 'initial' for brand-new joiners.
export function daysSinceLastPositiveSp(transactions = [], now = new Date()) {
  const positive = (transactions || []).filter(t => (Number(t?.appliedDelta) || 0) > 0 && t?.dateTime);
  if (!positive.length) return null;
  const earned = positive.filter(t => t.category !== 'initial');
  const pool = earned.length ? earned : positive;
  let latestMs = -Infinity;
  for (const t of pool) {
    const ms = new Date(t.dateTime).getTime();
    if (!Number.isNaN(ms) && ms > latestMs) latestMs = ms;
  }
  if (!Number.isFinite(latestMs)) return null;
  return Math.max(0, Math.floor((now.getTime() - latestMs) / DAY_MS));
}

function trackExpectedPct(startDate, targetDate, now) {
  if (!startDate || !targetDate) return null;
  const from = utcDay(startDate).getTime();
  const to = utcDay(targetDate).getTime();
  const today = istDay(now).getTime();
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from) return null;
  return Math.max(0, Math.min(100, ((today - from) / (to - from)) * 100));
}

// Concrete next small steps drawn only from open, non-waived tracks.
export function buildNextSteps({ standups, vibe, spa, projects }) {
  const actions = [];
  if (standups && !standups.waived && (standups.zoomMinutes || 0) < STANDUP_TARGET_MIN && (standups.streak?.current || 0) === 0) {
    actions.push('Join the next live session to build your attendance streak.');
  }
  if (vibe && (vibe.clearedCount || 0) < (vibe.totalCourses || 0)) {
    const courseName = vibe.current?.name || 'your current ViBe course';
    actions.push(`Complete +10% in ${courseName} to move your course track forward.`);
  }
  if (spa && (spa.solved || 0) < 53) {
    actions.push('Learn and endorse 2–3 SPA problems (+5 SP each once validated).');
  }
  if (projects && (projects.prsRaised || 0) < 1) {
    actions.push('Work toward your first project PR (+500 SP after mentor review).');
  }
  if (!actions.length) {
    actions.push("Attempt today's 5-question Daily Quiz on Samagama.");
  }
  return actions.slice(0, 2);
}

// Classify a student into one of four mentor-side momentum bands:
//   excellent | active | slowing_down | recovery
export function computeMomentum({
  startDate,
  endDate = null,
  standups = null,
  vibe = null,
  spa = null,
  projects = null,
  goals = null,
  transactions = [],
  slowDays = DEFAULT_SLOW_DAYS,
  recoveryDays = DEFAULT_RECOVERY_DAYS,
  now = new Date()
} = {}) {
  const daysSinceLastSp = daysSinceLastPositiveSp(transactions, now);
  const workDays = workingDaysCount(startDate, now);

  if (!startDate || workDays < 3) {
    return {
      band: 'active',
      label: 'Active',
      reason: 'Getting started — baseline builds after day 3.',
      paceRatio: null,
      daysSinceLastSp,
      actions: []
    };
  }

  const standupDone = Boolean(standups?.waived || (standups?.zoomMinutes || 0) >= STANDUP_TARGET_MIN);
  const vibeDone = vibe ? (vibe.clearedCount >= (vibe.totalCourses || 0)) : false;
  const spaDone = spa ? (spa.solved >= 53) : false;
  const projectDone = projects ? (projects.prsRaised >= 1) : false;

  if (standupDone && vibeDone && spaDone && projectDone) {
    return {
      band: 'excellent',
      label: 'Excellent',
      reason: 'All four journey tracks are complete.',
      paceRatio: 100,
      daysSinceLastSp,
      actions: []
    };
  }

  // Average actual-vs-expected ratio across tracks that have an honest baseline.
  const ratios = [];
  if (standups && !standups.waived && (standups.zoomMinutes || 0) < STANDUP_TARGET_MIN) {
    const expStandup = Math.min(100, (workDays * STANDUP_MIN_PER_DAY / STANDUP_TARGET_MIN) * 100);
    const actStandup = Math.min(100, ((standups.zoomMinutes || 0) / STANDUP_TARGET_MIN) * 100);
    if (expStandup > 0) ratios.push(Math.min(150, (actStandup / expStandup) * 100));
  }

  const otherTracks = [
    ['vibe', goals?.vibe?.progressPct],
    ['spa', goals?.spa?.progressPct],
    ['project', goals?.project?.progressPct]
  ];
  for (const [key, actualPct] of otherTracks) {
    const g = goals?.[key];
    if (g?.status === 'achieved' || actualPct == null) continue;
    const target = g?.hasTarget ? g.targetDate : endDate;
    const exp = trackExpectedPct(startDate, target, now);
    if (exp != null && exp > 0) {
      ratios.push(Math.min(150, (Number(actualPct) / exp) * 100));
    }
  }

  const paceRatio = ratios.length
    ? Math.round(ratios.reduce((sum, r) => sum + r, 0) / ratios.length)
    : null;

  let band = 'active';
  let reason = 'Steady participation.';

  if ((daysSinceLastSp != null && daysSinceLastSp >= recoveryDays) || (paceRatio != null && paceRatio < 25) || (daysSinceLastSp == null && workDays >= slowDays)) {
    band = 'recovery';
    reason = daysSinceLastSp != null && daysSinceLastSp >= recoveryDays
      ? `No SP earned in the last ${daysSinceLastSp} days.`
      : paceRatio != null && paceRatio < 25
        ? `Current pace is ${paceRatio}% of expected progress.`
        : 'No positive SP recorded yet after the first week.';
  } else if ((daysSinceLastSp != null && daysSinceLastSp >= slowDays) || (paceRatio != null && paceRatio < 50)) {
    band = 'slowing_down';
    reason = daysSinceLastSp != null && daysSinceLastSp >= slowDays
      ? `Last SP earned ${daysSinceLastSp} days ago.`
      : `Pace is ${paceRatio}% of expected progress.`;
  } else if ((paceRatio == null || paceRatio >= 85) && (daysSinceLastSp == null || daysSinceLastSp <= 3)) {
    band = 'excellent';
    reason = paceRatio != null
      ? `On track at ${paceRatio}% pace with recent activity.`
      : `Active within the last ${daysSinceLastSp ?? 0} day(s).`;
  } else if (daysSinceLastSp != null) {
    reason = `Active ${daysSinceLastSp === 0 ? 'today' : `${daysSinceLastSp} day(s) ago`}${paceRatio != null ? ` · ${paceRatio}% pace` : ''}.`;
  }

  const BAND_LABELS = {
    excellent: 'Excellent',
    active: 'Active',
    slowing_down: 'Slowing Down',
    recovery: 'Needs Recovery'
  };

  const actions = (band === 'slowing_down' || band === 'recovery')
    ? buildNextSteps({ standups, vibe, spa, projects })
    : [];

  return {
    band,
    label: BAND_LABELS[band],
    reason,
    paceRatio,
    daysSinceLastSp,
    actions
  };
}

// Student-safe view: exposes only constructive next small step(s), deliberately
// omitting internal band names ("Recovery", "Slowing Down").
export function studentNextStep(momentum) {
  if (!momentum || !Array.isArray(momentum.actions) || !momentum.actions.length) return null;
  return { actions: momentum.actions };
}
