import mongoose from 'mongoose';

export const SP_TYPES = [
  'discretionary', // manual teacher award
  'activity', // from an activity plugin (Phase 4+)
  'commitment', // commitment bonus (Phase 5)
  'goal', // goal bonus (Phase 5)
  'leaderboard', // league/weekly reward (Phase 6)
  'redemption', // spending SP in the store (Phase 7)
  'reversal', // reverses a prior transaction
  'adjustment', // admin correction
];

// The append-only ledger — the single source of truth for every course's SP economy.
// Balances are a denormalized cache derived from these rows; nothing mutates a posted
// transaction. `balanceAfter` snapshots the running balance for auditable history.
const spTransactionSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    membershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership', required: true },

    amount: { type: Number, required: true }, // +award / -spend|reversal
    balanceAfter: { type: Number, required: true },
    type: { type: String, enum: SP_TYPES, required: true },
    source: { type: String, default: 'manual' }, // subsystem tag (plugin type / 'manual' / 'system')
    reason: { type: String, default: '', trim: true, maxlength: 500 },

    activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity' }, // set by activity plugins
    reversalOf: { type: mongoose.Schema.Types.ObjectId, ref: 'SpTransaction' },

    // Idempotency guard for imports/connectors/commitments: a unique key makes re-posting
    // the same logical award a no-op (unique + sparse so most manual awards omit it).
    idempotencyKey: { type: String },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    meta: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

spTransactionSchema.index({ courseId: 1, userId: 1, createdAt: -1 }); // student history + windowed rollups
spTransactionSchema.index({ courseId: 1, createdAt: -1 }); // course-wide ledger
spTransactionSchema.index({ courseId: 1, type: 1 });
spTransactionSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

spTransactionSchema.set('toJSON', { virtuals: true, versionKey: false });

export const SpTransaction = mongoose.model('SpTransaction', spTransactionSchema);
