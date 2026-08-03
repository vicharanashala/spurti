import mongoose from 'mongoose';

// One student's submission to a peer-review activity. Finalized fields hold the aggregated
// outcome after outlier-rejected grading.
const peerSubmissionSchema = new mongoose.Schema(
  {
    activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    content: { type: String, default: '', trim: true, maxlength: 20000 },
    link: { type: String, default: '', trim: true, maxlength: 2000 },
    finalStars: { type: Number, default: null },
    awardedSp: { type: Number, default: 0 },
    validReviews: { type: Number, default: 0 },
    finalizedAt: { type: Date },
  },
  { timestamps: true }
);

peerSubmissionSchema.index({ activityId: 1, userId: 1 }, { unique: true });
peerSubmissionSchema.set('toJSON', { virtuals: true, versionKey: false });

export const PeerSubmission = mongoose.model('PeerSubmission', peerSubmissionSchema);
