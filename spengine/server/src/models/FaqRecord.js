import mongoose from 'mongoose';

// Per-student outcome for one FAQ batch sync (one activity). `awardedSp` makes re-sync
// idempotent — only the delta is posted to the ledger. Unique (activityId, userId).
const faqRecordSchema = new mongoose.Schema(
  {
    activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    postsCount: { type: Number, default: 0 },
    answersCount: { type: Number, default: 0 },
    acceptedAnswers: { type: Number, default: 0 },
    upvotesReceived: { type: Number, default: 0 },
    totalScore: { type: Number, default: 0 },
    awardedSp: { type: Number, default: 0 },
  },
  { timestamps: true }
);

faqRecordSchema.index({ activityId: 1, userId: 1 }, { unique: true });
faqRecordSchema.set('toJSON', { virtuals: true, versionKey: false });

export const FaqRecord = mongoose.model('FaqRecord', faqRecordSchema);
