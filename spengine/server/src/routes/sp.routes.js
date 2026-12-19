import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { validate } from '../middleware/validate.js';
import { awardSchema, listTxnSchema } from '../validators/sp.schema.js';
import { awardSp, mySp, memberSp, listTransactions } from '../controllers/sp.controller.js';

// Mounted at /courses/:courseId/sp (mergeParams to see :courseId). requireAuth already ran
// on the parent courses router; each route adds its own course-role gate.
const router = Router({ mergeParams: true });

router.post('/award', requireCourseRole('teacher'), validate(awardSchema), awardSp);
router.get('/me', requireCourseRole('teacher', 'student'), mySp);
router.get('/transactions', requireCourseRole('teacher'), validate(listTxnSchema), listTransactions);
router.get('/members/:userId', requireCourseRole('teacher'), memberSp);

export default router;
