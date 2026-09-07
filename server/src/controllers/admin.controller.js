import { asyncHandler } from '../utils/asyncHandler.js';
import { User } from '../models/User.js';
import { Course } from '../models/Course.js';
import { SpTransaction } from '../models/SpTransaction.js';

import { analyticsSchema } from '../validators/admin.schema.js';
import { validate } from '../middleware/validate.js';

// Admin-only paginated user list. Count and page are fetched concurrently; the query is
// index-backed (role), projected, and .lean() — no over-fetching, no post-filter loop.
export const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, role } = req.validatedQuery;
  const filter = role ? { role } : {};

  const [items, total] = await Promise.all([
    User.find(filter)
      .select('name email role isActive createdAt')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  res.json({ items, total, page, limit, pages: Math.ceil(total / limit) });
});

// Global analytics endpoint for admin dashboard. Computes:
// - users by role (active only)
// - courses count
// - SP flow (earned, spent, net) in the time window
// - awards by source
// - redemptions by status
// - user-wise SP totals
// - teacher-wise course stats
export const getAnalytics = asyncHandler(async (req, res) => {
  const { days = 30 } = req.validatedQuery;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [userAgg, courseCount, txAgg, userSpAgg, teacherCoursesAgg, spOverTimeAgg] = await Promise.all([
    User.aggregate([{ $match: { isActive: true } }, { $group: { _id: '$role', count: { $sum: 1 } } }]),
    Course.countDocuments({ status: 'active' }),
    SpTransaction.aggregate([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: null,
          totalAmount: { $sum: '$amount' },
          totalEarned: { $sum: { $cond: [{ $gt: ['$amount', 0] }, '$amount', 0] } },
          totalSpent: { $sum: { $cond: [{ $lt: ['$amount', 0] }, { $abs: ['$amount'] }, 0] } },
        },
      },
    ]),
    SpTransaction.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: '$userId', total: { $sum: '$amount' } } },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      { $unwind: '$user' },
      { $project: { name: '$user.name', email: '$user.email', role: '$user.role', total: 1 } },
    ]),
    Course.aggregate([
      {
        $lookup: {
          from: 'memberships', localField: '_id', foreignField: 'courseId', as: 'members',
        },
      },
      {
        $lookup: { from: 'users', localField: 'ownerId', foreignField: '_id', as: 'owner' },
      },
      { $unwind: '$owner' },
      {
        $group: {
          _id: '$owner.email',
          ownerName: { $first: '$owner.name' },
          courseCount: { $sum: 1 },
        },
      },
    ]),
    SpTransaction.aggregate([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          earned: { $sum: { $cond: [{ $gt: ['$amount', 0] }, '$amount', 0] } },
          spent: { $sum: { $cond: [{ $lt: ['$amount', 0] }, { $abs: ['$amount'] }, 0] } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const usersByRole = { admin: 0, teacher: 0, student: 0 };
  for (const u of userAgg) usersByRole[u._id] = u.count;

  const tx = txAgg[0] || {};
  const userTotals = usersByRole.admin + usersByRole.teacher + usersByRole.student;

  const txAggBySource = await SpTransaction.aggregate([
    { $match: { createdAt: { $gte: since } } },
    { $group: { _id: '$source', count: { $sum: 1 }, total: { $sum: '$amount' } } },
  ]);
  const awardsBySource = {};
  for (const s of txAggBySource) awardsBySource[s._id] = { count: s.count, total: s.total };

  // At-risk students: active members of a course who earned 0 SP in the period (week-1 flag).
  // Single aggregation: per course, the ids + names of active student members with no positive
  // earnings in the window. Members with absolutely no rows are treated as 0 earned -> at risk.
  const atRisk = await Course.aggregate([
    { $lookup: { from: 'memberships', localField: '_id', foreignField: 'courseId', as: 'members' } },
    { $unwind: '$members' },
    { $match: { 'members.role': 'student', 'members.status': 'active' } },
    {
      $lookup: {
        from: 'sptransactions',
        let: { course: '$_id', user: '$members.userId' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$courseId', '$$course'] },
                  { $eq: ['$userId', '$$user'] },
                  { $gt: ['$amount', 0] },
                  { $gte: ['$createdAt', since] },
                ],
              },
            },
          },
        ],
        as: 'earned',
      },
    },
    // Keep only members who earned nothing in the window.
    { $match: { earned: { $size: 0 } } },
    { $lookup: { from: 'users', localField: 'members.userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    {
      $group: {
        _id: '$_id',
        title: { $first: '$title' },
        atRisk: { $push: { userId: '$members.userId', name: '$u.name' } },
      },
    },
    { $project: { title: 1, atRisk: 1 } },
  ]);
  const atRiskStudents = {};
  for (const c of atRisk) atRiskStudents[c._id] = { title: c.title, studentIds: c.atRisk };

  res.json({
    totalUsers: userTotals,
    usersByRole,
    totalCourses: courseCount,
    period: { days, since: since.toISOString() },
    spFlow: {
      net: tx.totalAmount ?? 0,
      earned: tx.totalEarned ?? 0,
      spent: tx.totalSpent ?? 0,
    },
    spOverTime: spOverTimeAgg.map((d) => ({ date: d._id, earned: d.earned, spent: d.spent, count: d.count })),
    userWiseSP: userSpAgg,
    teacherCourses: teacherCoursesAgg,
    awardsBySource,
    atRiskStudents,
  });
});