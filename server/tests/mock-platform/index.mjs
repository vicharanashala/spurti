// Mock LTI 1.3 platform for local end-to-end testing.
//
//   - /.well-known/jwks ........ serves its own public JWKS
//   - /auth ..................... captures the OIDC auth request and renders an
//                                 auto-submitting form that POSTs an RS256-signed id_token
//                                 back to the tool's launch endpoint.
//   - /token .................... OAuth2 token endpoint: validates the tool's
//                                 client_assertion (against the tool's published JWKS) and
//                                 mints a bearer access_token for service calls.
//   - /nps ...................... NRPS NamesAndRoles service: returns the roster for the
//                                 context when called with the issued bearer token.
//   - /lineitems ................ AGS line-items collection: create (POST) / update (PUT)
//                                 line items and accept score submissions
//                                 (POST /lineitems/:id/scores), stored for E2E assertions.
//
// Start with: node tests/mock-platform/index.mjs
//
// Configuration is via env: ISSUER, CLIENT_ID, TOOL_LOGIN_URL (the tool's /lti/login),
// TOOL_LAUNCH_URL (the tool's /lti/launch), PORT.

import crypto from 'node:crypto';
import express from 'express';
import { exportJWK, generateKeyPair, calculateJwkThumbprint, SignJWT, importJWK, createRemoteJWKSet, jwtVerify } from 'jose';

const ISSUER = process.env.ISSUER ?? 'https://lms.mock.local';
const CLIENT_ID = process.env.CLIENT_ID ?? 'spengine-mock-client';
const TOOL_LOGIN_URL = process.env.TOOL_LOGIN_URL ?? 'http://localhost:4000/api/lti/login';
const TOOL_LAUNCH_URL = process.env.TOOL_LAUNCH_URL ?? 'http://localhost:4000/api/lti/launch';
const TOOL_JWKS_URL = process.env.TOOL_JWKS_URL ?? 'http://localhost:4000/api/lti/.well-known/jwks';
const DEPLOYMENT_ID = process.env.DEPLOYMENT_ID ?? 'dev-deployment-1';
const PORT = Number(process.env.PORT ?? 9000);
const TOKEN_ENDPOINT = process.env.TOKEN_ENDPOINT ?? `http://localhost:${PORT}/token`;
const NRPS_URL = process.env.NRPS_URL ?? `http://localhost:${PORT}/nps`;
const AGS_URL = process.env.AGS_URL ?? `http://localhost:${PORT}/lineitems`;

// NRPS roster returned by /nps. The E2E asserts memberships are created for the Active
// members (including the launch user) and skipped for the Inactive one.
const DEFAULT_ROSTER = [
  { user_id: 'user-1234', name: 'Roster Learner', email: 'roster-learner@school.edu', roles: ['http://purl.imsglobal.org/vocab/lis/v2/membership#Learner'], status: 'Active' },
  { user_id: 'roster-student-1', name: 'Roster Student One', email: 'roster1@school.edu', roles: ['http://purl.imsglobal.org/vocab/lis/v2/membership#Learner'], status: 'Active' },
  { user_id: 'roster-student-2', name: 'Roster Student Two', email: 'roster2@school.edu', roles: ['http://purl.imsglobal.org/vocab/lis/v2/membership#Learner'], status: 'Active' },
  { user_id: 'user-teacher-1', name: 'Roster Teacher', email: 'roster-teacher@school.edu', roles: ['http://purl.imsglobal.org/vocab/lis/v2/membership#Instructor'], status: 'Active' },
  { user_id: 'roster-dropout', name: 'Left Student', email: 'dropout@school.edu', roles: ['http://purl.imsglobal.org/vocab/lis/v2/membership#Learner'], status: 'Inactive' },
];

const issuedTokens = new Map(); // access_token -> expiresAt

