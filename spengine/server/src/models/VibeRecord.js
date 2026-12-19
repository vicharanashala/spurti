import mongoose from 'mongoose';

// Per-student outcome for one Vibe course (one activity). `awardedSp` makes re-sync
// idempotent — only the delta is posted. Unique (activityId, userId).
const vibeRecordSchema = new mongoose.Schema(
  {
    activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    completionPct: { type: Number, default: 0 },
    awardedSp: { type: Number, default: 0 },
  },
  { timestamps: true }
);

vibeRecordSchema.index({ activityId: 1, userId: 1 }, { unique: true });
vibeRecordSchema.set('toJSON', { virtuals: true, versionKey: false });

export const VibeRecord = mongoose.model('VibeRecord', vibeRecordSchema);
