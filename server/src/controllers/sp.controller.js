import mongoose from 'mongoose';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { User } from '../models/User.js';
import { Membership } from '../models/Membership.js';
import { SpTransaction } from '../models/SpTransaction.js';
import { postTransaction } from '../services/ledger.js';
import { spLevel, nextLevelAt } from '../utils/spLevel.js';

function summary(m) {
  const highest = m?.highestSpEver ?? 0;
  return {
    balance: m?.cachedSpBalance ?? 0,
    highestSpEver: highest,
    level: spLevel(highest),
    nextLevelAt: nextLevelAt(highest),
  };
}

// Teacher/admin awards SP to an active member. Positive-only; supports an idempotencyKey
// to make a double-submitted award a no-op.
export const awardSp = asyncHandler(async (req, res) => {
  const { amount, reason, idempotencyKey } = req.body;
  let userId = req.body.userId;
  if (!userId) {
    const u = await User.findOne({ email: req.body.email.toLowerCase() }).select('_id').lean();
    if (!u) throw ApiError.notFound('User not found');
    userId = u._id.toString();
  }

  const result = await postTransaction({
    courseId: req.course._id,
    userId,
    amount,
    type: 'discretionary',
    source: 'manual',
    reason,
    idempotencyKey,
    createdBy: req.user.id,
  });

  res.status(result.applied ? 201 : 200).json(result);
});

// A member's own SP summary + recent history.
export const mySp = asyncHandler(async (req, res) => {
  const [m, transactions] = await Promise.all([
    Membership.findOne({ courseId: req.course._id, userId: req.user.id, status: 'active' })
      .select('cachedSpBalance highestSpEver')
      .lean(),
    SpTransaction.find({ courseId: req.course._id, userId: req.user.id })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
  ]);
  res.json({ ...summary(m), transactions });
});

// Teacher/admin: one member's SP summary + history.
export const memberSp = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const m = await Membership.findOne({ courseId: req.course._id, userId })
    .select('cachedSpBalance highestSpEver role status')
    .lean();
  if (!m) throw ApiError.notFound('Membership not found');

  const transactions = await SpTransaction.find({ courseId: req.course._id, userId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  res.json({ ...summary(m), role: m.role, status: m.status, transactions });
});

// Teacher/admin: course-wide ledger, paginated, joined to user identity (single $lookup).
export const listTransactions = asyncHandler(async (req, res) => {  const { page, limit, userId, type } = req.validatedQuery;
  const match = { courseId: req.course._id };
  if (userId) match.userId = new mongoose.Types.ObjectId(userId);
  if (type) match.type = type;

  const [items, total] = await Promise.all([
    SpTransaction.aggregate([
      { $match: match },
      { $sort: { createdAt: -1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
      { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'user' } },
      { $unwind: '$user' },
      {
        $project: {
          amount: 1,
          balanceAfter: 1,
          type: 1,
          source: 1,
          reason: 1,
          createdAt: 1,
          userId: 1,
          'user.name': 1,
          'user.email': 1,
        },
      },
    ]),
    SpTransaction.countDocuments(match),
  ]);

  res.json({ items, total, page, limit, pages: Math.ceil(total / limit) });
});

// Student's SP Bank: a read-only, paginated view of their own ledger. Returns the balance
// header, the page of transactions (newest first, each tagged with a running balance), and
// per-source subtotals (attendance / polls / activities / …) so the client can render chips.
export const mySpBank = asyncHandler(async (req, res) => {
  const { page, limit, source } = req.validatedQuery;
  const match = { courseId: req.course._id, userId: req.user.id };
  if (source) match.source = source;

  const [m, items, total, sourceTotals] = await Promise.all([
    Membership.findOne({ courseId: req.course._id, userId: req.user.id, status: 'active' })
      .select('cachedSpBalance highestSpEver')
      .lean(),
    SpTransaction.find(match).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    SpTransaction.countDocuments(match),
    // Per-source subtotals for the whole ledger (applies regardless of the page/source filter
    // so the chips always reflect total earnings/spend by subsystem). aggregate() doesn't auto-cast
    // strings to ObjectId — match on real ObjectIds or the $match finds nothing.
    SpTransaction.aggregate([
      { $match: { courseId: new mongoose.Types.ObjectId(req.course._id), userId: new mongoose.Types.ObjectId(req.user.id) } },
      { $group: { _id: '$source', earned: { $sum: { $cond: [{ $gt: ['$amount', 0] }, '$amount', 0] } }, spent: { $sum: { $cond: [{ $lt: ['$amount', 0] }, { $abs: ['$amount'] }, 0] } }, count: { $sum: 1 } } },
      { $sort: { earned: -1 } },
    ]),
  ]);

  const highest = m?.highestSpEver ?? 0;

  // Attach a running balance to each row (balanceAfter is already snapshotted server-side,
  // so this is a faithful read-only replay of the ledger — no recomputation needed).
  const rows = items.map((t) => ({
    id: t._id,
    source: t.source,
    type: t.type,
    amount: t.amount,
    balanceAfter: t.balanceAfter,
    note: t.reason,
    date: t.createdAt,
  }));

  res.json({
    balance: m?.cachedSpBalance ?? 0,
    highestSpEver: highest,
    level: spLevel(highest),
    nextLevelAt: nextLevelAt(highest),
    items: rows,
    sources: sourceTotals.map((s) => ({ source: s._id, earned: s.earned, spent: s.spent, count: s.count })),
    total,
    page,
    limit,
    pages: Math.ceil(total / limit),
  });
});
