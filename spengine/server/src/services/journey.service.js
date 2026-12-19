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

// Aggregate SpTransactions into daily buckets for one student in one course.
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
          $dateToString: { date: '$createdAt', format: '%Y-%m-%d' },
        },
        earned: { $sum: '$amount' },
      },
    },
    { $sort: { _id: 1 } },
  ]);
}

// Derive the journey UI data (daily earned, cumulative, streak, level-ups, trend).
export function deriveJourney(dailyRows, courseId, userId) {
  const daily = new Map();
  for (const r of dailyRows) {
    daily.set(r._id, (daily.get(r._id) ?? 0) + r.earned);
  }

  // Build last 45 days, filling gaps with zeros.
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = [];
  for (let i = 44; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    days.push({
      date: key,
      earned: daily.get(key) ?? 0,
    });
  }

  // Compute cumulative + milestones.
  const result = [];
  let cumulative = 0;
  let maxThresholdCrossed = 0;

  for (const day of days) {
    cumulative += day.earned;

    let milestone = null;
    for (const th of LEVEL_MILESTONES) {
      if (cumulative >= th && th > maxThresholdCrossed) {
        maxThresholdCrossed = th;
        milestone = { level: spLevel(th), threshold: th };
      }
    }

    result.push({
      date: day.date,
      earned: day.earned,
      cumulative,
      milestone,
    });
  }

  // Streak: consecutive days with earned > 0 from today backwards.
  let streak = 0;
  for (let i = result.length - 1; i >= 0; i--) {
    if (result[i].earned > 0) streak++;
    else break;
  }

  // Trend: compare last 2 non-empty days.
  const nonEmpty = result.filter((d) => d.earned > 0);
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
    days: result,
    streak,
    trend,
    totalEarned: cumulative,
    level: spLevel(cumulative),
  };
}

export async function journeyMine(courseId, userId) {
  const rows = await buildJourney(courseId, userId);
  return deriveJourney(rows, courseId, userId);
}
