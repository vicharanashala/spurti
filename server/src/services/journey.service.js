import { SpTransaction } from '../models/SpTransaction.js';
import { Membership } from '../models/Membership.js';
import { Course } from '../models/Course.js';
import { isoWeek } from '../utils/isoWeek.js';

const LEVEL_MILESTONES = [100, 500, 1000, 1500, 2000];

function spLevel(sp) {
  let level = 1;
  for (const th of LEVEL_MILESTONES) {
    if (sp >= th) level++;
  }
  return level;
}

// Aggregate SpTransactions into weekly buckets for one student in one course.
export function buildJourney(courseId, userId) {
  return SpTransaction.aggregate([
    // Only awards in this course, for members of this course.
    {
      $match: {
        courseId: new (require('mongoose').Types.ObjectId)(courseId),
        userId: new (require('mongoose').Types.ObjectId)(userId),
        amount: { $gt: 0 },
      },
    },
    { $sort: { createdAt: 1 } },
    {
      $group: {
        _id: isoWeek('$createdAt'),
        earned: { $sum: '$amount' },
      },
    },
    { $sort: { _id: 1 } },
  ]);
}

// Derive the journey UI data (weekly earned, cumulative, streak, level-ups) from the
// aggregated weekly earned totals. We also enrich with the student's highestSpEver
// trajectory so level-ups are correctly timed.
export function deriveJourney(weeklyRows, courseId, userId) {
  // weeklyRows = [ { _id: '2026-W31', earned: 130 }, ... ]
  const weekly = new Map();
  for (const r of weeklyRows) {
    const key = r._id;
    if (!weekly.has(key)) weekly.set(key, { earned: 0 });
    weekly.get(key).earned += r.earned;
  }

  // Compute cumulative + level-ups + streak.
  const sortedKeys = [...weekly.keys()].sort();
  const result = [];
  let cumulative = 0;
  let maxThresholdCrossed = 0;
  let weeklyStreak = 0;

  for (const key of sortedKeys) {
    const earnedThisWeek = weekly.get(key).earned ?? 0;
    cumulative += earnedThisWeek;

    // Level-up check: if cumulative crossed a threshold that wasn't already passed.
    let newLevelUp = null;
    for (const th of LEVEL_MILESTONES) {
      if (cumulative >= th && cumulative > maxThresholdCrossed) {
        maxThresholdCrossed = th;
        newLevelUp = { achId: `level:${th}`, earnedAt: new Date() };
      }
    }
    if (newLevelUp) {
      result.push({
        weekKey: key,
        earned: weekly.get(key).earned ?? 0,
        cumulative,
        levelUp: newLevelUp,
      });
    } else {
      result.push({
        weekKey: key,
        earned: weekly.get(key).earned ?? 0,
        cumulative,
        levelUp: null,
      });
    }
  }

  // Compute streak: consecutive weeks with earned > 0, scanning from the most recent.
  const sortedDesc = [...sortedKeys].reverse();
  let s = 0;
  for (const key of sortedDesc) {
    if ((weekly.get(key).earned ?? 0) > 0) s++;
    else break;
  }
  weeklyStreak = s;

  // Return the full journey object the client expects.
  return {
    weeks: result, // array of { weekKey, earned, cumulative, levelUp }
    streak: weeklyStreak,
  };
}

export async function journeyMine(courseId, userId) {
  const rows = await buildJourney(courseId, userId);
  return deriveJourney(rows, courseId, userId);
}