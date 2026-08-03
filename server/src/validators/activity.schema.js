import { z } from 'zod';

// Only the generic envelope is validated here; the plugin's own configSchema validates
// `config` in the controller (each plugin owns its config shape).
export const createActivitySchema = z.object({
  body: z.object({
    type: z.string().min(1).max(64),
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().max(2000).optional(),
    config: z.record(z.any()).optional(),
    status: z.enum(['draft', 'open', 'closed']).optional(),
  }),
});

export const updateActivitySchema = z.object({
  body: z
    .object({
      title: z.string().trim().min(1).max(160).optional(),
      description: z.string().trim().max(2000).optional(),
      status: z.enum(['draft', 'open', 'closed']).optional(),
      config: z.record(z.any()).optional(),
      commitments: z
        .object({
          enabled: z.boolean().optional(),
          bonusSp: z.coerce.number().int().min(0).max(10000).optional(),
          thresholdSp: z.coerce.number().int().min(0).max(10000).optional(),
          closeAt: z.coerce.date().nullable().optional(),
        })
        .optional(),
    })
    .refine((b) => Object.keys(b).length > 0, { message: 'No fields to update' }),
});

export const listActivitiesSchema = z.object({
  query: z.object({
    type: z.string().optional(),
    status: z.enum(['draft', 'open', 'closed']).optional(),
  }),
});
