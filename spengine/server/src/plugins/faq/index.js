import { z } from 'zod';
import { FaqRecord } from '../../models/FaqRecord.js';

// FAQ is a CONNECTOR plugin: activities are created by syncing the Yaksha FAQ Portal's
// community contributions (posts + answers) for a batch. SP is banded by contribution quality.
export const configSchema = z.object({
  batchId: z.string().optional(),
  batchLabel: z.string().optional(),
  portalUrl: z.string().optional(),
});

async function results(activity) {
  return FaqRecord.aggregate([
    { $match: { activityId: activity._id } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $project: {
      userId: 1, postsCount: 1, answersCount: 1, acceptedAnswers: 1,
      upvotesReceived: 1, totalScore: 1, awardedSp: 1, 'u.name': 1, 'u.email': 1,
    } },
    { $sort: { awardedSp: -1, totalScore: -1 } },
  ]);
}

export const faqPlugin = {
  type: 'faq',
  name: 'FAQ Contributions',
  description:
    'Sync community contributions from the Yaksha FAQ Portal. Students earn SP for posts, answers, accepted answers, and upvotes.',
  kind: 'connector',
  connector: 'faq',
  ingestModes: [],
  configSchema,
  defaultConfig: {},
  results,
};

export default faqPlugin;
