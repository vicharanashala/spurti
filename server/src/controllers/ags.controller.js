import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { Activity } from '../models/Activity.js';
import { ensureLineItem, syncActivityScores } from '../services/ags.js';

// Teacher-triggered AGS line item creation/update for one activity (Phase C). Creates a
// gradebook line item in the LMS (or updates it on re-runs) and records its id on the
// activity so score posts target the same line item.
export const createLineItem = asyncHandler(async (req, res) => {
  const activity = await Activity.findOne({ _id: req.body.activityId, courseId: req.course._id });
  if (!activity) throw ApiError.notFound('Activity not found in this course');

  const lineItem = await ensureLineItem({
    course: req.course,
    activity,
    label: req.body.label,
    scoreMaximum: req.body.scoreMaximum,
  });
  res.json({ ok: true, lineItem });
});

// Teacher-triggered grade passback: push each student's earned SP for an activity to the
// LMS gradebook. scoreGiven is derived from the SpTransaction ledger; re-runs are safe
// (the LMS result is idempotent by userId + line item).
export const postScores = asyncHandler(async (req, res) => {
  const activity = await Activity.findOne({ _id: req.body.activityId, courseId: req.course._id });
  if (!activity) throw ApiError.notFound('Activity not found in this course');

  const result = await syncActivityScores({
    course: req.course,
    activity,
    onlyUserId: req.body.userId,
  });
  res.json({ ok: true, ...result });
});
