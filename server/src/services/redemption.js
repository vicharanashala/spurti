import { Reward } from '../models/Reward.js';
import { Redemption } from '../models/Redemption.js';
import { ApiError } from '../utils/ApiError.js';
import { postTransaction } from './ledger.js';
import { emitRedemption } from '../realtime/io.js';

/**
 * Redeem a reward. Ordering guarantees no stock is consumed without a paid SP debit, and no
 * SP is debited without stock: reserve stock first (atomic guarded $inc), then debit SP
 * (postTransaction blocks overspend), releasing the stock if the debit fails.
 */
export async function redeem({ course, reward, userId }) {
  if (!reward.active) throw ApiError.badRequest('This reward is not available');

  if (reward.limitPerStudent != null) {
    const taken = await Redemption.countDocuments({ rewardId: reward._id, userId, status: { $ne: 'cancelled' } });
    if (taken >= reward.limitPerStudent) throw ApiError.badRequest('You have reached the limit for this reward');
  }

  let reserved = false;
  if (reward.stock != null) {
    const dec = await Reward.findOneAndUpdate({ _id: reward._id, stock: { $gt: 0 } }, { $inc: { stock: -1 } });
    if (!dec) throw ApiError.conflict('This reward is out of stock');
    reserved = true;
  }

  let result;
  try {
    result = await postTransaction({
      courseId: course._id, userId, amount: -reward.costSp, type: 'redemption', source: 'redemption',
      reason: `Redeemed: ${reward.title}`, createdBy: userId,
    });
  } catch (err) {
    if (reserved) await Reward.updateOne({ _id: reward._id }, { $inc: { stock: 1 } }); // release reservation
    throw err;
  }

  const redemption = await Redemption.create({
    courseId: course._id, userId, rewardId: reward._id, rewardTitle: reward.title, costSp: reward.costSp,
    status: reward.autoFulfill ? 'fulfilled' : 'pending', txnId: result.transaction._id ?? result.transaction.id,
  });

  emitRedemption({
    courseId: course._id,
    userId,
    rewardTitle: reward.title,
    costSp: reward.costSp,
  });

  return { redemption, balance: result.balance };
}

// Cancel + refund a redemption (teacher, or student cancelling a pending one). Refund is
// idempotent per redemption; restores stock for limited rewards.
export async function cancelRedemption({ course, redemption, actorId }) {
  if (redemption.status === 'cancelled') throw ApiError.badRequest('Already cancelled');

  const refund = await postTransaction({
    courseId: course._id, userId: redemption.userId, amount: redemption.costSp, type: 'reversal', source: 'redemption',
    reason: `Refund: ${redemption.rewardTitle}`, reversalOf: redemption.txnId,
    idempotencyKey: `refund:${redemption._id}`, createdBy: actorId,
  });
  await Reward.updateOne({ _id: redemption.rewardId, stock: { $ne: null } }, { $inc: { stock: 1 } });
  await Redemption.updateOne(
    { _id: redemption._id, status: { $ne: 'cancelled' } },
    { $set: { status: 'cancelled', refundTxnId: refund.transaction._id ?? refund.transaction.id } }
  );
  return { balance: refund.balance };
}
