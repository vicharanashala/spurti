import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { getLtiStatus } from '../controllers/ltiCourse.controller.js';

// Mounted at /courses/:courseId/lti (mergeParams). requireAuth already ran on the parent
// courses router.
const router = Router({ mergeParams: true });

// Teacher view of the LTI connection (mapping + service URLs + last syncs + activities).
router.get('/status', requireCourseRole('teacher'), getLtiStatus);

export default router;
