// Mock LTI 1.3 platform for local end-to-end testing.
//
//   - /.well-known/jwks ........ serves its own public JWKS
//   - /auth ..................... captures the OIDC auth request and renders an
//                                 auto-submitting form that POSTs an RS256-signed id_token
//                                 back to the tool's launch endpoint.
//
// Start with: node tests/mock-platform/index.mjs
//
// Configuration is via env: ISSUER, CLIENT_ID, TOOL_LOGIN_URL (the tool's /lti/login),
// TOOL_LAUNCH_URL (the tool's /lti/launch), PORT.

import express from 'express';
import { exportJWK, generateKeyPair, calculateJwkThumbprint, SignJWT, importJWK } from 'jose';

const ISSUER = process.env.ISSUER ?? 'https://lms.mock.local';
const CLIENT_ID = process.env.CLIENT_ID ?? 'spengine-mock-client';
const TOOL_LOGIN_URL = process.env.TOOL_LOGIN_URL ?? 'http://localhost:4000/api/lti/login';
const TOOL_LAUNCH_URL = process.env.TOOL_LAUNCH_URL ?? 'http://localhost:4000/api/lti/launch';
const DEPLOYMENT_ID = process.env.DEPLOYMENT_ID ?? 'dev-deployment-1';
const PORT = Number(process.env.PORT ?? 9000);

const app = express();
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(express.json());

let cachedKey; // { privateJwk, publicJwk, kid }

async function getOrCreateKey() {
  if (cachedKey) return cachedKey;
  // jose v6 defaults WebCrypto key generation to non-extractable; we need to export JWKs.
  const { publicKey, privateKey } = await generateKeyPair('RS256', { modulusLength: 2048, extractable: true });
  const privateJwk = await exportJWK(privateKey);
  const publicJwk = await exportJWK(publicKey);
  publicJwk.alg = 'RS256';
  publicJwk.use = 'sig';
  publicJwk.kid = await calculateJwkThumbprint(publicJwk);
  privateJwk.kid = publicJwk.kid;
  cachedKey = { privateJwk, publicJwk, kid: publicJwk.kid };
  return cachedKey;
}

app.get('/.well-known/jwks', async (_req, res) => {
  const k = await getOrCreateKey();
  res.json({ keys: [k.publicJwk] });
});

// /auth receives the tool's redirect after login initiation. We render an auto-submit form
// that POSTs an id_token back to the tool's launch endpoint. Test can override sub/role/email
// via query params: ?sub=alice&role=Instructor&email=alice@school.edu&context=cs101
app.get('/auth', async (req, res) => {
  const { state, nonce, login_hint, redirect_uri } = req.query;
  if (!state || !nonce) return res.status(400).send('Missing state/nonce');

  // Test fixture knobs (defaults match a real Canvas-like launch).
  const sub = String(req.query.sub ?? 'user-1234');
  const role = String(req.query.role ?? 'Learner');
  const email = req.query.email ? String(req.query.email) : null;
  const contextId = String(req.query.context ?? 'ctx-cs101');
  const contextTitle = String(req.query.contextTitle ?? 'Intro to CS');

  const k = await getOrCreateKey();
  const priv = await importJWK(k.privateJwk, 'RS256');

  // jose v6 drops the generic .setClaim() chainer — custom claims go in the constructor
  // payload; the convenience setters below (issuer/subject/audience/…) override as needed.
  const idToken = await new SignJWT({
    'https://purl.imsglobal.org/spec/lti/claim/message_type': 'LtiResourceLinkRequest',
    'https://purl.imsglobal.org/spec/lti/claim/roles': [`https://purl.imsglobal.org/spec/lti/role/imsrole/${role}`],
    'https://purl.imsglobal.org/spec/lti/claim/context': {
      id: contextId,
      label: contextId,
      title: contextTitle,
    },
    'https://purl.imsglobal.org/spec/lti/claim/resource_link': {
      id: 'rl-1',
      title: contextTitle,
    },
    'https://purl.imsglobal.org/spec/lti/claim/tool_platform_family': 'MockLMS',
    'https://purl.imsglobal.org/spec/lti/claim/deployment_id': DEPLOYMENT_ID,
    nonce,
    name: `Mock ${role} ${sub}`,
    ...(email && { email }),
  })
    .setProtectedHeader({ alg: 'RS256', kid: k.kid, typ: 'JWT' })
    .setIssuer(ISSUER)
    .setSubject(sub)
    .setAudience(CLIENT_ID)
    .setIssuedAt()
    .setExpirationTime('5m')
    .setJti(crypto.randomUUID())
    .sign(priv);

  const launchUrl = redirect_uri || TOOL_LAUNCH_URL;
  res.set('Content-Type', 'text/html').send(`<!doctype html>
<html><body onload="document.forms[0].submit()">
<form method="POST" action="${launchUrl}">
  <input type="hidden" name="id_token" value="${idToken}" />
  <input type="hidden" name="state" value="${state}" />
  <noscript><button type="submit">Continue</button></noscript>
</form>
<pre>login_hint=${login_hint ?? ''}</pre>
</body></html>`);
});

app.get('/', (_req, res) => {
  res.json({
    mock: 'SPEngine LTI mock platform',
    issuer: ISSUER,
    clientId: CLIENT_ID,
    jwks: `http://localhost:${PORT}/.well-known/jwks`,
    auth: `http://localhost:${PORT}/auth`,
    toolLogin: TOOL_LOGIN_URL,
    toolLaunch: TOOL_LAUNCH_URL,
  });
});

app.listen(PORT, () => {
  console.log(`✓ mock LTI platform on http://localhost:${PORT}`);
  console.log(`  issuer: ${ISSUER}`);
  console.log(`  clientId: ${CLIENT_ID}`);
  console.log(`  jwks: http://localhost:${PORT}/.well-known/jwks`);
  console.log(`  auth: http://localhost:${PORT}/auth`);
});
