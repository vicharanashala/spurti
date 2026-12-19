import { z } from 'zod';
import { GenericCompletion } from '../../models/GenericCompletion.js';

// Generic activities are a SUBMIT-AND-AWARD datasource plugin: the teacher lists the
// questions/assignments ("items") and the minimum a student must finish; completing >=
// minimum awards fixed SP once. Positive-only: fewer than minimum earns nothing, and no
// SP is ever clawed back.
export const configSchema = z
  .object({
    items: z.array(z.string().trim().min(1).max(500)).min(1).max(100),
    minimum: z.number().int().min(1).max(100),
    spOnCompletion: z.number().int().min(0).max(10000).default(5),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.minimum > cfg.items.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'minimum cannot exceed the number of items', path: ['minimum'] });
    }
  });

// Per-student progress for the teacher's activity view.
async function results(activity) {
  return GenericCompletion.aggregate([
    { $match: { activityId: activity._id } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    {
      $project: {
        userId: 1,
        completed: 1,
        itemCount: { $size: '$completed' },
        awarded: 1,
        awardedSp: 1,
        completedAt: 1,
        'u.name': 1,
        'u.email': 1,
      },
    },
    { $sort: { completedAt: -1 } },
  ]);
}

export const genericPlugin = {
  type: 'generic',
  name: 'Generic Activity',
  description:
    'A checklist of questions/assignments students work through in-app; finishing at least the minimum earns fixed SP once.',
  kind: 'datasource',
  ingestModes: [],
  configSchema,
  defaultConfig: { items: ['Task 1'], minimum: 1, spOnCompletion: 5 },
  results,
};

export default genericPlugin;
