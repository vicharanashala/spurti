import mongoose from 'mongoose';

export const GOAL_TYPES = ['reachSp', 'completeActivities'];

// A student-set goal for a course. Progress is derived from the ledger/memberships;
// hitting a self-set goal awards a flat course bonus once (SRL payoff, positive-only).
const goalSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: GOAL_TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    target: { type: Number, required: true, min: 1 }, // SP amount, or activity count
    deadline: { type: Date }, // optional self-set pace date (informational for now)
    rewardSp: { type: Number, default: 0 }, // snapshot of course bonus at achievement
    status: { type: String, enum: ['active', 'achieved', 'abandoned'], default: 'active', index: true },
    achievedAt: { type: Date },
  },
  { timestamps: true }
);

goalSchema.index({ courseId: 1, userId: 1, status: 1 });
goalSchema.set('toJSON', { virtuals: true, versionKey: false });

export const Goal = mongoose.model('Goal', goalSchema);
