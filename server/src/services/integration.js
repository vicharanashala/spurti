import { createHash, randomBytes } from 'node:crypto';

// Per-course push-Integration API keys. Only the SHA-256 hash is stored on the Course;
// the plaintext key is returned to the teacher exactly once (on generate/rotate).
export function hashIntegrationKey(plain) {
  return createHash('sha256').update(plain).digest('hex');
}

export function generateIntegrationKey() {
  const plain = 'sp_' + randomBytes(18).toString('hex');
  return {
    plain,
    keyHash: hashIntegrationKey(plain),
    keyHint: plain.slice(-4),
  };
}
