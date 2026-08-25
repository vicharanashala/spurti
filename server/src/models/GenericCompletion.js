import mongoose from 'mongoose';

// One student's progress on a generic activity (a checklist of items). A single award
// fires the first time the student's completed count reaches the configured minimum —
// the unique (activityId, userId) index + the `awarded` flag keep that positive-only
// and idempotent. Completed item indexes are replaced on each submit (student toggles
// items on/off in the UI).
const genericCompletionSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    completed: { type: [Number], default: [] }, // indexes into the activity's config.items
    awarded: { type: Boolean, default: false },
    // Denormalized: SP earned when the minimum was reached (set once at award time).
    awardedSp: { type: Number, default: 0 },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

genericCompletionSchema.index({ activityId: 1, userId: 1 }, { unique: true });
genericCompletionSchema.set('toJSON', { virtuals: true, versionKey: false });

export const GenericCompletion = mongoose.model('GenericCompletion', genericCompletionSchema);
