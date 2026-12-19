import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { validate } from '../middleware/validate.js';
import { spBankSchema } from '../validators/sp.schema.js';
import { mySpBank } from '../controllers/sp.controller.js';

// Mounted at /courses/:courseId/sp-bank (mergeParams). Read-only student view of their
// own SP ledger — the append-only SpTransaction store is the source of truth.
const router = Router({ mergeParams: true });

router.get('/mine', requireCourseRole('student'), validate(spBankSchema), mySpBank);

export default router;
