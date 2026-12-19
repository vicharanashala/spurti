import mongoose from 'mongoose';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { Commitment } from '../models/Commitment.js';
import { closeCommitments } from '../services/commitments.js';

// Student pledges against an activity (before it runs). Idempotent per (activity, student).
export const pledgeCommitment = asyncHandler(async (req, res) => {
  const a = req.activity;
  if (!a.commitments?.enabled) throw ApiError.badRequest('Commitments are not enabled for this activity');
  if (a.commitments.closeAt && new Date() > new Date(a.commitments.closeAt)) {
    throw ApiError.badRequest('The commitment window has closed');
  }

  const existing = await Commitment.findOne({ activityId: a._id, userId: req.user.id }).lean();
  if (existing) return res.json({ commitment: existing, duplicate: true });

  try {
    const commitment = await Commitment.create({
      courseId: a.courseId,
      activityId: a._id,
      userId: req.user.id,
      thresholdSp: a.commitments.thresholdSp,
      bonusSp: a.commitments.bonusSp,
      status: 'pledged',
    });
    res.status(201).json({ commitment });
  } catch (err) {
    if (err.code === 11000) {
      const c = await Commitment.findOne({ activityId: a._id, userId: req.user.id }).lean();
      return res.json({ commitment: c, duplicate: true });
    }
    throw err;
  }
});

// Teacher: all pledges for an activity + who met them.
export const listActivityCommitments = asyncHandler(async (req, res) => {
  const items = await Commitment.aggregate([
    { $match: { activityId: req.activity._id } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $project: { status: 1, thresholdSp: 1, bonusSp: 1, userId: 1, 'u.name': 1, 'u.email': 1 } },
  ]);
  res.json({ items });
});

export const closeActivityCommitments = asyncHandler(async (req, res) => {
  res.json(await closeCommitments(req.activity._id));
});

// Student: their commitments across the course (for the "My commitments" view).
export const myCommitments = asyncHandler(async (req, res) => {
  const items = await Commitment.aggregate([
    { $match: { courseId: req.course._id, userId: new mongoose.Types.ObjectId(req.user.id) } },
    { $lookup: { from: 'activities', localField: 'activityId', foreignField: '_id', as: 'a' } },
    { $unwind: '$a' },
    { $project: { status: 1, bonusSp: 1, thresholdSp: 1, activityId: 1, 'a.title': 1 } },
  ]);
  res.json({ items });
});
