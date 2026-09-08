import mongoose from 'mongoose';
import { SpTransaction } from '../models/SpTransaction.js';
import { Membership } from '../models/Membership.js';
import { Course } from '../models/Course.js';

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
    {
      $match: {
        courseId: new mongoose.Types.ObjectId(courseId),
        userId: new mongoose.Types.ObjectId(userId),
        amount: { $gt: 0 },
      },
    },
    { $sort: { createdAt: 1 } },
    {
      $group: {
        _id: {
          $dateToString: { date: '$createdAt', format: '%G-W%V' },
        },
        earned: { $sum: '$amount' },
        transactions: {
          $push: { amount: '$amount', reason: '$reason', createdAt: '$createdAt' },
        },
      },
    },
    { $sort: { _id: 1 } },
  ]);
}

// Derive the journey UI data (weekly earned, cumulative, streak, level-ups, trend).
export function deriveJourney(weeklyRows, courseId, userId) {
  const weekly = new Map();
  for (const r of weeklyRows) {
    const key = r._id;
    if (!weekly.has(key)) weekly.set(key, { earned: 0, transactions: [] });
    weekly.get(key).earned += r.earned;
    weekly.get(key).transactions.push(...(r.transactions || []));
  }

  const sortedKeys = [...weekly.keys()].sort();
  const result = [];
  let cumulative = 0;
  let maxThresholdCrossed = 0;
  let weeklyStreak = 0;

  for (const key of sortedKeys) {
    const earnedThisWeek = weekly.get(key).earned ?? 0;
    cumulative += earnedThisWeek;

    // Level-up milestone: which threshold was crossed this week.
    let milestone = null;
    for (const th of LEVEL_MILESTONES) {
      if (cumulative >= th && th > maxThresholdCrossed) {
        maxThresholdCrossed = th;
        milestone = { level: spLevel(th), threshold: th };
      }
    }

    result.push({
      weekKey: key,
      earned: earnedThisWeek,
      cumulative,
      milestone,
    });
  }

  // Streak: consecutive weeks with earned > 0 from most recent.
  const sortedDesc = [...sortedKeys].reverse();
  let s = 0;
  for (const key of sortedDesc) {
    if ((weekly.get(key).earned ?? 0) > 0) s++;
    else break;
  }
  weeklyStreak = s;

  // Trend: compare last 2 non-empty weeks.
  const nonEmpty = result.filter((w) => w.earned > 0);
  let trend = 'steady';
  if (nonEmpty.length >= 2) {
    const last = nonEmpty[nonEmpty.length - 1].earned;
    const prev = nonEmpty[nonEmpty.length - 2].earned;
    const ratio = prev > 0 ? last / prev : 1;
    if (ratio > 1.15) trend = 'rising';
    else if (ratio < 0.85) trend = 'declining';
  } else if (nonEmpty.length === 1) {
    trend = 'rising';
  }

  return {
    weeks: result,
    streak: weeklyStreak,
    trend,
    totalEarned: cumulative,
    level: spLevel(cumulative),
  };
}

export async function journeyMine(courseId, userId) {
  const rows = await buildJourney(courseId, userId);
  return deriveJourney(rows, courseId, userId);
}
