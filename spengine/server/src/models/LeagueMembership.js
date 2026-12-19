import mongoose from 'mongoose';

export const TIERS = ['Bronze', 'Silver', 'Gold', 'Sapphire', 'Diamond'];
export const MAX_TIER = TIERS.length - 1;

// A student's persistent league tier for a course. Weekly groups (cohorts of ~30) are
// derived, not stored; only the tier persists across resets. Promotion/relegation changes
// the tier — never the student's SP.
const leagueMembershipSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    tier: { type: Number, default: 0, min: 0, max: MAX_TIER },
  },
  { timestamps: true }
);

leagueMembershipSchema.index({ courseId: 1, userId: 1 }, { unique: true });
leagueMembershipSchema.index({ courseId: 1, tier: 1 });
leagueMembershipSchema.set('toJSON', { virtuals: true, versionKey: false });

export const LeagueMembership = mongoose.model('LeagueMembership', leagueMembershipSchema);
