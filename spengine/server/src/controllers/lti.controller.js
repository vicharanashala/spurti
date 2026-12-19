import crypto from 'node:crypto';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { LtiPlatform } from '../models/LtiPlatform.js';
import { User } from '../models/User.js';
import { Course } from '../models/Course.js';
import { Membership } from '../models/Membership.js';
import { verifyIdToken } from '../services/lti.js';
import { createLaunchState, consumeLaunchState } from '../services/ltiState.js';
import { signAccessToken } from '../utils/tokens.js';
import { isoWeek } from '../utils/isoWeek.js';
import { env } from '../config/env.js';

const LTI_ROLES = 'https://purl.imsglobal.org/spec/lti/claim/roles';
const LTI_CONTEXT = 'https://purl.imsglobal.org/spec/lti/claim/context';
const LTI_DEPLOYMENT = 'https://purl.imsglobal.org/spec/lti/claim/deployment_id';
const LTI_RESOURCE_LINK = 'https://purl.imsglobal.org/spec/lti/claim/resource_link';
const LTI_CUSTOM = 'https://purl.imsglobal.org/spec/lti/claim/custom';
const LTI_NRPS = 'https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice';
const LTI_AGS = 'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint';
const LTI_EMAIL = 'email';
const LTI_NAME = 'name';

function mapRole(roles) {
  if (!Array.isArray(roles)) return 'student';
  if (roles.some((r) => /Administrator/i.test(r))) return 'admin';
  if (roles.some((r) => /Instructor|Teacher/i.test(r))) return 'teacher';
  return 'student';
}

function safeClaim(payload, key) {
  return payload?.[key] ?? null;
}

// OIDC login initiation. The platform sends the user here with iss + client_id + login_hint
// + target_link_uri + lti_message_hint + (optional) deployment_id. We create a state/nonce
// pair, then redirect back to the platform's auth endpoint.
export const login = asyncHandler(async (req, res) => {
  const iss = req.query.iss ?? req.body?.iss;
  const clientId = req.query.client_id ?? req.body?.client_id;
  const loginHint = req.query.login_hint ?? req.body?.login_hint;
  const targetLinkUri = req.query.target_link_uri ?? req.body?.target_link_uri;
  const ltiMessageHint = req.query.lti_message_hint ?? req.body?.lti_message_hint;

  if (!iss || !clientId || !loginHint || !targetLinkUri) {
    throw ApiError.badRequest('Missing required OIDC login params: iss, client_id, login_hint, target_link_uri');
  }

  const platform = await LtiPlatform.findOne({ issuer: iss, clientId, isActive: true });
  if (!platform) throw ApiError.badRequest(`Unknown LTI platform (${iss})`);

  const { state, nonce } = createLaunchState();
  const deploymentId = req.query.deployment_id ?? req.body?.deployment_id;

  res.redirect(
    302,
    buildAuthRedirect(platform, { state, nonce, loginHint, redirectUri: targetLinkUri, deploymentId })
  );
});

