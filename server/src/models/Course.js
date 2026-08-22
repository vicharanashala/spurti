import mongoose from 'mongoose';

// A course is one teacher-run SP economy. All activities, memberships, ledger entries and
// leaderboards are scoped to a course; nothing is shared across courses.
const courseSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', trim: true, maxlength: 2000 },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    timezone: { type: String, default: 'Asia/Kolkata' }, // drives weekly resets (Phase 6)
    status: { type: String, enum: ['active', 'archived'], default: 'active', index: true },
    // Which optional modules the teacher enabled for this course (from the module catalog).
    enabledModules: { type: [String], default: ['attendance', 'exitTicket', 'generic', 'leaderboards', 'goals', 'achievements'] },
    // Push-Integration API key (SHA-256 hash only; the plaintext is returned once on
    // generate/rotate). Lets external orgs feed data into plugin ingest.
    integration: {
      keyHash: { type: String },
      keyHint: { type: String },
      createdAt: { type: Date },
    },
    // LTI 1.3 mapping: which LMS deployment + context this course is bound to. Set on
    // first launch; subsequent launches in the same LMS context reuse the course.
    ltiContext: {
      issuer: { type: String },
      clientId: { type: String },
      deploymentId: { type: String },
      contextId: { type: String },
      // Service endpoints handed to us in the launch id_token (Phase B/C).
      nrpsUrl: { type: String },
      agsUrl: { type: String },
      // Last NRPS roster sync summary (Phase B), for the teacher LTI status view.
      lastRosterSync: {
        at: { type: Date },
        roster: { type: Number },
        created: { type: Number },
        upserted: { type: Number },
      },
    },
    settings: {
      goalBonusSp: { type: Number, default: 10, min: 0 }, // flat bonus for hitting a self-set goal (0 = off)
      seasonRewardSp: { type: [Number], default: [50, 30, 20] }, // top-3 season-end bonuses
    },
    // Which achievement categories the teacher has enabled for students.  When the
    // array is empty or absent every built-in category is shown (safe default).
    // Keys: level, sp, activities, goals, champion:sp, champion:attendance, champion:poll.
    enabledAchievements: { type: [String], default: [] },
    // Tracks which week/season the scheduler has already finalized (drives resets).
    leagueState: {
      lastWeekKey: { type: String },
      lastSeasonKey: { type: String },
    },
  },
  { timestamps: true }
);

// One course per (issuer, deploymentId, contextId). A new context creates a new course;
// re-launching the same context reuses it.
courseSchema.index(
  { 'ltiContext.issuer': 1, 'ltiContext.deploymentId': 1, 'ltiContext.contextId': 1 },
  { unique: true, partialFilterExpression: { 'ltiContext.contextId': { $type: 'string' } } }
);

courseSchema.set('toJSON', { virtuals: true, versionKey: false });

export const Course = mongoose.model('Course', courseSchema);
