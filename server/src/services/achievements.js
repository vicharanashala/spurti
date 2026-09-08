import { Achievement } from '../models/Achievement.js';
import { Membership } from '../models/Membership.js';
import { Goal } from '../models/Goal.js';
import { GenericCompletion } from '../models/GenericCompletion.js';
import { FaqRecord } from '../models/FaqRecord.js';
import { Milestone } from '../models/Milestone.js';
import { SpTransaction } from '../models/SpTransaction.js';
import { spLevel } from '../utils/spLevel.js';
import { weekWindow } from '../utils/timeWindows.js';
import { emitBadgeEarned } from '../realtime/io.js';
import mongoose from 'mongoose';

// ---------------------------------------------------------------------------
// Built-in milestone categories. Achievements are earned automatically the
// moment a student crosses a threshold — never bought or sold (Spurti's way).
// ---------------------------------------------------------------------------

const CATEGORIES = [
  {
    key: 'level',
    label: 'Levels',
    icon: '🏅',
    current: (s) => s.level,
    steps: [
      { value: 5, icon: '🏅', title: 'Level 5', detail: 'Reached Level 5 (500+ SP)' },
      { value: 10, icon: '🏅', title: 'Level 10', detail: 'Reached Level 10 (1,000+ SP)' },
      { value: 15, icon: '🏅', title: 'Level 15', detail: 'Reached Level 15 (1,500+ SP)' },
      { value: 20, icon: '🏅', title: 'Level 20', detail: 'Reached Level 20 (2,000+ SP)' },
      { value: 25, icon: '🏅', title: 'Level 25', detail: 'Reached Level 25 (2,500+ SP)' },
    ],
  },
  {
    key: 'sp',
    label: 'Spurti Points',
    icon: '💰',
    current: (s) => s.highestSp,
    steps: [
      { value: 100, icon: '🥉', title: 'SP Starter', detail: 'Earned 100 lifetime SP' },
      { value: 500, icon: '💎', title: 'SP Hunter', detail: 'Earned 500 lifetime SP' },
      { value: 1000, icon: '🏆', title: 'SP Master', detail: 'Earned 1,000 lifetime SP' },
      { value: 1500, icon: '🎖️', title: 'Legend', detail: 'Crossed 1,500 SP' },
    ],
  },
  {
    key: 'activities',
    label: 'Activities',
    icon: '📋',
    current: (s) => s.activitiesCompleted,
    steps: [
      { value: 1, icon: '🌱', title: 'First Steps', detail: 'Completed your first activity' },
      { value: 5, icon: '📚', title: 'Activity Explorer', detail: 'Completed 5 activities' },
      { value: 10, icon: '🏆', title: 'Activity Master', detail: 'Completed 10 activities' },
      { value: 25, icon: '🚀', title: 'Activity Legend', detail: 'Completed 25 activities' },
    ],
  },
  {
    key: 'goals',
    label: 'Goals',
    icon: '⭐',
    current: (s) => s.goalsAchieved,
    steps: [
      { value: 1, icon: '⭐', title: 'Goal Setter', detail: 'Achieved your first goal' },
      { value: 3, icon: '🔄', title: 'Consistent Learner', detail: 'Achieved 3 goals' },
      { value: 5, icon: '🔥', title: 'Goal Crusher', detail: 'Achieved 5 goals' },
      { value: 10, icon: '🌟', title: 'Goal Champion', detail: 'Achieved 10 goals' },
    ],
  },
  {
    key: 'faq',
    label: 'FAQ Contributions',
    icon: '❓',
    current: (s) => s.faqContributions,
    steps: [
      { value: 1, icon: '💬', title: 'First Post', detail: 'Made your first FAQ contribution' },
      { value: 3, icon: '🗣️', title: 'Voice Heard', detail: 'Contributed 3 times to FAQs' },
      { value: 5, icon: '📚', title: 'FAQ Contributor', detail: 'Contributed 5 times to FAQs' },
      { value: 10, icon: '🎓', title: 'FAQ Expert', detail: 'Contributed 10 times to FAQs' },
      { value: 20, icon: '🏛️', title: 'Knowledge Pillar', detail: 'Contributed 20 times to FAQs' },
    ],
  },
{
    key: 'faqAccepted',
    label: 'Accepted Answers',
    icon: '�o.',
    current: (s) => s.faqAcceptedAnswers,
    steps: [
      { value: 1, icon: '�o.', title: 'Answer Verified', detail: 'Had an answer accepted' },
      { value: 3, icon: 'dYOY', title: 'Trusted Helper', detail: '3 answers accepted' },
      { value: 5, icon: 'dY?.', title: 'Knowledge Champion', detail: '5 answers accepted' },
      { value: 10, icon: 'dY``', title: 'FAQ Legend', detail: '10 answers accepted' },
    ],
  },
  {
    key: 'streak',
    label: 'Streak',
    icon: '🔥',
    current: (s) => s.streak,
    steps: [
      { value: 7, icon: '🔥', title: '7-Day Streak', detail: 'Earned SP on 7 consecutive days' },
      { value: 14, icon: '🔥', title: '2-Week Streak', detail: 'Earned SP on 14 consecutive days' },
      { value: 30, icon: '🔥', title: 'Monthly Streak', detail: 'Earned SP on 30 consecutive days' },
    ],
  },
];

