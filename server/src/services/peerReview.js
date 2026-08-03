import { Activity } from '../models/Activity.js';
import { PeerSubmission } from '../models/PeerSubmission.js';
import { PeerReview } from '../models/PeerReview.js';
import { ApiError } from '../utils/ApiError.js';
import { configSchema } from '../plugins/peerReview/index.js';
import { postTransaction } from './ledger.js';
import { evaluateCommitments } from './commitments.js';

const median = (sorted) =>
  sorted.length % 2
    ? sorted[(sorted.length - 1) / 2]
    : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;

/**
 * Assign each submission to N distinct, non-self reviewers using a circular offset over the
 * submitters (reviewer of submission i = the authors at positions i+1..i+N mod M). This is
 * balanced (every submitter reviews exactly N) and self-free. Moves the activity to review.
 */
export async function assignReviewers(activity) {
  const cfg = configSchema.parse(activity.config ?? {});
  const subs = await PeerSubmission.find({ activityId: activity._id }).select('_id userId').sort({ _id: 1 }).lean();
  const M = subs.length;
  if (M < 2) throw ApiError.badRequest('Need at least 2 submissions before assigning reviews');
  const N = Math.min(cfg.reviewersPerSubmission, M - 1);

  const ops = [];
  for (let i = 0; i < M; i++) {
    for (let k = 1; k <= N; k++) {
      const reviewer = subs[(i + k) % M];
      ops.push({
        updateOne: {
          filter: { submissionId: subs[i]._id, reviewerId: reviewer.userId },
          update: {
            $setOnInsert: {
              activityId: activity._id, courseId: activity.courseId, submissionId: subs[i]._id,
              authorId: subs[i].userId, reviewerId: reviewer.userId, status: 'assigned',
            },
          },
          upsert: true,
        },
      });
    }
  }
  await PeerReview.bulkWrite(ops, { ordered: false });
  await Activity.updateOne({ _id: activity._id }, { $set: { phase: 'review' } });
  return { submissions: M, reviewersPerSubmission: N, assignments: ops.length };
}

/**
 * Finalize: for each submission, take the median of its grades, reject grades that deviate
 * more than `rejectThreshold` stars (outliers), and average the survivors → author SP
 * (banded to authorMaxSp). Reviewers earn `reviewerSp` per surviving review (outlier grades
 * earn nothing — the anti-lazy-grading incentive). Awards are idempotent per (activity,user).
 */
export async function finalizePeerReview(activity, actorId) {
  const cfg = configSchema.parse(activity.config ?? {});
  const [subs, reviews] = await Promise.all([
    PeerSubmission.find({ activityId: activity._id }).lean(),
    PeerReview.find({ activityId: activity._id, status: 'graded' }).lean(),
  ]);

  const bySub = new Map();
  for (const r of reviews) {
    const k = r.submissionId.toString();
    if (!bySub.has(k)) bySub.set(k, []);
    bySub.get(k).push(r);
  }

  const reviewOps = [];
  const subOps = [];
  const spByUser = new Map();
  const rejectedIds = new Set();
  const flaggedGraders = new Map();
  const addSp = (uid, amt) => spByUser.set(uid.toString(), (spByUser.get(uid.toString()) ?? 0) + amt);

  for (const sub of subs) {
    const rs = bySub.get(sub._id.toString()) ?? [];
    const stars = rs.map((r) => r.stars).filter((x) => x != null).sort((a, b) => a - b);
    if (!stars.length) {
      subOps.push({ updateOne: { filter: { _id: sub._id }, update: { $set: { finalStars: null, awardedSp: 0, validReviews: 0, finalizedAt: new Date() } } } });
      continue;
    }
    const med = median(stars);
    const survivors = [];
    for (const r of rs) {
      const outlier = Math.abs(r.stars - med) > cfg.rejectThreshold;
      reviewOps.push({ updateOne: { filter: { _id: r._id }, update: { $set: { rejected: outlier } } } });
      if (outlier) {
        rejectedIds.add(r._id.toString());
        flaggedGraders.set(r.reviewerId.toString(), (flaggedGraders.get(r.reviewerId.toString()) ?? 0) + 1);
      } else survivors.push(r.stars);
    }
    const finalStars = survivors.length ? survivors.reduce((a, b) => a + b, 0) / survivors.length : med;
    const authorSp = Math.round((finalStars / 5) * cfg.authorMaxSp);
    subOps.push({
      updateOne: {
        filter: { _id: sub._id },
        update: { $set: { finalStars: Math.round(finalStars * 100) / 100, awardedSp: authorSp, validReviews: survivors.length, finalizedAt: new Date() } },
      },
    });
    if (authorSp > 0) addSp(sub.userId, authorSp);
  }

  // Reviewer SP: only for graded reviews that survived outlier rejection.
  for (const r of reviews) {
    if (!rejectedIds.has(r._id.toString()) && cfg.reviewerSp > 0) addSp(r.reviewerId, cfg.reviewerSp);
  }

  if (reviewOps.length) await PeerReview.bulkWrite(reviewOps, { ordered: false });
  if (subOps.length) await PeerSubmission.bulkWrite(subOps, { ordered: false });

  // One idempotent award per user (author SP + reviewer SP combined).
  await Promise.all(
    [...spByUser.entries()].map(([uid, amount]) =>
      amount > 0
        ? postTransaction({
            courseId: activity.courseId, userId: uid, amount, type: 'activity', source: 'peerReview',
            reason: `Peer review: ${activity.title}`, idempotencyKey: `peer:${activity._id}:${uid}`, createdBy: actorId,
            activityId: activity._id,
          })
        : null
    )
  );

  await Activity.updateOne({ _id: activity._id }, { $set: { phase: 'finalized', status: 'closed', 'stats.awardedStudents': spByUser.size, 'stats.totalSp': [...spByUser.values()].reduce((a, b) => a + b, 0), 'stats.lastIngestAt': new Date() } });

  // Meeting a peer-review threshold can satisfy commitments.
  const commitments = await evaluateCommitments(activity, actorId);

  return {
    submissions: subs.length,
    gradedReviews: reviews.length,
    rejectedReviews: rejectedIds.size,
    flaggedGraders: [...flaggedGraders.entries()].filter(([, n]) => n >= 2).map(([id]) => id),
    awardedUsers: spByUser.size,
    totalSp: [...spByUser.values()].reduce((a, b) => a + b, 0),
    commitments,
  };
}
