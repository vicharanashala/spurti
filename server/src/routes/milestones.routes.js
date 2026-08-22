import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { Milestone } from '../models/Milestone.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router({ mergeParams: true });

// Teacher: list all milestones for this course
router.get(
  '/',
  requireCourseRole('teacher'),
  asyncHandler(async (req, res) => {
    const items = await Milestone.find({ courseId: req.course._id }).sort({ createdAt: -1 }).lean();
    res.json({ items });
  })
);

// Teacher: create a milestone
router.post(
  '/',
  requireCourseRole('teacher'),
  asyncHandler(async (req, res) => {
    const { title, description, icon, triggerType, triggerValue } = req.body;
    if (!title || !triggerType || triggerValue == null) {
      throw ApiError.badRequest('title, triggerType, and triggerValue are required');
    }
    const milestone = await Milestone.create({
      courseId: req.course._id,
      title,
      description: description || '',
      icon: icon || '🏆',
      triggerType,
      triggerValue: Number(triggerValue),
      createdBy: req.user.id,
    });
    res.status(201).json({ milestone });
  })
);

// Teacher: update a milestone
router.patch(
  '/:milestoneId',
  requireCourseRole('teacher'),
  asyncHandler(async (req, res) => {
    const milestone = await Milestone.findOneAndUpdate(
      { _id: req.params.milestoneId, courseId: req.course._id },
      { $set: req.body },
      { new: true, runValidators: true }
    );
    if (!milestone) throw ApiError.notFound('Milestone not found');
    res.json({ milestone });
  })
);

// Teacher: delete a milestone
router.delete(
  '/:milestoneId',
  requireCourseRole('teacher'),
  asyncHandler(async (req, res) => {
    const milestone = await Milestone.findOneAndDelete({ _id: req.params.milestoneId, courseId: req.course._id });
    if (!milestone) throw ApiError.notFound('Milestone not found');
    res.json({ ok: true });
  })
);

export default router;
