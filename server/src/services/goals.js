import { Membership } from '../models/Membership.js';
import { SpTransaction } from '../models/SpTransaction.js';
import { Goal } from '../models/Goal.js';
import { Course } from '../models/Course.js';
import { postTransaction } from './ledger.js';

// Current progress for a student across all goal types, computed in two queries.
export async function goalProgress(courseId, userId) {
  const [m, distinctActivities] = await Promise.all([
    Membership.findOne({ courseId, userId }).select('highestSpEver').lean(),
    SpTransaction.distinct('activityId', { courseId, userId, type: 'activity', amount: { $gt: 0 } }),
  ]);
  return {
    reachSp: m?.highestSpEver ?? 0,
    completeActivities: distinctActivities.filter(Boolean).length,
  };
}

export const progressFor = (goal, progress) => progress[goal.type] ?? 0;

/**
 * Evaluate a student's active goals against current progress. Any goal that has hit its
 * target is marked achieved and paid the flat course bonus once (idempotent by goal id).
 * Returns the fresh goal list with a live `progress` field attached.
 */
export async function evaluateAndListGoals(courseId, userId, actorId) {
  const [goals, progress, course] = await Promise.all([
    Goal.find({ courseId, userId }).sort({ createdAt: -1 }).lean(),
    goalProgress(courseId, userId),
    Course.findById(courseId).select('settings').lean(),
  ]);
  const bonus = course?.settings?.goalBonusSp ?? 0;

  // Award newly-achieved goals concurrently (each award is idempotent).
  const newlyAchieved = goals.filter((g) => g.status === 'active' && progressFor(g, progress) >= g.target);
  await Promise.all(
    newlyAchieved.map(async (g) => {
      if (bonus > 0) {
        await postTransaction({
          courseId, userId, amount: bonus, type: 'goal', source: 'goal',
          reason: `Goal achieved: ${g.title}`, idempotencyKey: `goal:${g._id}`, createdBy: actorId ?? userId,
        });
      }
      await Goal.updateOne(
        { _id: g._id, status: 'active' },
        { $set: { status: 'achieved', achievedAt: new Date(), rewardSp: bonus } }
      );
      g.status = 'achieved';
      g.achievedAt = new Date();
      g.rewardSp = bonus;
    })
  );

  return goals.map((g) => ({ ...g, progress: progressFor(g, progress) }));
}
