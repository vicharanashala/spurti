import { z } from 'zod';
import { VibeRecord } from '../../models/VibeRecord.js';

// Vibe is a CONNECTOR plugin: one activity per Vibe course/version, created by syncing the
// Vibe leaderboard API. A student may have several Vibe courses (several activities).
export const configSchema = z.object({
  vibeCourseId: z.string().optional(),
  versionId: z.string().optional(),
  label: z.string().optional(),
});

async function results(activity) {
  return VibeRecord.aggregate([
    { $match: { activityId: activity._id } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $project: { userId: 1, completionPct: 1, awardedSp: 1, 'u.name': 1, 'u.email': 1 } },
    { $sort: { completionPct: -1 } },
  ]);
}

export const vibeCoursePlugin = {
  type: 'vibeCourse',
  name: 'Vibe Course',
  description:
    'Sync self-paced Vibe video-course completion. Each course awards banded SP by completion %. Supports multiple courses per student; token or offline import (public API is auth-gated).',
  kind: 'connector',
  connector: 'vibe',
  ingestModes: [],
  configSchema,
  defaultConfig: {},
  results,
};

export default vibeCoursePlugin;
