import mongoose from 'mongoose';

// A course's configuration for an external data source (Spandan, Vibe, …). `config` holds
// connector-specific settings incl. secrets (never returned raw to clients). `cursor` tracks
// incremental pulls so a scheduled sync never double-counts.
const connectorSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    type: { type: String, required: true }, // 'spandan' | 'vibe' | ...
    enabled: { type: Boolean, default: false },
    config: { type: mongoose.Schema.Types.Mixed, default: {} },
    cursor: { type: String, default: null },
    lastSyncAt: { type: Date },
    lastSyncSummary: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

connectorSchema.index({ courseId: 1, type: 1 }, { unique: true });
connectorSchema.set('toJSON', { virtuals: true, versionKey: false });

export const Connector = mongoose.model('Connector', connectorSchema);
