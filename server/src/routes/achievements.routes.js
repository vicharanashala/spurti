import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { buildAchievementState } from '../services/achievements.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { Course } from '../models/Course.js';

// All built-in achievement category keys the teacher can toggle.
const ACHIEVEMENT_KEYS = ['level', 'sp', 'activities', 'goals', 'faq', 'faqAccepted', 'champion:sp', 'champion:attendance', 'champion:poll', 'champion:faq'];

const router = Router({ mergeParams: true });

// Student: get my achievement state for this course
router.get(
  '/me',
  requireCourseRole('teacher', 'student'),
  asyncHandler(async (req, res) => {
    const state = await buildAchievementState(
      req.course._id,
      req.user.id,
      req.course.timezone,
      req.course.enabledAchievements
    );
    res.json(state);
  })
);

// Teacher: get which achievement categories are enabled for this course
router.get(
  '/config',
  requireCourseRole('teacher'),
  asyncHandler(async (req, res) => {
    const course = await Course.findById(req.course._id).select('enabledAchievements').lean();
    const enabled = course?.enabledAchievements;
    // Empty array or missing = all categories enabled (safe default).
    const categories = ACHIEVEMENT_KEYS.map((key) => ({
      key,
      enabled: !enabled || enabled.length === 0 || enabled.includes(key),
    }));
    res.json({ categories });
  })
);

// Teacher: update which achievement categories are enabled
router.patch(
  '/config',
  requireCourseRole('teacher'),
  asyncHandler(async (req, res) => {
    const { enabledKeys } = req.body;
    if (!Array.isArray(enabledKeys)) {
      return res.status(400).json({ error: 'enabledKeys must be an array of strings' });
    }
    // Only allow valid keys.
    const valid = enabledKeys.filter((k) => ACHIEVEMENT_KEYS.includes(k));
    await Course.updateOne(
      { _id: req.course._id },
      { $set: { enabledAchievements: valid } }
    );
    const categories = ACHIEVEMENT_KEYS.map((key) => ({
      key,
      enabled: valid.includes(key),
    }));
    res.json({ categories });
  })
);

export default router;
