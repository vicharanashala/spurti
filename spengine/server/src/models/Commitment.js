import mongoose from 'mongoose';

// A student's pledge against a specific activity. When the activity awards the student at
// least `thresholdSp`, the commitment is "met" and pays `bonusSp` (once). Missing pays
// nothing (positive-only). Threshold/bonus are snapshotted from the activity at pledge time.
const commitmentSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    thresholdSp: { type: Number, required: true },
    bonusSp: { type: Number, required: true },
    status: { type: String, enum: ['pledged', 'met', 'missed'], default: 'pledged', index: true },
    evaluatedAt: { type: Date },
  },
  { timestamps: true }
);

commitmentSchema.index({ activityId: 1, userId: 1 }, { unique: true }); // one pledge per activity
commitmentSchema.index({ courseId: 1, userId: 1 });
commitmentSchema.set('toJSON', { virtuals: true, versionKey: false });

export const Commitment = mongoose.model('Commitment', commitmentSchema);
