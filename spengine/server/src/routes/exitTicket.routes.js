import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { validate } from '../middleware/validate.js';
import { loadActivity } from '../controllers/activities.controller.js';
import { submitExitTicketSchema } from '../validators/exitTicket.schema.js';
import { submit, mine } from '../controllers/exitTicket.controller.js';

// Mounted at /courses/:courseId/activities/:activityId/exit-ticket (mergeParams).
const router = Router({ mergeParams: true });

router.post('/submit', requireCourseRole('student'), loadActivity, validate(submitExitTicketSchema), submit);
router.get('/mine', requireCourseRole('student'), loadActivity, mine);

export default router;
