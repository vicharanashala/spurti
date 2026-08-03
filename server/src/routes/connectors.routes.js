import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { getConnector, putConnector, syncConnector } from '../controllers/connectors.controller.js';

// Mounted at /courses/:courseId/connectors — teacher-only external data sources.
const router = Router({ mergeParams: true });

router.get('/:type', requireCourseRole('teacher'), getConnector);
router.put('/:type', requireCourseRole('teacher'), putConnector);
router.post('/:type/sync', requireCourseRole('teacher'), syncConnector);

export default router;
