import { z } from 'zod';

// Completed items are indexes into the activity's configured `items`; the plugin drops
// any that are out of range.
export const submitChecklistSchema = z.object({
  body: z.object({
    completed: z.array(z.coerce.number().int().min(0)).max(200),
  }),
});
