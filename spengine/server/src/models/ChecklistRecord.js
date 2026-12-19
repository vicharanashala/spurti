import mongoose from 'mongoose';

// Per-student progress on one checklist activity. `completed` holds item indexes into the
// activity's configured `items`; `awardedSp` records what this activity has already paid the
// student, so re-submitting the same state posts nothing. Unique (activityId, userId).
const checklistRecordSchema = new mongoose.Schema(
  {
    activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    completed: { type: [Number], default: [] },
    awardedSp: { type: Number, default: 0 },
  },
  { timestamps: true }
);

checklistRecordSchema.index({ activityId: 1, userId: 1 }, { unique: true });
checklistRecordSchema.set('toJSON', { virtuals: true, versionKey: false });

export const ChecklistRecord = mongoose.model('ChecklistRecord', checklistRecordSchema);
