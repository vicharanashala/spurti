import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId');

// Teacher creates/updates an AGS line item for one activity.
export const lineItemSchema = z.object({
  body: z.object({
    activityId: objectId,
    label: z.string().trim().min(1).max(160).optional(),
    scoreMaximum: z.coerce.number().int().positive().max(100000).optional(),
  }),
});

// Teacher posts earned SP to the LMS gradebook for one activity.
export const scoresSchema = z.object({
  body: z.object({
    activityId: objectId,
    userId: objectId.optional(), // restrict passback to one student
  }),
});
