import mongoose from 'mongoose';

// Per-student outcome for one Spandan poll session (one activity). `awardedSp` makes re-sync
// idempotent — only the delta is posted to the ledger. Unique (activityId, userId).
const spandanRecordSchema = new mongoose.Schema(
  {
    activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    pointsEarned: { type: Number, default: 0 },
    correctnessPct: { type: Number, default: 0 },
    awardedSp: { type: Number, default: 0 },
  },
  { timestamps: true }
);

spandanRecordSchema.index({ activityId: 1, userId: 1 }, { unique: true });
spandanRecordSchema.set('toJSON', { virtuals: true, versionKey: false });

export const SpandanRecord = mongoose.model('SpandanRecord', spandanRecordSchema);
