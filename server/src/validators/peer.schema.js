import { z } from 'zod';

export const submitSchema = z.object({
  body: z
    .object({
      content: z.string().trim().max(20000).optional(),
      link: z.string().trim().max(2000).optional(),
    })
    .refine((b) => (b.content && b.content.length) || (b.link && b.link.length), {
      message: 'Provide content or a link',
    }),
});

export const gradeSchema = z.object({
  body: z.object({
    stars: z.coerce.number().int().min(1).max(5),
    comment: z.string().trim().max(2000).optional(),
  }),
});
