// "My Journey" — the unified phase-by-phase progress + SP view (16 July cohort).
// Four phases: (1) Standups = Zoom attendance + Spandan polls, (2) ViBe = 3 courses,
// (3) SPA = Matrix Mystics 53 problems, (4) Projects = PRs.
//
// SP attribution per phase:
//   - Standups: ALREADY awarded (attendance + poll SPTransactions) — we just aggregate.
//   - ViBe:     net SP from settled commitments (+ the weekly floor) — from the ViBe module.
//   - SPA:      ALREADY awarded by the pipeline rubric (category 'spa') — we aggregate;
//               progress comes from the rubric's spaprogresses summary.
//   - Projects: progress from the Samagama act_pull_requests / act_pr_reviews mirrors;
//               SP rule still TBD (sp = 0 until decided).
import AttendanceRecord from '../models/AttendanceRecord.js';
import PollRecord from '../models/PollRecord.js';
import SPTransaction from '../models/SPTransaction.js';
import Commitment from '../models/Commitment.js';
import JourneyPlan from '../models/JourneyPlan.js';
import Student from '../models/Student.js';
import SpaProgress from '../models/SpaProgress.js';
import StandupWaiver from '../models/StandupWaiver.js';
import { ActPullRequest, ActPrReview } from '../models/ActMirrors.js';
import { buildVibeState, isVibeEligible } from './vibe.js';
import { streakFor } from './streak.js';
import { computeMomentum, momentumConfig, studentNextStep } from './momentum.js';

// Count distinct GitHub PR links in the free-text submission field; a submission
// with no parseable link still counts as 1 (the form requires real PR work).
export function countPrLinks(text) {
  if (!text) return 0;
  const m = String(text).match(/github\.com\/[^\s,]+\/pull\/\d+/gi);
  return m ? new Set(m.map(s => s.toLowerCase())).size : 1;
}

export const SPA_TOTAL = 53;
export const STANDUP_MINUTES_TARGET = 3600;   // cumulative Zoom minutes (~120 min/week)

