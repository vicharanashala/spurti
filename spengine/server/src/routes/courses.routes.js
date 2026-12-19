import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { requireCourseRole } from '../middleware/courseAccess.js';
import spRoutes from './sp.routes.js';
import spBankRoutes from './spBank.routes.js';
import activityRoutes from './activities.routes.js';
import goalRoutes from './goals.routes.js';
import commitmentRoutes from './commitments.routes.js';
import leaderboardRoutes from './leaderboards.routes.js';
import journeyRoutes from './journey.routes.js';

import connectorRoutes from './connectors.routes.js';
import courseIntegrationRoutes from './courseIntegration.routes.js';
import agsRoutes from './ags.routes.js';
import ltiCourseRoutes from './ltiCourse.routes.js';
import achievementRoutes from './achievements.routes.js';
import milestoneRoutes from './milestones.routes.js';
import announcementRoutes from './announcements.routes.js';
import { validate } from '../middleware/validate.js';
import {
  createCourseSchema,
  updateCourseSchema,
  listCoursesSchema,
  listMembersSchema,
  enrollSchema,
} from '../validators/course.schema.js';
import {
  createCourse,
  listCourses,
  getCourse,
  updateCourse,
  listMembers,
  enrollMembers,
  removeMember,
} from '../controllers/courses.controller.js';
import { syncCourseRoster } from '../controllers/nrps.controller.js';

const router = Router();
router.use(requireAuth); // every course route requires a signed-in user

// Only teachers/admins may create a course; any authenticated user may list their own.
router.post('/', requireRole('teacher', 'admin'), validate(createCourseSchema), createCourse);
router.get('/', validate(listCoursesSchema), listCourses);

// Course-scoped from here: requireCourseRole loads the course + the caller's membership.
router.get('/:courseId', requireCourseRole('teacher', 'student'), getCourse);
router.patch('/:courseId', requireCourseRole('teacher'), validate(updateCourseSchema), updateCourse);

router.get('/:courseId/members', requireCourseRole('teacher'), validate(listMembersSchema), listMembers);
router.post('/:courseId/members', requireCourseRole('teacher'), validate(enrollSchema), enrollMembers);
router.delete('/:courseId/members/:userId', requireCourseRole('teacher'), removeMember);
// Teacher-triggered LTI NRPS roster sync (Phase B).
router.post('/:courseId/members/nrps', requireCourseRole('teacher'), syncCourseRoster);
// Teacher-triggered LTI AGS gradebook passback (Phase C).
router.use('/:courseId/ags', agsRoutes);
// Teacher view of the course's LTI connection (Phase A-C status).
router.use('/:courseId/lti', ltiCourseRoutes);

// Course-scoped SP ledger routes (award / balances / history).
router.use('/:courseId/sp', spRoutes);
// Student-only read view of their own SP ledger (balance header + paginated history).
router.use('/:courseId/sp-bank', spBankRoutes);
// Course-scoped activity (plugin) routes.
router.use('/:courseId/activities', activityRoutes);
// Student goals + their commitments.
router.use('/:courseId/goals', goalRoutes);
router.use('/:courseId/commitments', commitmentRoutes);
router.use('/:courseId/leaderboards', leaderboardRoutes);
  router.use('/:courseId/journey', journeyRoutes);
// Achievement milestones + shareable cards.
router.use('/:courseId/achievements', achievementRoutes);
// Teacher-defined milestone rules.
router.use('/:courseId/milestones', milestoneRoutes);
// Course announcements (teacher posts, students read).
router.use('/:courseId/announcements', announcementRoutes);
// External data connectors (Spandan, …).
router.use('/:courseId/connectors', connectorRoutes);
// Push-Integration API key management (teacher).
router.use('/:courseId/integration', courseIntegrationRoutes);

export default router;

