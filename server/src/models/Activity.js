import mongoose from 'mongoose';

// A configured instance of a plugin within a course (e.g. one attendance session, one
// poll, one peer-review assignment). `type` selects the plugin; `config` is validated by
// that plugin's schema. Kept plugin-agnostic so new activity types need no schema change.
const activitySchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    type: { type: String, required: true, index: true }, // plugin type, e.g. 'attendance'
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', trim: true, maxlength: 2000 },
    config: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ['draft', 'open', 'closed'], default: 'open', index: true },
    phase: { type: String }, // workflow plugins only (peer review: submit → review → finalized)
    // Teacher-toggled SP commitments for this activity (Phase 5). A student pledges before
    // the activity runs; meeting `thresholdSp` earns `bonusSp`. Positive-only (miss = nothing).
    commitments: {
      enabled: { type: Boolean, default: false },
      bonusSp: { type: Number, default: 5, min: 0 },
      thresholdSp: { type: Number, default: 1, min: 0 }, // min activity SP that counts as "met"
      closeAt: { type: Date }, // pledges accepted until this time (must precede the activity)
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    // Denormalized ingest summary for quick listing (updated on each ingest).
    stats: {
      awardedStudents: { type: Number, default: 0 },
      totalSp: { type: Number, default: 0 },
      lastIngestAt: { type: Date },
    },
    // Atomic per-student response counters (keyed by userId) used to enforce the
    // maxResponses cap under concurrency — safer than count-then-create.
    responseCounts: { type: Map, of: Number, default: {} },
    // AGS gradebook line item this activity maps to (Phase C). Set when the teacher
    // creates/updates the line item; score posts target this LMS record.
    ltiLineItem: {
      id: { type: String },
      label: { type: String },
      scoreMaximum: { type: Number },
      updatedAt: { type: Date },
      // Last AGS score push summary (Phase C), for the teacher LTI status view.
      lastScoreSync: {
        at: { type: Date },
        posted: { type: Number },
        skipped: { type: Number },
      },
    },
  },
  { timestamps: true }
);

activitySchema.index({ courseId: 1, type: 1, status: 1 });
activitySchema.set('toJSON', { virtuals: true, versionKey: false });

export const Activity = mongoose.model('Activity', activitySchema);
