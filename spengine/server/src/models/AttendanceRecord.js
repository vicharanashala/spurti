import mongoose from 'mongoose';

// Per-student outcome for one attendance activity. `awardedSp` records how much SP this
// activity has already granted the student, so re-imports post only the DELTA (idempotent
// on unchanged data, correcting on changed data). Unique (activityId, userId).
const attendanceRecordSchema = new mongoose.Schema(
  {
    activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    minutes: { type: Number, default: 0 },
    percent: { type: Number, default: 0 },
    present: { type: Boolean, default: false },
    awardedSp: { type: Number, default: 0 },
  },
  { timestamps: true }
);

attendanceRecordSchema.index({ activityId: 1, userId: 1 }, { unique: true });
attendanceRecordSchema.set('toJSON', { virtuals: true, versionKey: false });

export const AttendanceRecord = mongoose.model('AttendanceRecord', attendanceRecordSchema);