// Leaderboard-driven champion crowns: rank #1 earns them automatically.
// `source` filters which subsystem's SP counts (null = every source).
const CHAMPION_CATEGORIES = [
  { key: 'champion:sp', label: 'SP Champions', icon: '👑', source: null },
  { key: 'champion:attendance', label: 'Attendance Champions', icon: '🗓️', source: 'attendance' },
  { key: 'champion:poll', label: 'Poll Champions', icon: '📊', source: 'spandan' },
  { key: 'champion:faq', label: 'FAQ Champions', icon: '❓', source: 'faq' },
];

// Map a milestone triggerType to the matching stat getter.
const TRIGGER_METRICS = {
  sp: (s) => s.highestSp,
  activities: (s) => s.activitiesCompleted,
  goals: (s) => s.goalsAchieved,
  level: (s) => s.level,
  faqPosts: (s) => s.faqContributions,
  faqAccepted: (s) => s.faqAcceptedAnswers,
};

// Gather the stats needed to evaluate all milestones.
async function gatherStats(courseId, userId, courseTimezone = 'Asia/Kolkata') {
  const membership = await Membership.findOne({ courseId, userId, status: 'active' })
    .select('cachedSpBalance highestSpEver')
    .lean();

  const faqCourseId = new mongoose.Types.ObjectId(courseId);
  const faqUserId = new mongoose.Types.ObjectId(userId);

  const [goalsAchieved, activitiesCompleted, faqAgg] = await Promise.all([
    Goal.countDocuments({ courseId, userId, status: 'achieved' }),
    GenericCompletion.countDocuments({ courseId, userId, awarded: true }),
    FaqRecord.aggregate([
      { $match: { courseId: faqCourseId, userId: faqUserId } },
      { $group: { _id: null, posts: { $sum: '$postsCount' }, answers: { $sum: '$answersCount' }, accepted: { $sum: '$acceptedAnswers' } } },
    ]),
  ]);

  const highestSp = membership?.highestSpEver ?? 0;
  const level = spLevel(highestSp);
  const faqContributions = (faqAgg[0]?.posts ?? 0) + (faqAgg[0]?.answers ?? 0);
  const faqAcceptedAnswers = faqAgg[0]?.accepted ?? 0;

  return { highestSp, level, goalsAchieved, activitiesCompleted, faqContributions, faqAcceptedAnswers };
}

