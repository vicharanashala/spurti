import mongoose from 'mongoose';

// One row per student per achievement per course. Once earned, permanent.
// Every row gets a verifyId so a shared card can point at it.
const achievementSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    achId: { type: String, required: true },   // e.g. 'level:5', 'legend', 'goals:3'
    icon: { type: String, default: '🏆' },
    title: { type: String, required: true },
    detail: { type: String, default: '' },     // stat line, e.g. "Crossed 500 SP"
    period: { type: String, default: 'All-time' },
    periodKey: { type: String, default: 'all' },
    earnedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

achievementSchema.index({ courseId: 1, userId: 1, achId: 1 }, { unique: true });
achievementSchema.set('toJSON', { virtuals: true, versionKey: false });

export const Achievement = mongoose.model('Achievement', achievementSchema);