const app = express();
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
// express.json() only parses 'application/json' by default — LTI AGS uses its own
// +json media types, so register them explicitly or the tool's payloads arrive empty.
app.use(
  express.json({
    limit: '1mb',
    type: ['application/json', 'application/vnd.ims.lti.v1.lineitem+json', 'application/vnd.ims.lti.v1.score+json'],
  })
);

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
// The login_hint may also carry fixture overrides as "sub|role|context|contextTitle" so a
// single browser link can launch as a specific person/course (query params win if both set).
app.get('/auth', async (req, res) => {
  const { state, nonce, login_hint, redirect_uri } = req.query;
  if (!state || !nonce) return res.status(400).send('Missing state/nonce');

  // Test fixture knobs (defaults match a real Canvas-like launch).
  let sub = String(req.query.sub ?? 'user-1234');
  let role = String(req.query.role ?? 'Learner');
  let contextId = String(req.query.context ?? 'ctx-cs101');
  let contextTitle = String(req.query.contextTitle ?? 'Intro to CS');
  const email = req.query.email ? String(req.query.email) : null;
  if (login_hint && String(login_hint).includes('|')) {
    const [hSub, hRole, hContext, hTitle] = String(login_hint).split('|');
    if (hSub) sub = hSub;
    if (hRole) role = hRole;
    if (hContext) contextId = hContext;
    if (hTitle) contextTitle = hTitle;
  }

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
    'https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice': {
      context_memberships_url: NRPS_URL,
      service_versions: ['2.0'],
    },
    'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': {
      lineitems: AGS_URL,
      lineitem: AGS_URL,
      scope: ['https://purl.imsglobal.org/spec/lti-ags/scope/lineitem', 'https://purl.imsglobal.org/spec/lti-ags/scope/score'],
    },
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

// OAuth2 token endpoint. The tool exchanges a client_assertion (RS256 JWT signed with its
// own private key) for an access token. We verify the assertion against the tool's published
// JWKS and the expected iss/aud, then hand out an opaque bearer token.
app.post('/token', async (req, res) => {
  const { grant_type, client_assertion_type, client_assertion } = req.body ?? {};
  if (grant_type !== 'client_credentials' || client_assertion_type !== 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer' || !client_assertion) {
    return res.status(400).json({ error: 'invalid_request' });
  }

  try {
    const jwks = createRemoteJWKSet(new URL(TOOL_JWKS_URL));
    await jwtVerify(client_assertion, jwks, {
      issuer: CLIENT_ID,
      audience: TOKEN_ENDPOINT,
    });
  } catch (err) {
    return res.status(401).json({ error: 'invalid_client', error_description: `client_assertion verification failed: ${err.message}` });
  }

  const token = crypto.randomBytes(24).toString('hex');
  issuedTokens.set(token, Date.now() + 60 * 60 * 1000);
  res.json({ access_token: token, token_type: 'Bearer', expires_in: 3600, scope: req.body.scope ?? '' });
});

// NRPS NamesAndRoles service. Requires the bearer token minted by /token.
app.get('/nps', (req, res) => {
  const auth = req.headers.authorization ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token || !issuedTokens.get(token)) {
    return res.status(401).json({ error: 'invalid_token' });
  }
  const contextId = String(req.query.context_id ?? 'ctx-cs101');
  const contextTitle = String(req.query.contextTitle ?? 'Intro to CS');
  res.json({
    id: `nps-${contextId}`,
    context: { id: contextId, title: contextTitle },
    members: DEFAULT_ROSTER,
  });
});

// AGS line-items + scores. Store what the tool submits so the E2E can assert that the LMS
// received exactly the score the SP ledger says each student earned.
const lineItems = new Map(); // id -> line item
const scoresByLineItem = new Map(); // id -> [result]
let lineItemSeq = 0;

function requireToken(req, res) {
  const auth = req.headers.authorization ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token || !issuedTokens.get(token)) {
    res.status(401).json({ error: 'invalid_token' });
    return null;
  }
  return token;
}

// Create a line item (POST the collection) or update one (PUT its id).
app.post('/lineitems', (req, res) => {
  if (!requireToken(req, res)) return;
  const body = req.body ?? {};
  lineItemSeq += 1;
  const id = `${AGS_URL}/li-${lineItemSeq}`;
  const li = {
    id,
    label: body.label ?? 'Untitled line item',
    scoreMaximum: body.scoreMaximum ?? 1,
    resourceId: body.resourceId ?? null,
    tag: body.tag ?? null,
    startDateTime: body.startDateTime ?? new Date().toISOString(),
  };
  lineItems.set(id, li);
  scoresByLineItem.set(id, []);
  res.status(201).json(li);
});

app.put('/lineitems/:liId', (req, res) => {
  if (!requireToken(req, res)) return;
  const id = `${AGS_URL}/${req.params.liId}`;
  const existing = lineItems.get(id);
  if (!existing) return res.status(404).json({ error: 'lineitem_not_found' });
  const body = req.body ?? {};
  const updated = {
    ...existing,
    label: body.label ?? existing.label,
    scoreMaximum: body.scoreMaximum ?? existing.scoreMaximum,
    resourceId: body.resourceId ?? existing.resourceId,
    tag: body.tag ?? existing.tag,
  };
  lineItems.set(id, updated);
  res.json(updated);
});

// Score submission (the tool POSTs to <lineItemId>/scores).
app.post('/lineitems/:liId/scores', (req, res) => {
  if (!requireToken(req, res)) return;
  const id = `${AGS_URL}/${req.params.liId}`;
  if (!lineItems.get(id)) return res.status(404).json({ error: 'lineitem_not_found' });
  const result = { lineItemId: id, ...(req.body ?? {}), receivedAt: new Date().toISOString() };
  scoresByLineItem.get(id).push(result);
  res.status(200).json({});
});

// Read back the stored results — an E2E assertion helper (not a standard LMS endpoint, so
// it is intentionally unauthenticated: the tool's access token is internal to the server).
app.get('/lineitems/:liId/scores', (req, res) => {
  const id = `${AGS_URL}/${req.params.liId}`;
  res.json({ results: scoresByLineItem.get(id) ?? [] });
});

app.get('/', (_req, res) => {
  res.json({
    mock: 'SPEngine LTI mock platform',
    issuer: ISSUER,
    clientId: CLIENT_ID,
    jwks: `http://localhost:${PORT}/.well-known/jwks`,
    auth: `http://localhost:${PORT}/auth`,
    token: TOKEN_ENDPOINT,
    nrps: NRPS_URL,
    ags: AGS_URL,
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
  console.log(`  nrps: ${NRPS_URL}`);
  console.log(`  ags: ${AGS_URL}`);
});