export async function buildJourneyState(student) {
  const email = student.email;

  // --- Phase 1: Standups (attendance + Spandan polls) — existing SP, aggregated ---
  const [att, polls, txns, waiver] = await Promise.all([
    AttendanceRecord.find({ email }).lean(),
    PollRecord.find({ email }).lean(),
    SPTransaction.find({ email }).lean(),
    StandupWaiver.findOne({ email }).lean()
  ]);
  const spByCat = cats => txns
    .filter(t => cats.includes(t.category))
    .reduce((a, t) => a + (t.appliedDelta || 0), 0);
  const standups = {
    zoomMinutes: att.reduce((a, r) => a + (r.attendedMinutes || 0), 0),
    sessionsAttended: att.filter(r => (r.attendedMinutes || 0) > 0).length,
    pollSessions: polls.length,
    pollsAttempted: polls.reduce((a, p) => a + (p.attemptedQuestions || 0), 0),
    pollsTotal: polls.reduce((a, p) => a + (p.totalQuestions || 0), 0),
    spAttendance: spByCat(['attendance']),
    spPolls: spByCat(['poll'])
  };
  standups.sp = standups.spAttendance + standups.spPolls;
  standups.streak = await streakFor(att);
  // Stand-ups closed 28 Nov 2026; the remaining minutes were waived (minutes stay real).
  standups.waived = !!waiver && standups.zoomMinutes < STANDUP_MINUTES_TARGET;
  standups.waivedFrom = standups.waived ? waiver.waivedFrom : null;

  // --- Phase 2: ViBe (3 courses) — summarise the commitment module ---
  const v = await buildVibeState(student);
  const settled = await Commitment.find({ email, type: 'vibe', status: { $in: ['won', 'lost'] } }).lean();
  // Pre-16-July students never had the ViBe Onboarding course — show them AI + MERN only.
  const ladder = isVibeEligible(student) ? v.ladder : v.ladder.filter(l => l.key !== 'onboarding');
  const vibe = {
    ladder,
    current: v.current,
    clearedCount: ladder.filter(l => l.cleared).length,
    totalCourses: ladder.length,
    activeCommitment: v.active
      ? { course: v.active.course, goalPct: v.active.goalPct, deadline: v.active.deadline }
      : null,
    settledCount: settled.length,
    sp: settled.reduce((a, b) => a + (b.resultDelta || 0), 0)  // net SP from settled commitments
  };

  // --- Phase 3: SPA — live from the rubric's spaprogresses summary (same source
  // as the SPA Points tab); SP = what the rubric actually credited in the ledger ---
  const spaProg = await SpaProgress.findOne({ email }).lean();
  const spa = {
    solved: Math.min(spaProg?.learnValidated || 0, SPA_TOTAL),
    total: SPA_TOTAL,
    taught: spaProg?.teachValidated || 0,
    sp: spByCat(['spa']),
    pending: false
  };

  // --- Phase 4: Projects — live from the Samagama PR-submission mirror.
  // SP = +500 on mentor-completed review, scored by the rubric (category 'project'). ---
  const [prSub, prRev] = await Promise.all([
    ActPullRequest.findOne({ email }).lean(),
    ActPrReview.findOne({ email }).lean()
  ]);
  const projects = {
    submitted: !!prSub,
    prsRaised: prSub ? countPrLinks(prSub.branchOrPrLinks) : 0,
    reviewStatus: prRev?.reviewStatus || null,
    sp: spByCat(['project']),
    pending: false
  };

  const plan = await JourneyPlan.findOne({ email }).lean();

  // Per-phase goal status + pace toward the student's target date. All four phases
  // now have live progress (ViBe from the API mirror, SPA from the rubric summary,
  // Projects from the Samagama PR-submission mirror).
  const vibeOverall = Math.round(vibe.ladder.reduce((a, l) => a + l.pct, 0) / (vibe.ladder.length || 1));
  const goals = {
    standup: standups.waived
      ? waivedGoal(standups.zoomMinutes, STANDUP_MINUTES_TARGET)
      : phaseGoal({ targetDate: plan?.standupBy, current: standups.zoomMinutes, target: STANDUP_MINUTES_TARGET, unit: 'min', daysPerWeek: STANDUP_DAYS_PER_WEEK }),
    vibe: phaseGoal({ targetDate: plan?.vibeBy, current: vibeOverall, target: 100, unit: '%' }),
    spa: phaseGoal({ targetDate: plan?.spaBy, current: spa.solved, target: SPA_TOTAL, unit: 'solved' }),
    project: phaseGoal({ targetDate: plan?.projectBy, current: projects.prsRaised, target: 1, unit: 'PR' })
  };
  // Attach realistic date bounds so a target can't be set too soon (superficial) or
  // too far out (delayed). Standups is pace-capped at ~60 min per working day.
  const endDate = student.internshipEndDate || null;
  for (const [key, g] of Object.entries(goals)) Object.assign(g, goalBounds(key, g, endDate));
  const momCfg = momentumConfig();
  const nextStep = momCfg.enabled
    ? studentNextStep(computeMomentum({
        startDate: student.internshipStartDate,
        endDate,
        standups,
        vibe,
        spa,
        projects,
        goals,
        transactions: txns,
        slowDays: momCfg.slowDays,
        recoveryDays: momCfg.recoveryDays
      }))
    : null;

  return {
    eligible: true,
    name: student.name,
    totalSp: student.totalSp || 0,
    plan: {
      standupBy: plan?.standupBy || null,
      vibeBy: plan?.vibeBy || null,
      spaBy: plan?.spaBy || null,
      projectBy: plan?.projectBy || null
    },
    goals,
    ...(nextStep ? { nextStep } : {}),
    phaseSp: { standups: standups.sp, vibe: vibe.sp, spa: spa.sp, projects: projects.sp },
    standups, vibe, spa, projects
  };
}

