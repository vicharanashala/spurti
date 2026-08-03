import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { validate } from '../middleware/validate.js';
import { loadActivity } from '../controllers/activities.controller.js';
import { submitSchema, gradeSchema } from '../validators/peer.schema.js';
import { submit, mine, gradeReview, assign, finalize, overview } from '../controllers/peer.controller.js';

// Mounted at /courses/:courseId/activities/:activityId/peer (mergeParams).
const router = Router({ mergeParams: true });

// Student workflow
router.post('/submit', requireCourseRole('student'), loadActivity, validate(submitSchema), submit);
router.get('/mine', requireCourseRole('student'), loadActivity, mine);
router.post('/reviews/:reviewId', requireCourseRole('student'), loadActivity, validate(gradeSchema), gradeReview);

// Teacher workflow
router.post('/assign', requireCourseRole('teacher'), loadActivity, assign);
router.post('/finalize', requireCourseRole('teacher'), loadActivity, finalize);
router.get('/overview', requireCourseRole('teacher'), loadActivity, overview);

export default router;
