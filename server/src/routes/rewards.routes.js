import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { validate } from '../middleware/validate.js';
import { createRewardSchema, updateRewardSchema, listRedemptionsSchema } from '../validators/reward.schema.js';
import {
  createReward,
  listRewards,
  updateReward,
  redeemReward,
  myRedemptions,
  listRedemptions,
  fulfillRedemption,
  cancelRedemptionCtrl,
} from '../controllers/rewards.controller.js';

// Mounted at /courses/:courseId (mergeParams). Handles both /rewards and /redemptions.
const router = Router({ mergeParams: true });

// Catalog
router.get('/rewards', requireCourseRole('teacher', 'student'), listRewards);
router.post('/rewards', requireCourseRole('teacher'), validate(createRewardSchema), createReward);
router.patch('/rewards/:rewardId', requireCourseRole('teacher'), validate(updateRewardSchema), updateReward);
router.post('/rewards/:rewardId/redeem', requireCourseRole('student'), redeemReward);

// Redemptions
router.get('/redemptions/me', requireCourseRole('student'), myRedemptions);
router.get('/redemptions', requireCourseRole('teacher'), validate(listRedemptionsSchema), listRedemptions);
router.post('/redemptions/:redemptionId/fulfill', requireCourseRole('teacher'), fulfillRedemption);
router.post('/redemptions/:redemptionId/cancel', requireCourseRole('teacher'), cancelRedemptionCtrl);

export default router;
