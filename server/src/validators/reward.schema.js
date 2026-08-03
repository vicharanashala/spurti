import { z } from 'zod';

export const createRewardSchema = z.object({
  body: z.object({
    title: z.string().trim().min(1).max(140),
    description: z.string().trim().max(1000).optional(),
    emoji: z.string().max(8).optional(),
    costSp: z.coerce.number().int().min(1).max(1000000),
    stock: z.coerce.number().int().min(0).nullable().optional(),
    limitPerStudent: z.coerce.number().int().min(1).nullable().optional(),
    autoFulfill: z.boolean().optional(),
  }),
});

export const updateRewardSchema = z.object({
  body: z
    .object({
      title: z.string().trim().min(1).max(140).optional(),
      description: z.string().trim().max(1000).optional(),
      emoji: z.string().max(8).optional(),
      costSp: z.coerce.number().int().min(1).max(1000000).optional(),
      stock: z.coerce.number().int().min(0).nullable().optional(),
      limitPerStudent: z.coerce.number().int().min(1).nullable().optional(),
      autoFulfill: z.boolean().optional(),
      active: z.boolean().optional(),
    })
    .refine((b) => Object.keys(b).length > 0, { message: 'No fields to update' }),
});

export const listRedemptionsSchema = z.object({
  query: z.object({
    status: z.enum(['pending', 'fulfilled', 'cancelled']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  }),
});
