import mongoose from 'mongoose';

// One student's answer to an exit-ticket activity. `submissionKey` makes submissions
// idempotent: a student gets exactly one ticket (key 'primary') unless allowMultiple is
// set, in which case each submission uses a unique key. CSV imports key rows by content
// hash so re-importing the same Google Form export posts nothing new.
const exitTicketResponseSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    answers: { type: mongoose.Schema.Types.Mixed, default: {} },
    submissionKey: { type: String, required: true, default: 'primary' },
    submittedAt: { type: Date, default: Date.now },
    // Denormalized: SP the student earned for this response (set at creation).
    awardedSp: { type: Number, default: 0 },
    // Set only on CSV insertion so an ingest can identify the rows this call created.
    ingestBatch: { type: String, default: null },
  },
  { timestamps: true }
);

exitTicketResponseSchema.index({ activityId: 1, userId: 1, submissionKey: 1 }, { unique: true });
exitTicketResponseSchema.set('toJSON', { virtuals: true, versionKey: false });

export const ExitTicketResponse = mongoose.model('ExitTicketResponse', exitTicketResponseSchema);
