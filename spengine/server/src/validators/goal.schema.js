import { z } from 'zod';

export const createGoalSchema = z.object({
  body: z.object({
    type: z.enum(['reachSp', 'completeActivities']),
    title: z.string().trim().min(1).max(160),
    target: z.coerce.number().int().min(1).max(1000000),
    deadline: z.coerce.date().optional(),
  }),
});