// Rank the student against peers on positive SP earnings — weekly and all-time.
// Positive-only matches leaderboard semantics: spends/reversals never hurt standing.
export async function computeChampionData(courseId, userId, source, timezone) {
  const win = weekWindow(new Date(), timezone);
  const match = { courseId, amount: { $gt: 0 } };
  if (source) match.source = source;

  const [weeklyRows, allTimeRows] = await Promise.all([
    SpTransaction.aggregate([
      { $match: { ...match, createdAt: { $gte: win.start, $lt: win.end } } },
      { $group: { _id: '$userId', total: { $sum: '$amount' } } },
      { $sort: { total: -1, _id: 1 } },
    ]),
    SpTransaction.aggregate([
      { $match: match },
      { $group: { _id: '$userId', total: { $sum: '$amount' } } },
      { $sort: { total: -1, _id: 1 } },
    ]),
  ]);

  const uid = String(userId);
  const summarize = (rows) => {
    let rank = null;
    let total = 0;
    rows.some((r, i) => {
      if (r._id.toString() === uid) {
        rank = i + 1;
        total = r.total;
        return true;
      }
      return false;
    });
    return { rank, total, count: rows.length };
  };

  return { weekly: summarize(weeklyRows), allTime: summarize(allTimeRows) };
}

function upsertOp(courseId, userId, def, period, periodKey) {
  return {
    updateOne: {
      filter: { courseId, userId, achId: def.achId },
      update: {
        $setOnInsert: {
          courseId,
          userId,
          achId: def.achId,
          icon: def.icon,
          title: def.title,
          detail: def.detail,
          period,
          periodKey,
          earnedAt: new Date(),
        },
      },
      upsert: true,
    },
  };
}

// ---------------------------------------------------------------------------
// Trim a category's items to only the highest earned + next locked milestone.
// Keeps the UI focused on current status and the next goal, not every step.
// ---------------------------------------------------------------------------
function trimToTopLevel(items) {
  const earned = items.filter((i) => i.earned);
  const locked = items.filter((i) => !i.earned);

  if (earned.length === 0) {
    // Nothing earned yet — show only the first (lowest) milestone as the goal.
    return items.length ? [items[0]] : [];
  }

  // Highest earned = last in the earned list (items are ordered by threshold ascending).
  const highest = earned[earned.length - 1];

  // Next locked = first locked item after the highest earned.
  const highestIdx = items.indexOf(highest);
  const nextLocked = items.slice(highestIdx + 1).find((i) => !i.earned);

  return nextLocked ? [highest, nextLocked] : [highest];
}

