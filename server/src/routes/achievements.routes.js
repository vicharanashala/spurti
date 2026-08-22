import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { buildAchievementState } from '../services/achievements.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router({ mergeParams: true });

// Student: get my achievement state for this course
router.get(
  '/me',
  requireCourseRole('teacher', 'student'),
  asyncHandler(async (req, res) => {
    const state = await buildAchievementState(req.course._id, req.user.id);
    res.json(state);
  })
);

export default router;
