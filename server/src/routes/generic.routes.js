import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { validate } from '../middleware/validate.js';
import { loadActivity } from '../controllers/activities.controller.js';
import { submitGenericSchema } from '../validators/generic.schema.js';
import { submit, mine } from '../controllers/generic.controller.js';

// Mounted at /courses/:courseId/activities/:activityId/generic (mergeParams).
const router = Router({ mergeParams: true });

router.post('/submit', requireCourseRole('student'), loadActivity, validate(submitGenericSchema), submit);
router.get('/mine', requireCourseRole('student'), loadActivity, mine);

export default router;
