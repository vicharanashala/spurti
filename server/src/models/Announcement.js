import mongoose from 'mongoose';

const announcementSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    body: { type: String, required: true, trim: true, maxlength: 5000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

announcementSchema.index({ courseId: 1, createdAt: -1 });
announcementSchema.set('toJSON', { virtuals: true, versionKey: false });

export const Announcement = mongoose.model('Announcement', announcementSchema);
