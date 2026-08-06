import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { GenericCompletion } from '../models/GenericCompletion.js';
import { Activity } from '../models/Activity.js';
import { configSchema } from '../plugins/generic/index.js';
import { postTransaction } from '../services/ledger.js';
import { evaluateCommitments } from '../services/commitments.js';

const ensureGeneric = (activity) => {
  if (activity.type !== 'generic') throw ApiError.badRequest('Not a generic activity');
};

// Student updates their checklist. `completed` is the full current selection of item
// indexes; it replaces the stored list (deduped + range-checked against config.items).
// The SP award fires once, on the first submit where the count reaches the minimum —
// the ledger's idempotency key makes even a concurrent double-submit safe.
export const submit = asyncHandler(async (req, res) => {
  const activity = req.activity;
  ensureGeneric(activity);
  if (activity.status === 'closed') throw ApiError.badRequest('This activity is closed');

  const cfg = configSchema.parse(activity.config ?? {});
  const raw = Array.isArray(req.body.completed) ? req.body.completed : [];
  const valid = [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < cfg.items.length))];

  const completion = await GenericCompletion.findOneAndUpdate(
    { activityId: activity._id, userId: req.user.id },
    { $set: { completed: valid }, $setOnInsert: { courseId: activity.courseId, activityId: activity._id, userId: req.user.id } },
    { upsert: true, new: true }
  ).lean();

  let awarded = false;
  let awardedSp = 0;
  let balance;
  const wasAwarded = completion.awarded;

  if (!wasAwarded && valid.length >= cfg.minimum) {
    const r = await postTransaction({
      courseId: activity.courseId,
      userId: req.user.id,
      amount: cfg.spOnCompletion,
      type: 'activity',
      source: 'generic',
      reason: `Completed activity: ${activity.title}`,
      activityId: activity._id,
      createdBy: req.user.id,
      idempotencyKey: `generic:${activity._id}:${req.user.id}`,
    });
    awarded = !r.duplicate;
    awardedSp = cfg.spOnCompletion;
    balance = r.balance;
    await GenericCompletion.updateOne(
      { _id: completion._id },
      { $set: { awarded: true, awardedSp: cfg.spOnCompletion, completedAt: new Date() } }
    );
  }

  const [totalSp, awardedStudents] = await Promise.all([
    GenericCompletion.aggregate([
      { $match: { activityId: activity._id } },
      { $group: { _id: null, t: { $sum: '$awardedSp' } } },
    ]).then((r) => r[0]?.t ?? 0),
    GenericCompletion.countDocuments({ activityId: activity._id, awarded: true }),
  ]);
  await Activity.updateOne(
    { _id: activity._id },
    {
      $set: {
        'stats.awardedStudents': awardedStudents,
        'stats.totalSp': totalSp,
        'stats.lastIngestAt': new Date(),
      },
    }
  );

  // Meeting this activity may fulfil a pledged commitment — evaluate + pay.
  const commitments = await evaluateCommitments(activity, req.user.id);

  res.status(201).json({
    completed: valid,
    itemCount: valid.length,
    minimum: cfg.minimum,
    awarded,
    alreadyAwarded: wasAwarded,
    awardedSp: wasAwarded ? completion.awardedSp : awarded ? awardedSp : 0,
    balance,
    commitments,
  });
});

// Student's own progress (read-only: which items are done + award status).
export const mine = asyncHandler(async (req, res) => {
  ensureGeneric(req.activity);
  const completion = await GenericCompletion.findOne({ activityId: req.activity._id, userId: req.user.id }).lean();
  res.json({ completion: completion ?? { completed: [], awarded: false, awardedSp: 0 } });
});
