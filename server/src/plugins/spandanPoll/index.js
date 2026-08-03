import { z } from 'zod';
import { SpandanRecord } from '../../models/SpandanRecord.js';

// Spandan is a CONNECTOR plugin: its activities are created by syncing the Spandan Research
// Session API (one activity per session/roomId), not by a teacher's "+ activity" form. The
// config here just holds the synced session metadata.
export const configSchema = z.object({
  roomId: z.string().optional(),
  date: z.string().optional(),
  maxPoints: z.number().optional(),
  topPoints: z.number().optional(),
  totalQuestions: z.number().optional(),
});

async function results(activity) {
  return SpandanRecord.aggregate([
    { $match: { activityId: activity._id } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $project: { userId: 1, pointsEarned: 1, correctnessPct: 1, awardedSp: 1, 'u.name': 1, 'u.email': 1 } },
    { $sort: { awardedSp: -1, correctnessPct: -1 } },
  ]);
}

export const spandanPollPlugin = {
  type: 'spandanPoll',
  name: 'Spandan Polls',
  description:
    'Sync poll sessions from the Spandan Research API. Each session awards banded SP by correctness (points ÷ max, or ÷ the day top).',
  kind: 'connector',
  connector: 'spandan',
  ingestModes: [],
  configSchema,
  defaultConfig: {},
  results,
};

export default spandanPollPlugin;
