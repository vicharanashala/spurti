import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { Announcement } from '../models/Announcement.js';
import { Membership } from '../models/Membership.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { emitAnnouncementNew } from '../realtime/io.js';

const router = Router({ mergeParams: true });

// Teacher: list own announcements for this course (includes inactive)
router.get(
  '/',
  requireCourseRole('teacher'),
  asyncHandler(async (req, res) => {
    const items = await Announcement.find({ courseId: req.course._id, createdBy: req.user.id })
      .sort({ createdAt: -1 })
      .lean();
    // Get total student count for read-rate
    const studentCount = await Membership.countDocuments({ courseId: req.course._id, role: 'student', status: 'active' });
    const shaped = items.map((a) => ({
      ...a,
      readCount: (a.readBy ?? []).length,
      readRate: studentCount > 0 ? Math.round(((a.readBy ?? []).length / studentCount) * 100) : 0,
    }));
    res.json({ items: shaped });
  })
);

// Teacher: create an announcement
router.post(
  '/',
  requireCourseRole('teacher'),
  asyncHandler(async (req, res) => {
    const { title, body } = req.body;
    if (!title?.trim() || !body?.trim()) {
      throw ApiError.badRequest('title and body are required');
    }
    const announcement = await Announcement.create({
      courseId: req.course._id,
      title: title.trim().slice(0, 200),
      body: body.trim().slice(0, 5000),
      createdBy: req.user.id,
    });
    emitAnnouncementNew({
      courseId: req.course._id,
      announcement: { _id: announcement._id, title: announcement.title, body: announcement.body, createdAt: announcement.createdAt },
    });
    res.status(201).json({ announcement: { ...announcement.toJSON(), readCount: 0, readRate: 0 } });
  })
);

// Teacher: soft-delete (deactivate) an announcement
router.delete(
  '/:announcementId',
  requireCourseRole('teacher'),
  asyncHandler(async (req, res) => {
    const r = await Announcement.findOneAndUpdate(
      { _id: req.params.announcementId, courseId: req.course._id, createdBy: req.user.id },
      { $set: { active: false } }
    );
    if (!r) throw ApiError.notFound('Announcement not found');
    res.json({ ok: true });
  })
);

// Teacher: reactivate an announcement
router.post(
  '/:announcementId/activate',
  requireCourseRole('teacher'),
  asyncHandler(async (req, res) => {
    const r = await Announcement.findOneAndUpdate(
      { _id: req.params.announcementId, courseId: req.course._id, createdBy: req.user.id },
      { $set: { active: true } }
    );
    if (!r) throw ApiError.notFound('Announcement not found');
    res.json({ ok: true });
  })
);

// Student: list active announcements (newest first)
router.get(
  '/student',
  requireCourseRole('student'),
  asyncHandler(async (req, res) => {
    const items = await Announcement.find({ courseId: req.course._id, active: true })
      .sort({ createdAt: -1 })
      .lean();
    const uid = req.user.id;
    const shaped = items.map((a) => ({
      _id: a._id,
      title: a.title,
      body: a.body,
      createdBy: a.createdBy,
      createdAt: a.createdAt,
      read: (a.readBy ?? []).some((id) => id.toString() === uid),
    }));
    res.json({ items: shaped });
  })
);

// Student: mark an announcement as read ("Got it")
router.post(
  '/:announcementId/read',
  requireCourseRole('student'),
  asyncHandler(async (req, res) => {
    const r = await Announcement.updateOne(
      { _id: req.params.announcementId, courseId: req.course._id, active: true, readBy: { $ne: req.user.id } },
      { $addToSet: { readBy: req.user.id } }
    );
    if (r.matchedCount === 0) {
      const exists = await Announcement.exists({ _id: req.params.announcementId, courseId: req.course._id, active: true });
      if (!exists) throw ApiError.notFound('Announcement not found');
    }
    res.json({ ok: true });
  })
);

// Student: count unread active announcements
router.get(
  '/unread-count',
  requireCourseRole('student'),
  asyncHandler(async (req, res) => {
    const count = await Announcement.countDocuments({
      courseId: req.course._id,
      active: true,
      readBy: { $ne: req.user.id },
    });
    res.json({ count });
  })
);

export default router;
