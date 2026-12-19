import { z } from 'zod';

export const submitGenericSchema = z.object({
  body: z.object({
    completed: z.array(z.number().int().min(0)).optional(),
  }),
});
