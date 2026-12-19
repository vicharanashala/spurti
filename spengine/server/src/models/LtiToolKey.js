import mongoose from 'mongoose';
import { exportJWK, generateKeyPair, calculateJwkThumbprint, importJWK } from 'jose';

// The tool's own LTI 1.3 RS256 keypair. Generated once on first boot (or when this
// collection is empty) and persisted; subsequent boots load the same key so id_tokens
// and client_assertions keep verifying across restarts. JWKS at /.well-known/jwks is
// published from the PUBLIC half only (multi-key rotation is a later concern).
const ltiToolKeySchema = new mongoose.Schema(
  {
    kid: { type: String, required: true, unique: true, index: true },
    // JWK with the private material — never sent to the client.
    privateJwk: { type: mongoose.Schema.Types.Mixed, required: true },
    // Public-only JWK, published at /.well-known/jwks for the LMS to verify our
    // client_assertion signatures. Persisted so the public half is never derived from
    // the private key on boot (that would leak private fields through exportJWK).
    publicJwk: { type: mongoose.Schema.Types.Mixed },
    isActive: { type: Boolean, default: true },
    // Set when the key is rotated out. Rotated keys stay published in the JWKS for a
    // grace window so the LMS can still verify in-flight client_assertions.
    deactivatedAt: { type: Date },
  },
  { timestamps: true }
);

ltiToolKeySchema.set('toJSON', { virtuals: true, versionKey: false });

export const LtiToolKey = mongoose.model('LtiToolKey', ltiToolKeySchema);

// Derive a public-only JWK from a private JWK (used to backfill keys persisted before the
// public half was stored). The private JWK embeds the public parameters (n, e); dropping
// the private fields yields exactly the public key — no WebCrypto round-trip needed.
function toPublicJwk(privateJwk) {
  const { kty, n, e } = privateJwk;
  if (!kty || !n || !e) throw new Error('Cannot derive public JWK from private JWK');
  return { kty, n, e };
}

// Generate a fresh RS256 keypair and persist it as the active tool key.
async function generateToolKey() {
  const { publicKey, privateKey } = await generateKeyPair('RS256', { modulusLength: 2048, extractable: true });
  const privateJwk = await exportJWK(privateKey);
  const publicJwk = await exportJWK(publicKey);
  privateJwk.alg = 'RS256';
  publicJwk.alg = 'RS256';
  publicJwk.use = 'sig';
  publicJwk.kid = await calculateJwkThumbprint(publicJwk);
  privateJwk.kid = publicJwk.kid;
  return LtiToolKey.create({ kid: publicJwk.kid, privateJwk, publicJwk, isActive: true });
}

// Lazy generation + cache so we don't hit Mongo on every request.
let cached = null; // { kid, privateJwk, publicJwk }

export async function getActiveToolKey() {
  if (cached) return cached;
  let key = await LtiToolKey.findOne({ isActive: true }).sort({ createdAt: -1 }).lean();
  if (!key) {
    const created = await generateToolKey();
    key = created.toObject();
  } else if (!key.publicJwk) {
    // Legacy key persisted before the public half existed — derive and backfill it now.
    const publicJwk = await toPublicJwk(key.privateJwk);
    publicJwk.alg = 'RS256';
    publicJwk.use = 'sig';
    publicJwk.kid = key.kid;
    await LtiToolKey.updateOne({ _id: key._id }, { $set: { publicJwk } });
    key.publicJwk = publicJwk;
  }

  const priv = await importJWK(key.privateJwk, 'RS256', { extractable: true });
  cached = { kid: key.kid, privateJwk: key.privateJwk, publicJwk: key.publicJwk, privateKey: priv };
  return cached;
}

// JWKS document served at /.well-known/jwks. Publishes the active key plus any recently
// rotated-out keys (7-day grace) so the LMS keeps verifying in-flight client_assertions.
export async function getJwks() {
  const grace = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const keys = await LtiToolKey.find({ $or: [{ isActive: true }, { deactivatedAt: { $gte: grace } }] })
    .select('publicJwk')
    .sort({ createdAt: -1 })
    .lean();
  return { keys: keys.map((k) => k.publicJwk) };
}

// Rotate the tool's signing key: deactivate the current key (kept in the JWKS for the
// grace window) and generate a fresh one. Returns the new kid + published key count.
export async function rotateToolKey() {
  cached = null;
  const current = await LtiToolKey.findOne({ isActive: true }).sort({ createdAt: -1 });
  if (current) {
    current.isActive = false;
    current.deactivatedAt = new Date();
    await current.save();
  }
  const created = await generateToolKey();
  const jwks = await getJwks();
  return { kid: created.kid, keys: jwks.keys.length };
}