function buildAuthRedirect(platform, { state, nonce, loginHint, redirectUri, deploymentId }) {
  const url = new URL(platform.authEndpoint);
  url.searchParams.set('scope', 'openid');
  url.searchParams.set('response_type', 'id_token');
  url.searchParams.set('response_mode', 'form_post');
  url.searchParams.set('prompt', 'none');
  url.searchParams.set('client_id', platform.clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('login_hint', loginHint);
  url.searchParams.set('state', state);
  url.searchParams.set('nonce', nonce);
  if (deploymentId) url.searchParams.set('deployment_id', deploymentId);
  url.searchParams.set('lti_message_hint', 'LtiResourceLinkRequest');
  return url.toString();
}

// Launch handler. The platform POSTs id_token + state here. We verify, upsert user +
// course + membership, and redirect the browser to the client /lti/redirect with a fresh
// SPEngine access token so the client can bootstrap a session.
export const launch = asyncHandler(async (req, res) => {
  const idToken = req.body?.id_token;
  const state = req.body?.state;
  if (!idToken || !state) throw ApiError.badRequest('Missing id_token or state');

  const stateEntry = consumeLaunchState(state);
  if (!stateEntry) throw ApiError.unauthorized('Invalid or expired state (possible replay)');

  // Decode (without verifying) just to extract iss + client_id + deployment_id so we
  // know which platform row to look up before running the full signature verify.
  const decoded = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString());
  const issuer = decoded.iss;
  const audience = Array.isArray(decoded.aud) ? decoded.aud[0] : decoded.aud;
  const deploymentIdHint = safeClaim(decoded, LTI_DEPLOYMENT) ?? undefined;

  const payload = await verifyIdToken(idToken, {
    issuer,
    clientId: audience,
    expectedNonce: stateEntry.nonce,
    deploymentId: deploymentIdHint,
  });

  const subject = payload.sub;
  const roles = payload[LTI_ROLES] ?? [];
  const ltiRole = mapRole(roles);
  const email = payload[LTI_EMAIL] || payload[LTI_CUSTOM]?.email || null;
  const name = payload[LTI_NAME] || payload[LTI_CUSTOM]?.name || `LTI User ${subject.slice(0, 6)}`;
  const context = safeClaim(payload, LTI_CONTEXT);
  const deploymentId = safeClaim(payload, LTI_DEPLOYMENT);
  const resourceLink = safeClaim(payload, LTI_RESOURCE_LINK);

  if (!subject || !context?.id || !deploymentId) {
    throw ApiError.badRequest('id_token missing required claims (sub, context.id, deployment_id)');
  }

  // Upsert user: stable identity is (issuer, subject). If the user already exists, we
  // update their name/role if LMS data changed; otherwise we create them.
  let user = await User.findByLtiIdentity(issuer, subject);
  if (!user) {
    // Try to claim an existing account by email if the LMS sent one and we haven't seen
    // this (iss, sub) yet — common when a student uses a different LMS the next term.
    if (email) user = await User.findOne({ email: email.toLowerCase() });

    if (!user) {
      // No prior identity: mint a placeholder email (LTI spec doesn't require one) and a
      // random password (LTI users log in via the LMS, never with the password).
      const placeholderEmail = email || `lti-${subject}@${issuer.replace(/[^a-z0-9]/gi, '-').toLowerCase()}`;
      const passwordHash = await User.hashPassword(crypto.randomBytes(24).toString('hex'));
      user = await User.create({
        name,
        email: placeholderEmail,
        passwordHash,
        role: ltiRole,
        lti: [{ issuer, subject, platformUserId: subject }],
      });
    } else {
      // Existing email match: append the new (issuer, subject) identity.
      user.lti.push({ issuer, subject, platformUserId: subject });
      if (user.role !== 'admin') user.role = ltiRole;
      await user.save();
    }
  }

  // Upsert course: (issuer, deploymentId, contextId) maps 1:1 to a Course. The first
  // launch creates the course; the first Instructor becomes the ownerId.
  let course = await Course.findOne({
    'ltiContext.issuer': issuer,
    'ltiContext.deploymentId': deploymentId,
    'ltiContext.contextId': context.id,
  });

  if (!course) {
    course = await Course.create({
      title: context.title || context.label || 'LTI Course',
      description: 'Course created from an LTI 1.3 launch.',
      ownerId: user._id,
      ltiContext: { issuer, deploymentId, contextId: context.id },
    });
  }

  // Keep the course's LTI mapping current: the registered clientId and the NRPS / AGS
  // service endpoints handed to us in the launch. Needed for Phase B (roster sync) and
  // Phase C (grade passback) before the teacher triggers them.
  const nrps = safeClaim(payload, LTI_NRPS);
  const ags = safeClaim(payload, LTI_AGS);
  const ltiContext = {
    issuer,
    clientId: audience,
    deploymentId,
    contextId: context.id,
    ...(nrps?.context_memberships_url && { nrpsUrl: nrps.context_memberships_url }),
    ...(ags?.lineitems && { agsUrl: ags.lineitems }),
  };
  if (JSON.stringify(ltiContext) !== JSON.stringify(course.ltiContext?.toObject?.() ?? course.ltiContext)) {
    course.ltiContext = ltiContext;
    await course.save();
  }

  // Upsert membership: bulk-style idempotent upsert with the right per-course role.
  const membershipRole = ltiRole === 'admin' ? 'teacher' : ltiRole;
  await Membership.findOneAndUpdate(
    { courseId: course._id, userId: user._id },
    { $set: { role: membershipRole, status: 'active' }, $setOnInsert: { cohortWeek: isoWeek(new Date()), joinedAt: new Date() } },
    { upsert: true, new: true }
  );

  // Mint an SPEngine access token so the client can bootstrap its session.
  const accessToken = signAccessToken(user);

  // Redirect the browser to the client /lti/redirect route with the token in the URL
  // query string. Fragments are not sent in HTTP requests; we use query params so the
  // client can read the token and store it. (The token has the regular access TTL.)
  const redirectUrl = new URL(`${env.CLIENT_ORIGIN}/lti/redirect`);
  redirectUrl.searchParams.set('token', accessToken);
  redirectUrl.searchParams.set('courseId', course._id.toString());
  redirectUrl.searchParams.set('aid', resourceLink?.id ?? '');
  res.redirect(302, redirectUrl.toString());
});
