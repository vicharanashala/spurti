import { z } from 'zod';

// Peer review is a WORKFLOW plugin: it owns a multi-phase process (submit → review →
// finalized) with dedicated routes, rather than a single CSV/manual ingest. The registry
// still holds its config schema so the generic activity controller validates config.
export const configSchema = z.object({
  prompt: z.string().trim().min(1).max(4000),
  reviewersPerSubmission: z.number().int().min(1).max(10).default(3),
  authorMaxSp: z.number().int().min(0).max(1000).default(10), // SP at a perfect 5-star mean
  reviewerSp: z.number().int().min(0).max(1000).default(3), // SP per surviving (non-outlier) review
  rejectThreshold: z.number().min(0.1).max(5).default(1.5), // star deviation from median → outlier
});

export const peerReviewPlugin = {
  type: 'peerReview',
  name: 'Peer Review',
  description:
    'Students submit work and blind-review each other on a 1–5 scale. Grades are averaged with outlier rejection; authors earn SP by rating, reviewers earn SP for honest reviews.',
  kind: 'workflow',
  ingestModes: [],
  configSchema,
  defaultConfig: { reviewersPerSubmission: 3, authorMaxSp: 10, reviewerSp: 3, rejectThreshold: 1.5 },
};

export default peerReviewPlugin;
