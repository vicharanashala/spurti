import mongoose from 'mongoose';
import { exportJWK, generateKeyPair, calculateJwkThumbprint } from 'jose';

// The tool's own LTI 1.3 RS256 keypair. Generated once on first boot (or when this
// collection is empty) and persisted; subsequent boots load the same key so id_tokens
// and client_assertions keep verifying across restarts. JWKS at /.well-known/jwks is
// published from this single key (multi-key rotation is a later concern).
const ltiToolKeySchema = new mongoose.Schema(
  {
    kid: { type: String, required: true, unique: true, index: true },
    // JWK with the private material — never sent to the client.
    privateJwk: { type: mongoose.Schema.Types.Mixed, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

ltiToolKeySchema.set('toJSON', { virtuals: true, versionKey: false });

export const LtiToolKey = mongoose.model('LtiToolKey', ltiToolKeySchema);

// Lazy generation + cache so we don't hit Mongo on every request.
let cached = null; // { kid, privateJwk, publicJwk }

export async function getActiveToolKey() {
  if (cached) return cached;
  let key = await LtiToolKey.findOne({ isActive: true }).sort({ createdAt: -1 }).lean();
  if (!key) {
    const { publicKey, privateKey } = await generateKeyPair('RS256', { modulusLength: 2048, extractable: true });
    const privateJwk = await exportJWK(privateKey);
    const publicJwk = await exportJWK(publicKey);
    privateJwk.alg = 'RS256';
    publicJwk.alg = 'RS256';
    publicJwk.use = 'sig';
    publicJwk.kid = await calculateJwkThumbprint(publicJwk);
    privateJwk.kid = publicJwk.kid;
    const created = await LtiToolKey.create({ kid: publicJwk.kid, privateJwk, isActive: true });
    key = created.toObject();
  }
  // Rebuild the public JWK from the private one so we don't need to persist the public side.
  const { importJWK } = await import('jose');
  const priv = await importJWK(key.privateJwk, 'RS256', { extractable: true });
  const publicJwk = await exportJWK(priv);
  publicJwk.alg = 'RS256';
  publicJwk.use = 'sig';
  publicJwk.kid = key.kid;
  cached = { kid: key.kid, privateJwk: key.privateJwk, publicJwk, privateKey: priv };
  return cached;
}

// JWKS document served at /.well-known/jwks.
export async function getJwks() {
  const k = await getActiveToolKey();
  return { keys: [k.publicJwk] };
}
