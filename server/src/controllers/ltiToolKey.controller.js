import { asyncHandler } from '../utils/asyncHandler.js';
import { rotateToolKey } from '../models/LtiToolKey.js';

// Admin-triggered tool key rotation (Phase D). The current key is deactivated (but stays
// published in the JWKS for a 7-day grace window) and a fresh key becomes active.
export const rotateKey = asyncHandler(async (_req, res) => {
  const result = await rotateToolKey();
  res.json({ ok: true, ...result });
});