// Evaluate every achievement family for a student: built-in milestones,
// teacher-defined course milestones, and champion crowns. Persists any newly
// earned cards and returns the full categorized state.
// `enabledAchievements` is the course's array of enabled category keys;
// empty/absent means all categories are shown.
export async function buildAchievementState(courseId, userId, courseTimezone = 'Asia/Kolkata', enabledAchievements = []) {
  const win = weekWindow(new Date(), courseTimezone);
  const allEnabled = !enabledAchievements || enabledAchievements.length === 0;
  const isEnabled = (key) => allEnabled || enabledAchievements.includes(key);

  const [stats, teacherMilestones, ...championData] = await Promise.all([
    gatherStats(courseId, userId, courseTimezone),
    Milestone.find({ courseId, active: true }).lean(),
    ...CHAMPION_CATEGORIES.map((c) => computeChampionData(courseId, userId, c.source, courseTimezone)),
  ]);

  // --- STREAK COMPUTATION ---
  // Count consecutive days with earned SP > 0, looking backwards from today.
  // We group SpTransactions by ISO date and count streak days.
  const streak: number = (async () => {
    const match = {
      courseId,
      userId,
      amount: { $gt: 0 },
    };
    const rows = await SpTransaction.aggregate([
      { $match: match },
      { $group: { _id: tx.createdAt.toISOString().split(T)[0], earned: { $sum: '$amount' } } },
      { $sort: { _id: -1 } },
    ]);
    const dailyEarned = new Map();
    for (const r of rows) {
      const key = String(r._id);
      dailyEarned.set(key, r.earned ?? 0);
    }
    const sortedDays = [...dailyEarned.keys()].sort();
    let streak = 0;
    for (let i = sortedDays.length - 1; i >= 0; i--) {
      if (dailyEarned.get(sortedDays[i]) > 0) streak++;
      else break;
    }
    return streak;
  })();
  // --- END STREAK COMPUTATION ---

  const faqAgg = ... // existing code

  const persistedRows = await Achievement.find({ courseId, userId }).select('achId earnedAt').lean();
  const persistedMap = new Map(persistedRows.map((r) => [r.achId, r]));

  const categories = [];
  const newOps = [];
  let earnedCount = 0;
  let totalCount = 0;

  // Register an item in the running counts; queue persistence for fresh earns.
  function registerItem(item, period, periodKey) {
    totalCount += 1;
    if (!item.earned) return;
    earnedCount += 1;
    if (!persistedMap.has(item.achId)) {
      newOps.push(upsertOp(courseId, userId, item, period, periodKey));
      item.earnedAt = item.earnedAt ?? new Date();
    }
  }

  // Built-in milestone categories
  for (const cat of CATEGORIES) {
    const current = cat.current(stats);
    const items = cat.steps.map((step) => {
      const achId = `${cat.key}:${step.value}`;
      const row = persistedMap.get(achId);
      return {
        achId,
        icon: step.icon,
        title: step.title,
        detail: step.detail,
        earned: current >= step.value || !!row,
        earnedAt: row?.earnedAt ?? null,
        progress: { current: Math.min(current, step.value), target: step.value },
      };
    });
    if (isEnabled(cat.key)) {
      categories.push({ key: cat.key, label: cat.label, icon: cat.icon, items: trimToTopLevel(items) });
    }
    items.forEach((item) => registerItem(item, 'All-time', 'all'));
  }

  // Champion categories (leaderboard crowns)
  CHAMPION_CATEGORIES.forEach((champ, idx) => {
    const data = championData[idx];
    const weeklyAchId = `${champ.key}:weekly`;
    const allTimeAchId = `${champ.key}:alltime`;
    const weeklyRow = persistedMap.get(weeklyAchId);
    const allTimeRow = persistedMap.get(allTimeAchId);

    const fmtSp = (n) => n.toLocaleString('en-US');

    const weeklyItem = {
      achId: weeklyAchId,
      icon: '👑',
      title: 'Weekly Champion',
      detail: `Week of ${win.key} · ${fmtSp(data.weekly.total)} SP`,
      earned: data.weekly.rank === 1 || !!weeklyRow,
      earnedAt: weeklyRow?.earnedAt ?? null,
    };
    if (!weeklyItem.earned && data.weekly.rank != null) {
      weeklyItem.progress = { current: data.weekly.rank, target: 1 };
    }

    const allTimeItem = {
      achId: allTimeAchId,
      icon: '🏆',
      title: 'All-Time Champion',
      detail: `Lifetime · ${fmtSp(data.allTime.total)} SP`,
      earned: data.allTime.rank === 1 || !!allTimeRow,
      earnedAt: allTimeRow?.earnedAt ?? null,
    };
    if (!allTimeItem.earned && data.allTime.rank != null) {
      allTimeItem.progress = { current: data.allTime.rank, target: 1 };
    }

    if (isEnabled(champ.key)) {
      categories.push({
        key: champ.key,
        label: champ.label,
        icon: champ.icon,
        items: trimToTopLevel([weeklyItem, allTimeItem]),
      });
    }

    registerItem(weeklyItem, 'Week', win.key);
    registerItem(allTimeItem, 'All-time', 'all');
  });

  // Teacher-defined course milestones — show only highest earned + next locked
  if (teacherMilestones.length) {
    const items = teacherMilestones.map((ms) => {
      const achId = `t:${ms._id}`;
      const metric = TRIGGER_METRICS[ms.triggerType];
      const current = metric ? metric(stats) : 0;
      const row = persistedMap.get(achId);
      return {
        achId,
        icon: ms.icon,
        title: ms.title,
        detail: ms.description || `${ms.triggerType} >= ${ms.triggerValue}`,
        earned: (metric ? current >= ms.triggerValue : false) || !!row,
        earnedAt: row?.earnedAt ?? null,
        progress: { current: Math.min(current, ms.triggerValue), target: ms.triggerValue },
      };
    });
    categories.push({ key: 'milestones', label: 'Course Milestones', icon: '🎯', items: trimToTopLevel(items) });
    items.forEach((item) => registerItem(item, 'All-time', 'all'));
  }

  if (newOps.length) {
    await Achievement.bulkWrite(newOps, { ordered: false }).catch(() => {});
  }

  return {
    categories,
    counts: {
      earned: earnedCount,
      total: totalCount,
    },
  };
}

