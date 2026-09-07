import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { ChecklistRecord } from '../models/ChecklistRecord.js';
import { submitCompletion } from '../plugins/checklist/index.js';
import { evaluateCommitments } from '../services/commitments.js';

function ensureChecklist(req) {
  if (req.activity.type !== 'checklist') throw ApiError.badRequest('Not a checklist activity');
  if (!req.course.enabledModules.includes('checklist')) {
    throw ApiError.forbidden('The Checklist module is not enabled for this course');
  }
}

export const myChecklist = asyncHandler(async (req, res) => {
  ensureChecklist(req);
  const record = await ChecklistRecord.findOne({ activityId: req.activity._id, userId: req.user.id }).lean();
  res.json({ completed: record?.completed ?? [], awardedSp: record?.awardedSp ?? 0 });
});

export const submitChecklist = asyncHandler(async (req, res) => {
  ensureChecklist(req);
  if (req.activity.status === 'closed') throw ApiError.badRequest('This activity is closed');

  const result = await submitCompletion({ activity: req.activity, userId: req.user.id, completed: req.body.completed });
  // Earning SP here may fulfil a pledged commitment on this activity — pay it now.
  const commitments = await evaluateCommitments(req.activity, req.user.id);
  res.json({ ...result, commitments });
});
