import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { validate } from '../middleware/validate.js';
import { createGoalSchema } from '../validators/goal.schema.js';
import { createGoal, listGoals, abandonGoal } from '../controllers/goals.controller.js';

// Mounted at /courses/:courseId/goals. Goals are student-owned.
const router = Router({ mergeParams: true });

router.get('/', requireCourseRole('student'), listGoals);
router.post('/', requireCourseRole('student'), validate(createGoalSchema), createGoal);
router.delete('/:goalId', requireCourseRole('student'), abandonGoal);

export default router;
