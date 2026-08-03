import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { myCommitments } from '../controllers/commitments.controller.js';

// Mounted at /courses/:courseId/commitments — the student's own pledges across the course.
const router = Router({ mergeParams: true });
router.get('/me', requireCourseRole('student'), myCommitments);

export default router;
