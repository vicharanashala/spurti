import mongoose from 'mongoose';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { PeerSubmission } from '../models/PeerSubmission.js';
import { PeerReview } from '../models/PeerReview.js';
import { assignReviewers, finalizePeerReview } from '../services/peerReview.js';

const ensurePeer = (activity) => {
  if (activity.type !== 'peerReview') throw ApiError.badRequest('Not a peer-review activity');
};

export const submit = asyncHandler(async (req, res) => {
  ensurePeer(req.activity);
  if (req.activity.phase && req.activity.phase !== 'submit') throw ApiError.badRequest('Submissions are closed');
  const submission = await PeerSubmission.findOneAndUpdate(
    { activityId: req.activity._id, userId: req.user.id },
    { $set: { content: req.body.content ?? '', link: req.body.link ?? '' }, $setOnInsert: { courseId: req.activity.courseId } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  res.status(201).json({ submission });
});

// Student's own submission + their BLIND review queue (submission content, never the author).
export const mine = asyncHandler(async (req, res) => {
  const submission = await PeerSubmission.findOne({ activityId: req.activity._id, userId: req.user.id }).lean();
  const queue = await PeerReview.aggregate([
    { $match: { activityId: req.activity._id, reviewerId: new mongoose.Types.ObjectId(req.user.id) } },
    { $lookup: { from: 'peersubmissions', localField: 'submissionId', foreignField: '_id', as: 's' } },
    { $unwind: '$s' },
    { $project: { submissionId: 1, stars: 1, comment: 1, status: 1, content: '$s.content', link: '$s.link' } },
  ]);
  res.json({ phase: req.activity.phase, submission, queue });
});

export const gradeReview = asyncHandler(async (req, res) => {
  if (req.activity.phase !== 'review') throw ApiError.badRequest('Not in the review phase');
  const review = await PeerReview.findOne({ _id: req.params.reviewId, activityId: req.activity._id, reviewerId: req.user.id });
  if (!review) throw ApiError.notFound('Review assignment not found');
  review.stars = req.body.stars;
  review.comment = req.body.comment ?? '';
  review.status = 'graded';
  review.gradedAt = new Date();
  await review.save();
  res.json({ review: { id: review._id, status: review.status, stars: review.stars } });
});

export const assign = asyncHandler(async (req, res) => {
  ensurePeer(req.activity);
  res.json(await assignReviewers(req.activity));
});

export const finalize = asyncHandler(async (req, res) => {
  ensurePeer(req.activity);
  res.json(await finalizePeerReview(req.activity, req.user.id));
});

// Teacher overview: submissions with author, review progress, and finalized results.
export const overview = asyncHandler(async (req, res) => {
  const submissions = await PeerSubmission.aggregate([
    { $match: { activityId: req.activity._id } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $lookup: { from: 'peerreviews', localField: '_id', foreignField: 'submissionId', as: 'rv' } },
    {
      $project: {
        userId: 1, finalStars: 1, awardedSp: 1, validReviews: 1, 'u.name': 1, 'u.email': 1,
        assigned: { $size: '$rv' },
        graded: { $size: { $filter: { input: '$rv', cond: { $eq: ['$$this.status', 'graded'] } } } },
      },
    },
    { $sort: { finalStars: -1, 'u.name': 1 } },
  ]);
  res.json({ phase: req.activity.phase, submissions });
});
