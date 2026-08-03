import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

// Two-token scheme: a short-lived access token carries identity+role on every request;
// a long-lived refresh token only mints new access tokens. Secrets are distinct so a
// leaked access token can never be replayed as a refresh token.
export function signAccessToken(user) {
  return jwt.sign({ role: user.role, type: 'access' }, env.JWT_ACCESS_SECRET, {
    subject: user._id.toString(),
    expiresIn: env.JWT_ACCESS_TTL,
  });
}

export function signRefreshToken(user) {
  return jwt.sign({ type: 'refresh' }, env.JWT_REFRESH_SECRET, {
    subject: user._id.toString(),
    expiresIn: env.JWT_REFRESH_TTL,
  });
}

export function issueTokens(user) {
  return { accessToken: signAccessToken(user), refreshToken: signRefreshToken(user) };
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_ACCESS_SECRET);
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, env.JWT_REFRESH_SECRET);
}
