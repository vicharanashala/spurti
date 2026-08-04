import mongoose from 'mongoose';

export const ENDORSEMENT_STATUSES = ['pending', 'approved', 'declined', 'expired'];

// One edge of a peer-endorsement chain: `fromUserId` (the mentor, already a holder of
// `item`) vouches for `toUserId` after checking them on it. Teacher-seeded roots are the
// same shape with `fromUserId: null` — so "does X hold this item?" is always one query
// against an approved row, roots included.
const endorsementSchema = new mongoose.Schema(
  {
    activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    item: { type: String, required: true, trim: true, maxlength: 200 }, // label from activity.config.items
    fromUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // null = teacher-seeded root
    toUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ENDORSEMENT_STATUSES, default: 'pending' },
    note: { type: String, default: '', trim: true, maxlength: 1000 }, // what the mentor checked
    requestedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date },
    decidedAt: { type: Date },
    awardedSp: { type: Number, default: 0 }, // flat SP paid to the mentor on approval
  },
  { timestamps: true }
);

// One row per (activity, item, learner) — a student can hold an item once, so re-requesting
// something they already hold collides here instead of creating a duplicate chain edge.
endorsementSchema.index({ activityId: 1, item: 1, toUserId: 1 }, { unique: true });
// Mutual-endorsement check (course-wide, any activity/item) + per-mentor cooldown and cap.
endorsementSchema.index({ courseId: 1, fromUserId: 1, toUserId: 1, status: 1 });
// Holders of an item + the per-item mentor cap.
endorsementSchema.index({ activityId: 1, item: 1, status: 1 });

endorsementSchema.set('toJSON', { virtuals: true, versionKey: false });

export const Endorsement = mongoose.model('Endorsement', endorsementSchema);
