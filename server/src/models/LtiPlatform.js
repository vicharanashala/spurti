import mongoose from 'mongoose';

// One row per LMS (Canvas, Moodle, …) we trust. Admin/teacher registers the platform by
// pasting the LMS-provided configuration JSON; we keep the endpoints + signing material so
// we can verify id_tokens (via the platform JWKS) and exchange client_assertions for AGS /
// NRPS access tokens. The cached platform public key is stored alongside its kid for the
// JWKS-fetch + verify cycle.
const ltiPlatformSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    issuer: { type: String, required: true, trim: true, index: true },
    clientId: { type: String, required: true, trim: true },
    authEndpoint: { type: String, required: true, trim: true },
    tokenEndpoint: { type: String, required: true, trim: true },
    jwksUrl: { type: String, required: true, trim: true },
    deploymentIds: { type: [String], default: [] },
    // Cached platform JWKS (parsed). Refresh on rotate via cache invalidation.
    cachedKeys: { type: [mongoose.Schema.Types.Mixed], default: [] },
    cachedKeysFetchedAt: { type: Date },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

ltiPlatformSchema.index({ issuer: 1, clientId: 1 }, { unique: true });
ltiPlatformSchema.set('toJSON', { virtuals: true, versionKey: false });

export const LtiPlatform = mongoose.model('LtiPlatform', ltiPlatformSchema);
