import mongoose from 'mongoose';
import { SpTransaction } from '../models/SpTransaction.js';
import { Membership } from '../models/Membership.js';
import { ApiError } from '../utils/ApiError.js';
import { spLevel } from '../utils/spLevel.js';
import { emitSpChanged, emitSpAwarded } from '../realtime/io.js';
import { evaluateNewBadges } from './achievements.js';

/**
 * Post one SP transaction and keep the cached balance correct — the single choke point
 * every award/spend flows through.
 *
 * Correctness without multi-doc transactions (local standalone mongod):
 *  - The balance change is an ATOMIC `$inc` (findOneAndUpdate), so concurrent awards can
 *    never lose an update; the final balance is always the exact sum of the ledger.
 *  - Negative amounts use a conditional filter (`cachedSpBalance >= |amount|`) so a spend
 *    can never drive the balance negative.
 *  - Idempotency: a unique `idempotencyKey` makes re-posting the same logical award a
 *    no-op. If two racers both pass the pre-check and both `$inc`, the loser's insert hits
 *    the unique index; we then COMPENSATE by reversing the extra `$inc`, so the balance
 *    still equals the single applied transaction.
 *  - `highestSpEver` is bumped monotonically (guarded `$lt`) so redemption never lowers level.
 *
 * @returns {{transaction: object, applied: boolean, duplicate?: boolean, balance: number}}
 */
export async function postTransaction({
  courseId,
  userId,
  amount,
  type,
  reason = '',
  source = 'manual',
  activityId,
  idempotencyKey,
  createdBy,
  reversalOf,
  meta,
}) {
  if (!Number.isFinite(amount) || amount === 0) throw ApiError.badRequest('amount must be a non-zero number');

  // Fast path: already applied under this key.
  if (idempotencyKey) {
    const existing = await SpTransaction.findOne({ idempotencyKey }).lean();
    if (existing) return { transaction: existing, applied: false, duplicate: true, balance: existing.balanceAfter };
  }

  const filter = { courseId, userId, status: 'active' };
  if (amount < 0) filter.cachedSpBalance = { $gte: -amount }; // block overspend atomically

  const membership = await Membership.findOneAndUpdate(filter, { $inc: { cachedSpBalance: amount } }, { new: true });
  if (!membership) {
    const isMember = await Membership.exists({ courseId, userId, status: 'active' });
    if (isMember && amount < 0) throw ApiError.badRequest('Insufficient SP balance');
    throw ApiError.notFound('Active membership not found for this user in the course');
  }

  try {
    const [tx] = await SpTransaction.create([
      {
        courseId,
        userId,
        membershipId: membership._id,
        amount,
        balanceAfter: membership.cachedSpBalance,
        type,
        source,
        reason,
        activityId,
        idempotencyKey,
        reversalOf,
        createdBy,
        meta,
      },
    ]);

    // Under a duplicate-idempotency-key race the loser can reverse an extra $inc on the cache
    // AFTER we snapshot `membership.cachedSpBalance`, inflating this row's balanceAfter. The
    // compensation touches only the membership cache, never the committed ledger, so the
    // authoritative running balance is the sum of committed transactions. Rederive it and patch
    // the row + use it for the return/emits so the audit trail and SP Bank snapshots stay truthful.
    let balanceAfter = membership.cachedSpBalance;
    if (idempotencyKey) {
      const [agg] = await SpTransaction.aggregate([
        { $match: { courseId: new mongoose.Types.ObjectId(String(courseId)), userId: new mongoose.Types.ObjectId(String(userId)) } },
        { $group: { _id: null, sum: { $sum: '$amount' } } },
      ]);
      balanceAfter = agg?.sum ?? 0;
      if (balanceAfter !== membership.cachedSpBalance) {
        await SpTransaction.updateOne({ _id: tx._id }, { $set: { balanceAfter } });
      }
    }

    // Raise the permanent peak ONLY after the award is durably recorded — so a duplicate
    // that gets compensated below can never inflate highestSpEver (and thus the level).
    // A pipeline `$max` update is null-safe, so it also self-heals legacy memberships that
    // predate the field.
    await Membership.updateOne({ _id: membership._id }, [
      { $set: { highestSpEver: { $max: [{ $ifNull: ['$highestSpEver', 0] }, balanceAfter] } } },
    ]);

    // Realtime fan-out: balance/level change goes to the student + their course room;
    // positive awards also broadcast as a feed event for teachers.
    emitSpChanged({
      courseId, userId,
      balance: balanceAfter,
      level: spLevel(Math.max(membership.highestSpEver ?? 0, balanceAfter)),
      reason,
    });
    if (amount > 0) {
      emitSpAwarded({ courseId, userId, amount, reason, source, type });
      // Evaluate achievements and emit badge:earned toasts (fire-and-forget).
      evaluateNewBadges(courseId, userId).catch(() => {});
    }

    return { transaction: tx.toJSON(), applied: true, balance: balanceAfter };
  } catch (err) {
    if (err.code === 11000 && idempotencyKey) {
      // Lost the race: undo the increment we just applied, return the winning transaction.
      await Membership.updateOne({ _id: membership._id }, { $inc: { cachedSpBalance: -amount } });
      const existing = await SpTransaction.findOne({ idempotencyKey }).lean();
      return { transaction: existing, applied: false, duplicate: true, balance: existing?.balanceAfter };
    }
    throw err;
  }
}

