import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { getIntegrationStatus, rotateIntegrationKey, revokeIntegrationKey } from '../controllers/integration.controller.js';

// Teacher-side push-Integration key management, mounted at /courses/:courseId/integration.
// (The public ingest endpoint lives at /api/integration/:courseId/ingest and is key-authed.)
const router = Router({ mergeParams: true });

router.get('/', requireCourseRole('teacher'), getIntegrationStatus);
router.post('/key', requireCourseRole('teacher'), rotateIntegrationKey);
router.delete('/key', requireCourseRole('teacher'), revokeIntegrationKey);

export default router;
