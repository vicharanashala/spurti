import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { User } from '../models/User.js';
import { issueTokens, signAccessToken, verifyRefreshToken } from '../utils/tokens.js';

export const register = asyncHandler(async (req, res) => {
  const { name, email, password, role } = req.body;

  if (await User.exists({ email })) throw ApiError.conflict('Email already registered');

  const passwordHash = await User.hashPassword(password);
  const user = await User.create({ name, email, role, passwordHash });

  res.status(201).json({ user: user.toJSON(), ...issueTokens(user) });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  // passwordHash is select:false, so pull it explicitly for verification only.
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !user.isActive || !(await user.verifyPassword(password))) {
    throw ApiError.unauthorized('Invalid credentials');
  }

  res.json({ user: user.toJSON(), ...issueTokens(user) });
});

export const refresh = asyncHandler(async (req, res) => {
  let payload;
  try {
    payload = verifyRefreshToken(req.body.refreshToken);
  } catch {
    throw ApiError.unauthorized('Invalid or expired refresh token');
  }
  if (payload.type !== 'refresh') throw ApiError.unauthorized('Wrong token type');

  const user = await User.findById(payload.sub).select('_id role isActive').lean();
  if (!user || !user.isActive) throw ApiError.unauthorized('Account not found or inactive');

  res.json({ accessToken: signAccessToken(user) });
});

// Identity is already resolved by requireAuth; just echo it back.
export const me = asyncHandler(async (req, res) => {
  res.json({ user: req.user });
});

// Stateless logout: the client discards its tokens. (Token revocation lists can be
// layered in later if we need server-side invalidation.)
export const logout = asyncHandler(async (_req, res) => {
  res.json({ ok: true });
});