const DAY_MS = 86400000;
const IST_MS = 5.5 * 3600 * 1000;
const startOfToday = () => {
  const ist = new Date(Date.now() + IST_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - IST_MS);
};
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
// IST date-only string (yyyy-mm-dd) — matches how <input type="date"> works and
// avoids UTC/local off-by-one between the picker min/max and server validation.
const ymd = d => { const x = new Date(new Date(d).getTime() + IST_MS); return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}-${String(x.getUTCDate()).padStart(2, '0')}`; };
export const STANDUP_MIN_PER_DAY = 60;      // one 60-min standup per working day
export const STANDUP_DAYS_PER_WEEK = 6;     // 6 working days per week

// Realistic [minDate, maxDate] for a goal. Standups are pace-capped (can't beat
// 60 min/working-day over 6 working days/week); other phases just need a small buffer
// so it isn't "tomorrow". Upper bound = internship end if known, else 60 days past min.
function goalBounds(key, goal, endDate) {
  const today = startOfToday();
  let minDate;
  if (key === 'standup' && goal.remaining > 0) {
    const workDays = Math.ceil(goal.remaining / STANDUP_MIN_PER_DAY);
    minDate = addDays(today, Math.ceil((workDays * 7) / STANDUP_DAYS_PER_WEEK));   // working → calendar days
  } else {
    minDate = addDays(today, key === 'project' ? 3 : 7);
  }
  const end = endDate ? new Date(endDate) : null;
  const maxDate = end && end.getTime() > minDate.getTime() ? end : addDays(minDate, 60);
  return { minDate: ymd(minDate), maxDate: ymd(maxDate), paceHint: key === 'standup' ? '≈60 min per working day' : null };
}

// Goal status + pace for one phase. `current`/`target` are in `unit` (e.g. min, %).
// none | active | achieved | missed. pending = progress data not available yet.
function phaseGoal({ targetDate, current = null, target = null, unit = '%', pending = false, daysPerWeek = null }) {
  const t = targetDate ? new Date(targetDate) : null;
  const today = startOfToday();
  const known = !pending && current != null && target != null;
  const complete = known && current >= target;
  let status = 'none';
  // Already at/over target -> 'achieved' even if no target date was ever set, so
  // the client hides the goal-setting UI (can't set a goal on a done phase).
  if (complete) status = 'achieved';
  else if (t) status = t.getTime() < today.getTime() ? 'missed' : 'active';
  const daysLeft = t ? Math.max(0, Math.round((t.getTime() - today.getTime()) / DAY_MS)) : null;
  const progressPct = known ? Math.min(100, Math.round((current / target) * 100)) : null;
  const remaining = known ? Math.max(0, target - current) : null;
  // Pace to stay on track. For a phase with working days (standups), pace is per
  // WORKING day over the working days left; otherwise per calendar day.
  let perDay = null, perDayUnit = 'day';
  if (status === 'active' && remaining != null && daysLeft > 0) {
    if (daysPerWeek) {
      const workDaysLeft = Math.max(1, Math.round((daysLeft * daysPerWeek) / 7));
      perDay = Math.ceil(remaining / workDaysLeft);
      perDayUnit = 'working day';
    } else {
      perDay = Math.ceil(remaining / daysLeft);
    }
  }
  return {
    targetDate: t, hasTarget: !!t, status, unit,
    current: known ? current : null, target: known ? target : null,
    progressPct, remaining, remainingPct: progressPct == null ? null : Math.max(0, 100 - progressPct),
    daysLeft, perDay, perDayUnit, pending: !!pending
  };
}

// A waived phase counts as done: status 'achieved' so no goal can be set, progress
// 100% for the rings, while `current` keeps the real minutes for display.
function waivedGoal(current, target) {
  return {
    targetDate: null, hasTarget: false, status: 'achieved', waived: true, unit: 'min',
    current, target, progressPct: 100, remaining: 0, remainingPct: 0,
    daysLeft: null, perDay: null, perDayUnit: 'day', pending: false
  };
}

// Upsert the plan dates — but LOCK a phase once its target is set and still in the
// future (a commitment device: no moving the goalpost). A phase only becomes settable
// again when its date has passed (missed). Only fields present in `incoming` are touched.
export async function saveJourneyPlan(email, incoming = {}) {
  const existing = await JourneyPlan.findOne({ email }).lean();
  const today = startOfToday();
  // Can't set a standup goal once the 3600-min target is already met (achieved).
  let minutes = null, waived = false;
  if (incoming.standupBy) {
    const [att, waiver] = await Promise.all([
      AttendanceRecord.find({ email }).lean(),
      StandupWaiver.findOne({ email }).lean()
    ]);
    minutes = att.reduce((a, r) => a + (r.attendedMinutes || 0), 0);
    waived = !!waiver;
  }
  const standupDone = waived || (minutes != null && minutes >= STANDUP_MINUTES_TARGET);
  const set = {};
  for (const f of ['standupBy', 'vibeBy', 'spaBy', 'projectBy']) {
    const cur = existing?.[f] ? new Date(existing[f]) : null;
    const locked = cur && cur.getTime() >= today.getTime();   // active future target → locked
    if (locked) continue;
    if (f === 'standupBy' && standupDone) continue;           // already achieved → not settable
    if (Object.prototype.hasOwnProperty.call(incoming, f)) set[f] = incoming[f] ? new Date(incoming[f]) : null;
  }
  // Snapshot the remaining work at set time (see JourneyPlan.atSet). Written only
  // when a date is actually being SET (not cleared), once per lock cycle.
  const now = new Date();
  if (set.standupBy) {
    set['atSet.standup'] = { remainingMin: Math.max(0, STANDUP_MINUTES_TARGET - (minutes ?? 0)), at: now };
  }
  if (set.vibeBy) {
    const student = await Student.findOne({ email }).lean();
    if (student) {
      const v = await buildVibeState(student);
      const ladder = isVibeEligible(student) ? v.ladder : v.ladder.filter(l => l.key !== 'onboarding');
      const pct = Math.round(ladder.reduce((a, l) => a + (l.pct || 0), 0) / (ladder.length || 1));
      set['atSet.vibe'] = { remainingPct: Math.max(0, 100 - pct), at: now };
    }
  }
  if (set.spaBy) {
    const prog = await SpaProgress.findOne({ email }).lean();
    const solved = Math.min(prog?.learnValidated || 0, SPA_TOTAL);
    set['atSet.spa'] = { remainingCount: Math.max(0, SPA_TOTAL - solved), at: now };
  }
  if (set.projectBy) {
    const prSub = await ActPullRequest.findOne({ email }).lean();
    set['atSet.project'] = { prsRaised: prSub ? countPrLinks(prSub.branchOrPrLinks) : 0, at: now };
  }
  if (Object.keys(set).length) await JourneyPlan.updateOne({ email }, { $set: set }, { upsert: true });
}
