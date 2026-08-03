import mongoose from 'mongoose';

// A student spending SP on a reward. `costSp`/`rewardTitle` are snapshotted so history is
// stable even if the reward changes later. Linked to its ledger spend (and refund) txns.
const redemptionSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    rewardId: { type: mongoose.Schema.Types.ObjectId, ref: 'Reward', required: true },
    rewardTitle: { type: String, required: true },
    costSp: { type: Number, required: true },
    status: { type: String, enum: ['pending', 'fulfilled', 'cancelled'], default: 'pending', index: true },
    txnId: { type: mongoose.Schema.Types.ObjectId, ref: 'SpTransaction' },
    refundTxnId: { type: mongoose.Schema.Types.ObjectId, ref: 'SpTransaction' },
  },
  { timestamps: true }
);

redemptionSchema.index({ courseId: 1, userId: 1, createdAt: -1 });
redemptionSchema.index({ courseId: 1, status: 1 });
redemptionSchema.set('toJSON', { virtuals: true, versionKey: false });

export const Redemption = mongoose.model('Redemption', redemptionSchema);
