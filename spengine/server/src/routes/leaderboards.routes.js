import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { getWeekly, getSeason, getAllTime, getLeague, toggleHide, runReset } from '../controllers/leaderboards.controller.js';

// Mounted at /courses/:courseId/leaderboards.
const router = Router({ mergeParams: true });

const member = requireCourseRole('teacher', 'student');
router.get('/weekly', member, getWeekly);
router.get('/season', member, getSeason);
router.get('/alltime', member, getAllTime);
router.get('/league', member, getLeague);

router.patch('/hide', requireCourseRole('student'), toggleHide);
router.post('/reset', requireCourseRole('teacher'), runReset);

export default router;
