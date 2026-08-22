import { Achievement } from '../models/Achievement.js';
import { Membership } from '../models/Membership.js';
import { Goal } from '../models/Goal.js';
import { GenericCompletion } from '../models/GenericCompletion.js';
import { spLevel } from '../utils/spLevel.js';

// Milestone definitions: achId -> { icon, title, detail, test(member, stats) }
// test returns truthy if the milestone is met.
const LEVEL_MILESTONES = [5, 10, 15, 20, 25];

const MILESTONES = [
  {
    achId: 'first_steps', icon: '🎯', title: 'First Steps',
    detail: 'Completed your first activity',
    test: (_m, s) => s.activitiesCompleted >= 1,
  },
  {
    achId: 'goals_1', icon: '⭐', title: 'Goal Setter',
    detail: 'Achieved your first goal',
    test: (_m, s) => s.goalsAchieved >= 1,
  },
  {
    achId: 'goals_3', icon: '🔄', title: 'Consistent Learner',
    detail: 'Achieved 3 goals',
    test: (_m, s) => s.goalsAchieved >= 3,
  },
  {
    achId: 'sp_100', icon: '💰', title: 'SP Starter',
    detail: 'Earned 100 SP total',
    test: (_m, s) => s.highestSp >= 100,
  },
  {
    achId: 'sp_500', icon: '💎', title: 'SP Hunter',
    detail: 'Earned 500 SP total',
    test: (_m, s) => s.highestSp >= 500,
  },
  {
    achId: 'legend', icon: '🎖️', title: 'Legend',
    detail: 'Crossed 1,500 SP',
    test: (_m, s) => s.highestSp >= 1500,
  },
  {
    achId: 'activities_5', icon: '📚', title: 'Activity Explorer',
    detail: 'Completed 5 activities',
    test: (_m, s) => s.activitiesCompleted >= 5,
  },
  {
    achId: 'activities_10', icon: '🏆', title: 'Activity Master',
    detail: 'Completed 10 activities',
    test: (_m, s) => s.activitiesCompleted >= 10,
  },
];

function levelMilestones() {
  return LEVEL_MILESTONES.map((lvl) => ({
    achId: `level:${lvl}`,
    icon: '🏅',
    title: `Level ${lvl}`,
    detail: `Reached Level ${lvl} (${lvl * 100}+ SP)`,
    test: (_m, s) => s.level >= lvl,
  }));
}

const ALL_MILESTONES = [...MILESTONES, ...levelMilestones()];

// Gather the stats needed to evaluate all milestones.
async function gatherStats(courseId, userId) {
  const membership = await Membership.findOne({ courseId, userId, status: 'active' })
    .select('cachedSpBalance highestSpEver')
    .lean();

  const [goalsAchieved, activitiesCompleted] = await Promise.all([
    Goal.countDocuments({ courseId, userId, status: 'achieved' }),
    GenericCompletion.countDocuments({ courseId, userId, awarded: true }),
  ]);

  const highestSp = membership?.highestSpEver ?? 0;
  const level = spLevel(highestSp);

  return { membership, highestSp, level, goalsAchieved, activitiesCompleted };
}

// Evaluate all milestones, persist any newly earned ones, return the full
// achievement state for this student in this course.
export async function buildAchievementState(courseId, userId) {
  const stats = await gatherStats(courseId, userId);

  // Evaluate which milestones are met
  const earned = [];
  const locked = [];

  for (const ms of ALL_MILESTONES) {
    if (ms.test(stats.membership, stats)) {
      earned.push(ms);
    } else {
      locked.push(ms);
    }
  }

  // Persist any newly earned milestones (idempotent upsert)
  if (earned.length) {
    const ops = earned.map((ms) => ({
      updateOne: {
        filter: { courseId, userId, achId: ms.achId },
        update: {
          $setOnInsert: {
            courseId,
            userId,
            achId: ms.achId,
            icon: ms.icon,
            title: ms.title,
            detail: ms.detail,
            period: 'All-time',
            periodKey: 'all',
            earnedAt: new Date(),
          },
        },
        upsert: true,
      },
    }));
    await Achievement.bulkWrite(ops, { ordered: false }).catch(() => {});
  }

  // Fetch all persisted achievements for this student
  const rows = await Achievement.find({ courseId, userId })
    .sort({ earnedAt: -1 })
    .lean();

  const persistedMap = new Map(rows.map((r) => [r.achId, r]));

  // Build the final list: persisted achievements + locked milestones
  const items = [];

  for (const ms of earned) {
    const persisted = persistedMap.get(ms.achId);
    items.push({
      achId: ms.achId,
      icon: ms.icon,
      title: ms.title,
      detail: ms.detail,
      period: 'All-time',
      earned: true,
      earnedAt: persisted?.earnedAt ?? null,
    });
  }

  for (const ms of locked) {
    const persisted = persistedMap.get(ms.achId);
    if (persisted) {
      items.push({
        achId: ms.achId,
        icon: ms.icon,
        title: ms.title,
        detail: ms.detail,
        period: 'All-time',
        earned: true,
        earnedAt: persisted.earnedAt,
      });
    } else {
      items.push({
        achId: ms.achId,
        icon: ms.icon,
        title: ms.title,
        detail: ms.detail,
        period: 'All-time',
        earned: false,
      });
    }
  }

  return {
    items,
    counts: {
      earned: rows.length,
      total: ALL_MILESTONES.length,
    },
  };
}
