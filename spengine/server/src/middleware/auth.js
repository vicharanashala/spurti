import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyAccessToken } from '../utils/tokens.js';
import { User } from '../models/User.js';

// Authenticates the request from a Bearer access token, then confirms the account
// still exists and is active (a single indexed _id lookup — no re-validation elsewhere).
export const requireAuth = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw ApiError.unauthorized('Missing bearer token');

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw ApiError.unauthorized('Invalid or expired token');
  }
  if (payload.type !== 'access') throw ApiError.unauthorized('Wrong token type');

  const user = await User.findById(payload.sub).select('_id name email role isActive').lean();
  if (!user || !user.isActive) throw ApiError.unauthorized('Account not found or inactive');

  req.user = { id: user._id.toString(), name: user.name, email: user.email, role: user.role };
  next();
});

// Gate a route to one or more global roles. Must run after requireAuth.
export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  if (!roles.includes(req.user.role)) {
    return next(ApiError.forbidden(`Requires role: ${roles.join(' or ')}`));
  }
  next();
};
