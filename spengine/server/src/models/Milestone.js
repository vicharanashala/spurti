import mongoose from 'mongoose';

// Teacher-defined achievement milestone. When a student hits the trigger
// threshold, they automatically earn an achievement card.
const milestoneSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '', trim: true, maxlength: 500 },
    icon: { type: String, default: '🏆', maxlength: 8 },
    // What metric to check and the threshold to reach.
    triggerType: { type: String, enum: ['sp', 'activities', 'goals', 'level'], required: true },
    triggerValue: { type: Number, required: true, min: 1 },
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

milestoneSchema.index({ courseId: 1, active: 1 });
milestoneSchema.set('toJSON', { virtuals: true, versionKey: false });

export const Milestone = mongoose.model('Milestone', milestoneSchema);
