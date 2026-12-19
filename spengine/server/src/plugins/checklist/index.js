import { z } from 'zod';
import { Activity } from '../../models/Activity.js';
import { ChecklistRecord } from '../../models/ChecklistRecord.js';
import { awardMany } from '../../services/ledger.js';

// A teacher-defined list of questions/assignments plus the minimum a student must finish.
// Students tick items off themselves; crossing `minRequired` pays `sp` once.
export const configSchema = z
  .object({
    items: z.array(z.string().trim().min(1).max(300)).min(1).max(200),
    minRequired: z.coerce.number().int().min(1),
    sp: z.coerce.number().int().min(1).max(10000).default(10),
  })
  .refine((c) => c.minRequired <= c.items.length, {
    message: 'minRequired cannot exceed the number of items',
    path: ['minRequired'],
  });

/**
 * Record a student's completed items and award SP if they've reached the minimum.
 *
 * `$max` on awardedSp keeps the award monotonic — un-ticking an item never claws SP back
 * (SP is positive-only). The pre-image of the same atomic update tells us what was already
 * paid, so the delta is race-free and re-submitting an unchanged state posts nothing.
 */
export async function submitCompletion({ activity, userId, completed }) {
  const cfg = configSchema.parse(activity.config ?? {});
  const items = [...new Set(completed)].filter((i) => i >= 0 && i < cfg.items.length).sort((a, b) => a - b);
  const earned = items.length >= cfg.minRequired ? cfg.sp : 0;

  const prev = await ChecklistRecord.findOneAndUpdate(
    { activityId: activity._id, userId },
    { $set: { courseId: activity.courseId, completed: items }, $max: { awardedSp: earned } },
    { upsert: true, new: false }
  ).lean();

  const awardedSp = Math.max(earned, prev?.awardedSp ?? 0);
  const delta = awardedSp - (prev?.awardedSp ?? 0);

  if (delta > 0) {
    await awardMany({
      courseId: activity.courseId, activityId: activity._id, type: 'activity', source: 'checklist',
      reason: `Checklist: ${activity.title}`, createdBy: userId,
      awards: [{ userId, amount: delta }],
    });
    await Activity.updateOne({ _id: activity._id }, {
      $inc: { 'stats.awardedStudents': 1, 'stats.totalSp': delta },
      $set: { 'stats.lastIngestAt': new Date() },
    });
  }

  return {
    completed: items,
    completedCount: items.length,
    required: cfg.minRequired,
    total: cfg.items.length,
    awardedSp,
    spAwarded: delta, // 0 on an unchanged re-submit
  };
}

// Per-student progress for the teacher's activity view.
async function results(activity) {
  return ChecklistRecord.aggregate([
    { $match: { activityId: activity._id } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $project: { userId: 1, completedCount: { $size: '$completed' }, awardedSp: 1, 'u.name': 1, 'u.email': 1 } },
    { $sort: { completedCount: -1 } },
  ]);
}

export const checklistPlugin = {
  type: 'checklist',
  name: 'Checklist',
  description:
    'A list of questions/assignments a student works through at their own pace. Completing at least the required number earns a flat SP award.',
  kind: 'datasource',
  ingestModes: [], // students self-report; there is no teacher import
  configSchema,
  defaultConfig: { minRequired: 1, sp: 10 },
  results,
};

export default checklistPlugin;
