import mongoose from 'mongoose';

// A catalog item a student can spend SP on. `stock`/`limitPerStudent` null = unlimited.
// autoFulfill rewards complete instantly; others become 'pending' for the teacher to fulfil.
const rewardSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', trim: true, maxlength: 1000 },
    emoji: { type: String, default: '🎁', maxlength: 8 },
    costSp: { type: Number, required: true, min: 1 },
    stock: { type: Number, default: null, min: 0 }, // null = unlimited
    limitPerStudent: { type: Number, default: null, min: 1 }, // null = unlimited
    autoFulfill: { type: Boolean, default: true },
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

rewardSchema.index({ courseId: 1, active: 1 });
rewardSchema.set('toJSON', { virtuals: true, versionKey: false });

export const Reward = mongoose.model('Reward', rewardSchema);
