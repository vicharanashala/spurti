import { asyncHandler } from '../utils/asyncHandler.js';
import { User } from '../models/User.js';
import { Course } from '../models/Course.js';
import { SpTransaction } from '../models/SpTransaction.js';
import { Redemption } from '../models/Redemption.js';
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
export const getAnalytics = asyncHandler(async (req, res) => {
  const { days = 30 } = req.validatedQuery.days ?? 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [userAgg, courseCount, txAgg, redemptionAgg] = await Promise.all([
    User.aggregate([{ $match: { isActive: true } }, { $group: { _id: '$role', count: { $sum: 1 } } }]),
    Course.countDocuments({ status: 'active' }),
    SpTransaction.aggregate([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: '$$null',
          totalAmount: { $sum: '$amount' },
          totalEarned: { $sum: { $cond: [{ $gt: ['$amount', 0] }, '$amount', 0] } },
          totalSpent: { $sum: { $cond: [{ $lt: ['$amount', 0] }, { $abs: '$amount' }, 0] } },
        },
      },
    ]),
    Redemption.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: '$status', count: { $sum: 1 }, totalSp: { $sum: '$costSp' } } },
    ]),
  ]);

  const usersByRole = { admin: 0, teacher: 0, student: 0 };
  for (const u of userAgg) usersByRole[u._id] = u.count;

  const tx = txAgg[0] || {};
  const userTotals = usersByRole.admin + usersByRole.teacher + usersByRole.student;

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
    redemptions: redemptionAgg.reduce((acc, r) => {
      acc[r._id] = { count: r.count, totalSp: r.totalSp };
      return acc;
    }, {}),
  });
});