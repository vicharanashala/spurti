import { z } from 'zod';

export const listUsersSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    role: z.enum(['admin', 'teacher', 'student']).optional(),
  }),
});

// Global admin analytics. `days` controls the look-back window for time-series; bounded so
// a typo can't request an unbounded aggregation.
export const analyticsSchema = z.object({
  query: z.object({
    days: z.coerce.number().int().min(1).max(365).default(30),
  }),
});
