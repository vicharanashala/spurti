import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { validate } from '../middleware/validate.js';
import { upload } from '../middleware/upload.js';
import { createActivitySchema, updateActivitySchema, listActivitiesSchema } from '../validators/activity.schema.js';
import {
  loadActivity,
  createActivity,
  listActivities,
  getActivity,
  updateActivity,
  ingestActivity,
  activityResults,
  myActivityResults,
} from '../controllers/activities.controller.js';
import {
  pledgeCommitment,
  listActivityCommitments,
  closeActivityCommitments,
} from '../controllers/commitments.controller.js';
import exitTicketRoutes from './exitTicket.routes.js';
import genericRoutes from './generic.routes.js';
import { myChecklist, submitChecklist } from '../controllers/checklist.controller.js';
import { submitChecklistSchema } from '../validators/checklist.schema.js';
import endorsementRoutes from './endorsement.routes.js';

// Mounted at /courses/:courseId/activities (mergeParams). requireAuth already ran on the
// parent courses router.
const router = Router({ mergeParams: true });

router.get('/', requireCourseRole('teacher', 'student'), validate(listActivitiesSchema), listActivities);
router.post('/', requireCourseRole('teacher'), validate(createActivitySchema), createActivity);

router.get('/:activityId', requireCourseRole('teacher', 'student'), loadActivity, getActivity);
router.patch('/:activityId', requireCourseRole('teacher'), loadActivity, validate(updateActivitySchema), updateActivity);

// Ingest accepts JSON (manual) or multipart with a `file` field (CSV). upload.single is a
// no-op for JSON requests.
router.post('/:activityId/ingest', requireCourseRole('teacher'), loadActivity, upload.single('file'), ingestActivity);
router.get('/:activityId/results', requireCourseRole('teacher'), loadActivity, activityResults);
router.get('/:activityId/results/me', requireCourseRole('student'), loadActivity, myActivityResults);

// Commitments on an activity: students pledge; teachers view/close.
router.post('/:activityId/commit', requireCourseRole('student'), loadActivity, pledgeCommitment);
router.get('/:activityId/commitments', requireCourseRole('teacher'), loadActivity, listActivityCommitments);
router.post('/:activityId/commitments/close', requireCourseRole('teacher'), loadActivity, closeActivityCommitments);

// Exit-ticket submissions (student submit / mine).
router.use('/:activityId/exit-ticket', exitTicketRoutes);
// Generic activity checklist (student submit / mine).
router.use('/:activityId/generic', genericRoutes);

// Checklist: students tick off their own items (teachers read progress via /results).
router.get('/:activityId/checklist/mine', requireCourseRole('student'), loadActivity, myChecklist);
router.post('/:activityId/checklist', requireCourseRole('student'), loadActivity, validate(submitChecklistSchema), submitChecklist);

// Peer-endorsement chain (request / respond / seed roots / graph).
router.use('/:activityId/endorsement', endorsementRoutes);

export default router;
