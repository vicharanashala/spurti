import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { Reward } from '../models/Reward.js';
import { Redemption } from '../models/Redemption.js';
import { redeem, cancelRedemption } from '../services/redemption.js';

// ---- Catalog (teacher manages, everyone browses) ----

export const createReward = asyncHandler(async (req, res) => {
  const reward = await Reward.create({ ...req.body, courseId: req.course._id, createdBy: req.user.id });
  res.status(201).json({ reward });
});

export const listRewards = asyncHandler(async (req, res) => {
  // Students see only active rewards; teachers/admins see all.
  const filter = { courseId: req.course._id };
  if (req.membership?.role === 'student') filter.active = true;
  const items = await Reward.find(filter).sort({ active: -1, costSp: 1 }).lean();
  res.json({ items });
});

const loadReward = async (req) => {
  const reward = await Reward.findOne({ _id: req.params.rewardId, courseId: req.course._id });
  if (!reward) throw ApiError.notFound('Reward not found');
  return reward;
};

export const updateReward = asyncHandler(async (req, res) => {
  const reward = await Reward.findOneAndUpdate(
    { _id: req.params.rewardId, courseId: req.course._id },
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!reward) throw ApiError.notFound('Reward not found');
  res.json({ reward });
});

// ---- Redemption ----

export const redeemReward = asyncHandler(async (req, res) => {
  const reward = await loadReward(req);
  const result = await redeem({ course: req.course, reward, userId: req.user.id });
  res.status(201).json(result);
});

export const myRedemptions = asyncHandler(async (req, res) => {
  const items = await Redemption.find({ courseId: req.course._id, userId: req.user.id })
    .sort({ createdAt: -1 })
    .lean();
  res.json({ items });
});

export const listRedemptions = asyncHandler(async (req, res) => {
  const { status, page, limit } = req.validatedQuery;
  const match = { courseId: req.course._id };
  if (status) match.status = status;

  const [items, total] = await Promise.all([
    Redemption.aggregate([
      { $match: match },
      { $sort: { createdAt: -1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
      { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
      { $unwind: '$u' },
      { $project: { rewardTitle: 1, costSp: 1, status: 1, createdAt: 1, userId: 1, 'u.name': 1, 'u.email': 1 } },
    ]),
    Redemption.countDocuments(match),
  ]);
  res.json({ items, total, page, limit, pages: Math.ceil(total / limit) });
});

const loadRedemption = async (req) => {
  const r = await Redemption.findOne({ _id: req.params.redemptionId, courseId: req.course._id });
  if (!r) throw ApiError.notFound('Redemption not found');
  return r;
};

export const fulfillRedemption = asyncHandler(async (req, res) => {
  const r = await loadRedemption(req);
  if (r.status !== 'pending') throw ApiError.badRequest(`Cannot fulfil a ${r.status} redemption`);
  r.status = 'fulfilled';
  await r.save();
  res.json({ redemption: r });
});

export const cancelRedemptionCtrl = asyncHandler(async (req, res) => {
  const r = await loadRedemption(req);
  const result = await cancelRedemption({ course: req.course, redemption: r, actorId: req.user.id });
  res.json(result);
});
