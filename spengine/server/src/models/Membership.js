import mongoose from 'mongoose';

export const COURSE_ROLES = ['teacher', 'student'];

// A user's participation in one course, carrying their per-course role. This is the
// source of truth for course-scoped authorization (a user can teach one course and learn
// another). cachedSpBalance is denormalized here so reads never re-sum the ledger.
const membershipSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: COURSE_ROLES, required: true },
    cohortWeek: { type: String, required: true }, // ISO week of enrollment, e.g. "2026-W31"
    status: { type: String, enum: ['active', 'removed'], default: 'active' },
    cachedSpBalance: { type: Number, default: 0 }, // current spendable balance, maintained atomically
    highestSpEver: { type: Number, default: 0 }, // monotonic peak → drives permanent level (redemption never lowers it)
    hideFromLeaderboard: { type: Boolean, default: false }, // opt-in privacy: ranked, but hidden from others
    joinedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// One membership per (course, user); the unique index also makes enrollment idempotent.
membershipSchema.index({ courseId: 1, userId: 1 }, { unique: true });
membershipSchema.index({ courseId: 1, role: 1, status: 1 });
membershipSchema.index({ userId: 1, status: 1 });

membershipSchema.set('toJSON', { virtuals: true, versionKey: false });

export const Membership = mongoose.model('Membership', membershipSchema);
