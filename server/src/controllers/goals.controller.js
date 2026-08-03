import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { Goal } from '../models/Goal.js';
import { goalProgress, evaluateAndListGoals } from '../services/goals.js';

const MAX_ACTIVE_GOALS = 5;

export const createGoal = asyncHandler(async (req, res) => {
  const { type, title, target, deadline } = req.body;

  const progress = await goalProgress(req.course._id, req.user.id);
  if ((progress[type] ?? 0) >= target) {
    throw ApiError.badRequest('That target is already met — set a higher one');
  }
  const activeCount = await Goal.countDocuments({ courseId: req.course._id, userId: req.user.id, status: 'active' });
  if (activeCount >= MAX_ACTIVE_GOALS) throw ApiError.badRequest(`You already have ${MAX_ACTIVE_GOALS} active goals`);

  const goal = await Goal.create({ courseId: req.course._id, userId: req.user.id, type, title, target, deadline });
  res.status(201).json({ goal: { ...goal.toJSON(), progress: progress[type] ?? 0 } });
});

// Lists the caller's goals with live progress, auto-achieving + paying any that hit target.
export const listGoals = asyncHandler(async (req, res) => {
  const items = await evaluateAndListGoals(req.course._id, req.user.id, req.user.id);
  res.json({ items });
});

export const abandonGoal = asyncHandler(async (req, res) => {
  const r = await Goal.updateOne(
    { _id: req.params.goalId, courseId: req.course._id, userId: req.user.id, status: 'active' },
    { $set: { status: 'abandoned' } }
  );
  if (r.matchedCount === 0) throw ApiError.notFound('Active goal not found');
  res.json({ ok: true });
});