/**
 * Award/adjust SP for many students at once (activity ingests, poll imports). Runs in a
 * fixed 3 bulk ops regardless of class size — no per-student round trips. `amount` is a
 * signed delta so callers can reconcile (re-import posts only the difference).
 *
 * balanceAfter is computed from the pre-read balance + delta; imports are not run
 * concurrently for the same activity, and the ledger sum stays exact regardless.
 *
 * @param awards Array<{ userId: ObjectId|string, amount: number }>
 * @returns {{ count: number, totalSp: number }}
 */
export async function awardMany({ courseId, activityId, type, source, reason = '', createdBy, awards }) {
  const nonzero = awards.filter((a) => Number.isFinite(a.amount) && a.amount !== 0);
  if (!nonzero.length) return { count: 0, totalSp: 0 };

  const userIds = nonzero.map((a) => a.userId);
  const memberships = await Membership.find({ courseId, userId: { $in: userIds }, status: 'active' })
    .select('_id userId cachedSpBalance highestSpEver')
    .lean();
  const byUser = new Map(memberships.map((m) => [m.userId.toString(), m]));

  const balOps = [];
  const txDocs = [];
  const peakOps = [];
  for (const a of nonzero) {
    const m = byUser.get(a.userId.toString());
    if (!m) continue; // not an active member — skip silently (caller reports unmatched)
    const balanceAfter = m.cachedSpBalance + a.amount;
    balOps.push({ updateOne: { filter: { _id: m._id }, update: { $inc: { cachedSpBalance: a.amount } } } });
    txDocs.push({
      courseId, userId: m.userId, membershipId: m._id, amount: a.amount, balanceAfter,
      type, source, reason, activityId, createdBy,
    });
    peakOps.push({
      updateOne: {
        filter: { _id: m._id },
        update: [{ $set: { highestSpEver: { $max: [{ $ifNull: ['$highestSpEver', 0] }, balanceAfter] } } }],
      },
    });
  }

  if (balOps.length) await Membership.bulkWrite(balOps, { ordered: false });
  if (txDocs.length) await SpTransaction.insertMany(txDocs, { ordered: false });
  if (peakOps.length) await Membership.bulkWrite(peakOps, { ordered: false });

  // Realtime fan-out: per-student balance/level update + a single course-level "sp:awarded"
  // burst so the teacher dashboard / live feed refreshes after a bulk import.
  // Level is derived from highestSpEver (never drops), matching postTransaction — a
  // reconciliation/spend must not demote a student whose peak was higher historically.
  for (const tx of txDocs) {
    const m = byUser.get(tx.userId.toString());
    emitSpChanged({
      courseId, userId: tx.userId,
      balance: tx.balanceAfter,
      level: spLevel(Math.max(m?.highestSpEver ?? 0, tx.balanceAfter)),
      reason,
    });
  }
  if (txDocs.length) {
    emitSpAwarded({
      courseId,
      amount: txDocs.reduce((s, t) => s + t.amount, 0),
      reason, source, type,
      userId: null,
    });
    // Evaluate achievements for each awarded student (fire-and-forget).
    for (const tx of txDocs) {
      evaluateNewBadges(courseId, tx.userId).catch(() => {});
    }
  }

  return { count: txDocs.length, totalSp: txDocs.reduce((s, t) => s + t.amount, 0) };
}

/**
 * Recompute a member's cached balance from the ledger (repair tool / invariant check).
 * Uses a single aggregation — never loads the transactions into memory.
 */
export async function recomputeBalance(courseId, userId) {
  const [agg] = await SpTransaction.aggregate([
    { $match: { courseId, userId } },
    { $group: { _id: null, sum: { $sum: '$amount' }, peak: { $max: '$balanceAfter' } } },
  ]);
  const balance = agg?.sum ?? 0;
  const peak = Math.max(0, agg?.peak ?? 0);
  await Membership.updateOne({ courseId, userId }, { $set: { cachedSpBalance: balance, highestSpEver: peak } });
  return balance;
}
