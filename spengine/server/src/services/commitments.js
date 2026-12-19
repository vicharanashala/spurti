import { Commitment } from '../models/Commitment.js';
import { SpTransaction } from '../models/SpTransaction.js';
import { postTransaction } from './ledger.js';

// SP a set of users earned from one activity (the signal a commitment is evaluated against).
async function activitySpByUser(activityId, userIds) {
  const rows = await SpTransaction.aggregate([
    { $match: { activityId, userId: { $in: userIds }, type: 'activity' } },
    { $group: { _id: '$userId', sp: { $sum: '$amount' } } },
  ]);
  return new Map(rows.map((r) => [r._id.toString(), r.sp]));
}

/**
 * Evaluate pledged commitments for an activity (called after each ingest). A pledge whose
 * student earned >= thresholdSp is marked met and paid its bonus once. Unmet pledges stay
 * open until the activity is closed (see closeCommitments).
 */
export async function evaluateCommitments(activity, actorId) {
  const pledged = await Commitment.find({ activityId: activity._id, status: 'pledged' }).lean();
  if (!pledged.length) return { evaluated: 0, met: 0 };

  const spByUser = await activitySpByUser(activity._id, pledged.map((c) => c.userId));
  const met = pledged.filter((c) => (spByUser.get(c.userId.toString()) ?? 0) >= c.thresholdSp);

  await Promise.all(
    met.map(async (c) => {
      await postTransaction({
        courseId: c.courseId, userId: c.userId, amount: c.bonusSp, type: 'commitment', source: 'commitment',
        reason: `Commitment met: ${activity.title}`, idempotencyKey: `commitment:${c._id}`,
        createdBy: actorId, activityId: activity._id,
      });
      await Commitment.updateOne({ _id: c._id, status: 'pledged' }, { $set: { status: 'met', evaluatedAt: new Date() } });
    })
  );

  return { evaluated: pledged.length, met: met.length };
}

// Finalize: any still-pledged commitment for the activity becomes missed (no penalty).
export async function closeCommitments(activityId) {
  const r = await Commitment.updateMany(
    { activityId, status: 'pledged' },
    { $set: { status: 'missed', evaluatedAt: new Date() } }
  );
  return { missed: r.modifiedCount };
}
