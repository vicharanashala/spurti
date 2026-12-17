// Self-regulated learning momentum, recovery guidance, and weekly reflection helpers.
// Read-only over existing Spurti data — never computes or modifies SP.

const DAY_MS = 86400000;
const IST_MS = 5.5 * 3600 * 1000;
const STANDUP_MIN_PER_DAY = 60;
const STANDUP_TARGET_MIN = 3600;

const utcDay = d => {
  const x = new Date(d);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
};

const istDay = d => {
  const x = new Date(new Date(d).getTime() + IST_MS);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
};

// Monday 00:00 IST as YYYY-MM-DD, matching leaderboards.js weekKey.
export function currentWeekKey(now = new Date()) {
  const ist = new Date(now.getTime() + IST_MS);
  const dow = (ist.getUTCDay() + 6) % 7; // Mon -> 0 ... Sun -> 6
  const mon = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - dow));
  return mon.toISOString().slice(0, 10);
}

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

export function buildRecoveryActions({ standups, vibe, spa, projects }) {
  const actions = [];
  if (standups && !standups.waived && (standups.zoomMinutes || 0) < STANDUP_TARGET_MIN && (standups.streak?.current || 0) === 0) {
    actions.push('Attend the next live session to restart your standup streak.');
  }
  if (vibe && (vibe.clearedCount || 0) < (vibe.totalCourses || 0)) {
    const courseName = vibe.current?.name || 'your current ViBe course';
    actions.push(`Complete +10% in ${courseName} to push your course track forward.`);
  }
  if (spa && (spa.solved || 0) < 53) {
    actions.push('Learn and endorse 2–3 SPA problems (+5 SP each once validated).');
  }
  if (projects && (projects.prsRaised || 0) < 1) {
    actions.push('Work toward your first project PR (+500 SP after mentor review).');
  }
  if (!actions.length) {
    actions.push("Attempt today's 5-question Daily Quiz on Samagama for quick momentum.");
  }
  return actions.slice(0, 2);
}

// Classify a student into one of four SRL momentum bands:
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
  now = new Date()
} = {}) {
  const daysSinceLastSp = daysSinceLastPositiveSp(transactions, now);
  const workDays = workingDaysCount(startDate, now);

  if (!startDate || workDays < 3) {
    return {
      band: 'active',
      label: 'Active',
      reason: 'Getting started — your momentum baseline builds after day 3.',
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
      reason: 'All four journey tracks are complete — great consistency!',
      paceRatio: 100,
      daysSinceLastSp,
      actions: []
    };
  }

  // Compute average actual-vs-expected ratio across tracks that have an honest baseline.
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
  let reason = 'Steady participation — keep showing up consistently.';

  if ((daysSinceLastSp != null && daysSinceLastSp >= 14) || (paceRatio != null && paceRatio < 25) || (daysSinceLastSp == null && workDays >= 7)) {
    band = 'recovery';
    reason = daysSinceLastSp != null && daysSinceLastSp >= 14
      ? `No SP earned in the last ${daysSinceLastSp} days — start with one small step today.`
      : paceRatio != null && paceRatio < 25
        ? `Current pace is ${paceRatio}% of expected progress — a small recovery step will rebuild momentum.`
        : 'No positive SP recorded yet after your first week — pick one small track to begin.';
  } else if ((daysSinceLastSp != null && daysSinceLastSp >= 8) || (paceRatio != null && paceRatio < 50)) {
    band = 'slowing_down';
    reason = daysSinceLastSp != null && daysSinceLastSp >= 8
      ? `Last SP earned ${daysSinceLastSp} days ago — a quick session will keep you on track.`
      : `Pace has dipped to ${paceRatio}% of target — focus on one track this week.`;
  } else if ((paceRatio == null || paceRatio >= 85) && (daysSinceLastSp == null || daysSinceLastSp <= 3)) {
    band = 'excellent';
    reason = paceRatio != null
      ? `On track at ${paceRatio}% pace with recent activity — keep it going!`
      : `Active within the last ${daysSinceLastSp ?? 0} day(s) — great consistency!`;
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
    ? buildRecoveryActions({ standups, vibe, spa, projects })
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

export function validateReflectionInput(body = {}) {
  const blocker = String(body.blocker ?? '').trim();
  const nextStep = String(body.nextStep ?? '').trim();
  const confidence = Number(body.confidence ?? 3);

  if (blocker.length > 300) return { error: 'Blocker note must be 300 characters or less.' };
  if (nextStep.length > 300) return { error: 'Next step must be 300 characters or less.' };
  if (!blocker && !nextStep) return { error: 'Please write either what blocked you or one small next step.' };
  if (!Number.isInteger(confidence) || confidence < 1 || confidence > 5) {
    return { error: 'Confidence must be a whole number between 1 and 5.' };
  }
  return { blocker, nextStep, confidence };
}
