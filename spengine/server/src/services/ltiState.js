import crypto from 'node:crypto';

// OIDC 3rd-party initiated login: the platform sends the user to our tool, we bounce
// them back with a state/nonce pair, then the platform returns here with id_token+state.
// This Map holds { state, nonce, expiresAt } with a 5-minute TTL; after launch we delete
// the entry on first read (single-use replay protection).
const STATE_TTL_MS = 5 * 60 * 1000;
const store = new Map();

function gc() {
  const now = Date.now();
  for (const [k, v] of store.entries()) if (v.expiresAt <= now) store.delete(k);
}

export function createLaunchState() {
  gc();
  const state = crypto.randomBytes(16).toString('hex');
  const nonce = crypto.randomBytes(16).toString('hex');
  store.set(state, { nonce, expiresAt: Date.now() + STATE_TTL_MS });
  return { state, nonce };
}

export function consumeLaunchState(state) {
  gc();
  const entry = store.get(state);
  if (!entry) return null;
  store.delete(state);
  if (entry.expiresAt <= Date.now()) return null;
  return entry;
}
