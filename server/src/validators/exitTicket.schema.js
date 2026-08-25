import { z } from 'zod';

export const submitExitTicketSchema = z.object({
  body: z.object({
    answers: z.record(z.any()).optional(),
  }),
});
