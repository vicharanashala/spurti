import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { validate } from '../middleware/validate.js';
import { loadActivity } from '../controllers/activities.controller.js';
import { requestEndorsementSchema, respondEndorsementSchema, seedRootSchema } from '../validators/endorsement.schema.js';
import { mine, request, respond, overview, seed, ranks } from '../controllers/endorsement.controller.js';

// Mounted at /courses/:courseId/activities/:activityId/endorsement (mergeParams).
const router = Router({ mergeParams: true });

// Student: ask a holder to check you, and answer the requests addressed to you.
router.get('/mine', requireCourseRole('student'), loadActivity, mine);
router.post('/request', requireCourseRole('student'), loadActivity, validate(requestEndorsementSchema), request);
router.post('/requests/:requestId', requireCourseRole('student'), loadActivity, validate(respondEndorsementSchema), respond);

// Teacher: seed/adjust the root holders and watch the graph.
router.post('/roots', requireCourseRole('teacher'), loadActivity, validate(seedRootSchema), seed);
router.get('/overview', requireCourseRole('teacher'), loadActivity, overview);

// Read-only centrality display — open to both roles, affects nothing.
router.get('/ranks', requireCourseRole('teacher', 'student'), loadActivity, ranks);

export default router;
