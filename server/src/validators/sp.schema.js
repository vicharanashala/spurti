import { z } from 'zod';

// Discretionary awards are positive-only (SDT: no punitive deductions). Recipient may be
// given by userId (from the members list) or by email.
export const awardSchema = z.object({
  body: z
    .object({
      userId: z.string().length(24).optional(),
      email: z.string().email().optional(),
      amount: z.coerce.number().int().positive().max(100000),
      reason: z.string().trim().min(1, 'Reason is required').max(500),
      idempotencyKey: z.string().min(6).max(200).optional(),
    })
    .refine((b) => b.userId || b.email, { message: 'Provide userId or email' }),
});

export const listTxnSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    userId: z.string().length(24).optional(),
    type: z.string().optional(),
  }),
});
