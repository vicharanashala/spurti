import { Router } from 'express';
import express from 'express';
import { login, launch } from '../controllers/lti.controller.js';
import { getJwks } from '../models/LtiToolKey.js';
import { registrationConfig } from '../controllers/ltiPlatform.controller.js';

// Mounted at /api/lti. All endpoints here are PUBLIC — they are reached by the LMS or
// the user's browser, not by SPEngine's JWT-protected UI.
const router = Router();

// OIDC 3rd-party initiated login. The platform sends the user here with iss/client_id/
// login_hint/target_link_uri/etc.; we bounce back to the platform auth endpoint with a
// state/nonce pair, then they POST the id_token back to /launch.
router.get('/login', login);
router.post('/login', login);

// Launch handler. The platform POSTs id_token + state here (form_post response_mode).
router.post(
  '/launch',
  express.urlencoded({ extended: false, limit: '64kb' }),
  launch
);

// Tool JWKS — published so the LMS can verify our future client_assertion signatures
// (used in Phase B/C for OAuth2 token exchange). no-store so key rotation propagates to
// the LMS without waiting on a cache TTL.
router.get('/.well-known/jwks', async (_req, res) => {
  const jwks = await getJwks();
  res.set('Cache-Control', 'no-store');
  res.json(jwks);
});

// Tool registration manifest. LMS admins paste this into their tool config.
router.get('/.well-known/lti-configuration', registrationConfig);
router.get('/registration', registrationConfig);

export default router;
