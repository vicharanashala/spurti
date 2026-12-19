import { z } from 'zod';

const ratingSchema = z.number().int().min(1).max(5);
const textSchema = z.string().trim().max(2000);

// answers is an object whose values correspond to question types:
//   • rating questions → integer 1–5
//   • text questions  → string (max 2000 chars)
//   • choice questions → string (one of the options)
//   • unanswered     → undefined / omitted
export const submitExitTicketSchema = z.object({
  body: z.object({
    answers: z.record(z.union([ratingSchema, textSchema])).optional(),
  }),
});