// ---------------------------------------------------------------------------
// Lightweight badge evaluator called after ledger events (postTransaction /
// awardMany). Only checks the "small rule set": first SP, streak, level
// milestones, and top-3 weekly. Emits socket toasts for newly earned badges.
// ---------------------------------------------------------------------------
export async function evaluateNewBadges(courseId, userId, courseTimezone = 'Asia/Kolkata') {
  const [membership, persistedRows, stats] = await Promise.all([
    Membership.findOne({ courseId, userId, status: 'active' }).select('highestSpEver').lean(),
    Achievement.find({ courseId, userId }).select('achId').lean(),
    gatherStats(courseId, userId, courseTimezone),
  ]);

  const persisted = new Set(persistedRows.map((r) => r.achId));
  const newBadges = [];

  // Helper: if this achId is new, record it.
  function check(achId, icon, title, detail) {
    if (persisted.has(achId)) return;
    persisted.add(achId);
    newBadges.push({ achId, icon, title, detail });
  }

  // 1. First SP (any positive balance)
  const highestSp = membership?.highestSpEver ?? 0;
  if (highestSp > 0) {
    check('sp:100', '🥉', 'SP Starter', 'Earned your first SP');
  }

  // 2. Level milestones
  for (const step of [5, 10, 15, 20, 25]) {
    if (stats.level >= step) {
      check(`level:${step}`, '🏅', `Level ${step}`, `Reached Level ${step}`);
    }
  }

  // 3. Streak milestones
  for (const step of [7, 14, 30]) {
    if (stats.streak >= step) {
      check(`streak:${step}`, '🔥', `${step}-Day Streak`, `Earned SP on ${step} consecutive days`);
    }
  }

  // 4. Top-3 weekly (champion crowns — only rank 1 currently, extend to top-3)
  const win = weekWindow(new Date(), courseTimezone);
  const weeklyRows = await SpTransaction.aggregate([
    { $match: { courseId: new mongoose.Types.ObjectId(courseId), createdAt: { $gte: win.start, $lt: win.end }, amount: { $gt: 0 } } },
    { $group: { _id: '$userId', total: { $sum: '$amount' } } },
    { $sort: { total: -1, _id: 1 } },
  ]);
  const uid = String(userId);
  const rank = weeklyRows.findIndex((r) => r._id.toString() === uid) + 1;
  if (rank >= 1 && rank <= 3) {
    check(`champion:sp:weekly`, '👑', 'Weekly Champion', `Ranked #${rank} this week`);
  }

  // Persist newly earned badges and emit toasts.
  if (newBadges.length) {
    const ops = newBadges.map((b) => ({
      updateOne: {
        filter: { courseId, userId, achId: b.achId },
        update: {
          $setOnInsert: { courseId, userId, achId: b.achId, icon: b.icon, title: b.title, detail: b.detail, period: 'All-time', periodKey: 'all', earnedAt: new Date() },
        },
        upsert: true,
      },
    }));
    await Achievement.bulkWrite(ops, { ordered: false }).catch(() => {});

    for (const badge of newBadges) {
      emitBadgeEarned({ courseId, userId, badge });
    }
  }

  return newBadges;
}
