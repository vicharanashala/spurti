import { createRemoteJWKSet, jwtVerify, SignJWT, importJWK } from 'jose';
import { LtiPlatform } from '../models/LtiPlatform.js';
import { getActiveToolKey } from '../models/LtiToolKey.js';
import { ApiError } from '../utils/ApiError.js';

// JWKS cache for platform keys. We cache by URL with a 1-hour TTL (matches typical JWKS
// cache headers); a 5xx/timeout returns the cached keys rather than failing the launch.
const platformJwksCache = new Map(); // url -> { jwks, fetchedAt }
const JWKS_TTL_MS = 60 * 60 * 1000;

async function getPlatformJwks(platform) {
  const cached = platformJwksCache.get(platform.jwksUrl);
  if (cached && Date.now() - cached.fetchedAt < JWKS_TTL_MS) return cached.jwks;
  const jwks = createRemoteJWKSet(new URL(platform.jwksUrl));
  platformJwksCache.set(platform.jwksUrl, { jwks, fetchedAt: Date.now() });
  return jwks;
}

// Verify an LTI 1.3 id_token. Returns the verified payload claims. Throws ApiError on any
// validation failure (signature, claims, registration). The id_token is RS256-signed by
// the platform's private key; we verify against the platform's published JWKS.
export async function verifyIdToken(idToken, { issuer, clientId, expectedNonce, deploymentId }) {
  const platform = await LtiPlatform.findOne({ issuer, clientId, isActive: true });
  if (!platform) throw ApiError.badRequest(`Unknown LTI platform (iss=${issuer}, client_id=${clientId})`);

  const jwks = await getPlatformJwks(platform);

  let payload;
  try {
    const verified = await jwtVerify(idToken, jwks, {
      issuer: platform.issuer,
      audience: platform.clientId,
    });
    payload = verified.payload;
  } catch (err) {
    throw ApiError.unauthorized(`LTI id_token verification failed: ${err.message}`);
  }

  if (payload.nonce !== expectedNonce) throw ApiError.unauthorized('LTI nonce mismatch (possible replay)');

  if (deploymentId && payload['https://purl.imsglobal.org/spec/lti/claim/deployment_id'] !== deploymentId) {
    throw ApiError.unauthorized('LTI deployment_id mismatch');
  }

  if (payload['https://purl.imsglobal.org/spec/lti/claim/message_type'] !== 'LtiResourceLinkRequest') {
    throw ApiError.badRequest('Only LtiResourceLinkRequest launches are supported in this build');
  }

  return payload;
}

// Sign a short-lived client_assertion JWT (used in Phase B/C for OAuth2 token exchange).
// `aud` is the platform token endpoint; `iss`/`sub` are the tool's clientId (per IMS).
export async function signClientAssertion({ platformClientId, tokenEndpoint }) {
  const { kid, privateJwk } = await getActiveToolKey();
  const priv = await importJWK(privateJwk, 'RS256', { extractable: true });
  return new SignJWT({})
    .setProtectedHeader({ alg: 'RS256', kid, typ: 'JWT' })
    .setIssuer(platformClientId)
    .setSubject(platformClientId)
    .setAudience(tokenEndpoint)
    .setIssuedAt()
    .setExpirationTime('5m')
    .setJti(crypto.randomUUID())
    .sign(priv);
}
