import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a user id');

export const requestEndorsementSchema = z.object({
  body: z.object({
    item: z.string().trim().min(1).max(200),
    mentorId: objectId,
  }),
});

export const respondEndorsementSchema = z.object({
  body: z.object({
    decision: z.enum(['approve', 'decline']),
    note: z.string().trim().max(1000).optional(),
  }),
});

// No body = just materialize the roots already declared in the activity config.
export const seedRootSchema = z.object({
  body: z
    .object({ item: z.string().trim().min(1).max(200), userId: objectId })
    .partial()
    .refine((b) => (b.item == null) === (b.userId == null), { message: 'give both item and userId, or neither' }),
});
