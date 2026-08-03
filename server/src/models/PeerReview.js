import mongoose from 'mongoose';

// One blind review assignment: reviewer grades a submission. `rejected` is set at finalize
// when the grade deviates too far from the submission's consensus (outlier). The author's
// identity is never sent to the reviewer.
const peerReviewSchema = new mongoose.Schema(
  {
    activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    submissionId: { type: mongoose.Schema.Types.ObjectId, ref: 'PeerSubmission', required: true },
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // server-side only
    reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    stars: { type: Number, default: null, min: 1, max: 5 },
    comment: { type: String, default: '', trim: true, maxlength: 2000 },
    status: { type: String, enum: ['assigned', 'graded'], default: 'assigned' },
    rejected: { type: Boolean, default: false }, // outlier grade, excluded from the average
    gradedAt: { type: Date },
  },
  { timestamps: true }
);

peerReviewSchema.index({ submissionId: 1, reviewerId: 1 }, { unique: true });
peerReviewSchema.index({ activityId: 1, reviewerId: 1 });
peerReviewSchema.set('toJSON', { virtuals: true, versionKey: false });

export const PeerReview = mongoose.model('PeerReview', peerReviewSchema);
