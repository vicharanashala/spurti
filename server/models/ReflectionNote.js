import mongoose from 'mongoose';

// Weekly self-regulation reflection note logged by a student in My Journey.
// Pure self-monitoring habit — never awards or deducts SP.
const reflectionNoteSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', index: true },
  email: { type: String, required: true, lowercase: true, trim: true, index: true },
  weekKey: { type: String, required: true, trim: true }, // Monday IST YYYY-MM-DD
  blocker: { type: String, trim: true, maxlength: 300, default: '' },
  nextStep: { type: String, trim: true, maxlength: 300, default: '' },
  confidence: { type: Number, min: 1, max: 5, default: 3 }
}, { timestamps: true });

reflectionNoteSchema.index({ email: 1, weekKey: 1 }, { unique: true });

export default mongoose.model('ReflectionNote', reflectionNoteSchema);
