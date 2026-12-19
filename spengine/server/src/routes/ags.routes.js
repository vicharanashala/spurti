import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { validate } from '../middleware/validate.js';
import { lineItemSchema, scoresSchema } from '../validators/ags.schema.js';
import { createLineItem, postScores } from '../controllers/ags.controller.js';

// Mounted at /courses/:courseId/ags (mergeParams). requireAuth already ran on the parent
// courses router.
const router = Router({ mergeParams: true });

// Teacher-triggered AGS gradebook passback (Phase C).
router.post('/lineitems', requireCourseRole('teacher'), validate(lineItemSchema), createLineItem);
router.post('/scores', requireCourseRole('teacher'), validate(scoresSchema), postScores);

export default router;
