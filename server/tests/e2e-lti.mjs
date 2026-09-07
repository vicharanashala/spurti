// End-to-end LTI 1.3 launch test (Phase A).
//
// Flow: register the mock platform -> GET /api/lti/login (OIDC login initiation) ->
// mock /auth returns a signed id_token form -> POST id_token+state to /api/lti/launch ->
// expect 302 to CLIENT_ORIGIN/lti/redirect with a fresh access token -> verify the token
// via /api/auth/me -> verify User / Course / Membership were provisioned in Mongo.
//
// Prereqs: mongod + SPEngine server (http://localhost:4000) + mock LTI platform
// (http://localhost:9000, tests/mock-platform/index.mjs). Run: node tests/e2e-lti.mjs

import { connectDb, disconnectDb } from '../src/config/db.js';
import { LtiPlatform } from '../src/models/LtiPlatform.js';
import { User } from '../src/models/User.js';
import { Course } from '../src/models/Course.js';
import { Membership } from '../src/models/Membership.js';

const TOOL_BASE = process.env.TOOL_BASE ?? 'http://localhost:4000';
const MOCK_BASE = process.env.MOCK_BASE ?? 'http://localhost:9000';
const LAUNCH_URL = `${TOOL_BASE}/api/lti/launch`;
const LOGIN_URL = `${TOOL_BASE}/api/lti/login`;
const ME_URL = `${TOOL_BASE}/api/auth/me`;

const FIXTURE = {
  name: 'Mock LMS (E2E)',
  issuer: 'https://lms.mock.local',
  clientId: 'spengine-mock-client',
  authEndpoint: `${MOCK_BASE}/auth`,
  tokenEndpoint: `${MOCK_BASE}/token`,
  jwksUrl: `${MOCK_BASE}/.well-known/jwks`,
  deploymentIds: ['dev-deployment-1'],
};

let failures = 0;

function check(label, ok, detail = '') {
  const mark = ok ? '✔' : '✖';
  console.log(`  ${mark} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

async function registerPlatform() {
  const existing = await LtiPlatform.findOne({ issuer: FIXTURE.issuer, clientId: FIXTURE.clientId });
  if (existing) {
    await existing.set(FIXTURE).save();
  } else {
    await LtiPlatform.create(FIXTURE);
  }
  console.log('✔ registered mock LTI platform');
}

async function stepLogin() {
  const url = new URL(LOGIN_URL);
  url.searchParams.set('iss', FIXTURE.issuer);
  url.searchParams.set('client_id', FIXTURE.clientId);
  url.searchParams.set('login_hint', 'user-1234');
  url.searchParams.set('target_link_uri', LAUNCH_URL);
  url.searchParams.set('deployment_id', 'dev-deployment-1');

  const res = await fetch(url, { redirect: 'manual' });
  check('login returns 302', res.status === 302, `status=${res.status}`);
  const location = res.headers.get('location');
  check('login redirects to mock auth', location?.includes('/auth'), location ?? '(no location)');
  if (!location) return null;
  check('login carries state+nonce', location.includes('state=') && location.includes('nonce='));
  return location;
}

async function stepAuth(location) {
  const res = await fetch(location, { redirect: 'manual' });
  const html = await res.text();
  const idToken = html.match(/name="id_token" value="([^"]+)"/)?.[1];
  const state = html.match(/name="state" value="([^"]+)"/)?.[1];
  const action = html.match(/<form method="POST" action="([^"]+)"/)?.[1];
  check('mock auth returns id_token form', Boolean(idToken), `action=${action ?? '(none)'}`);
  return { idToken, state, action };
}

async function stepLaunch({ idToken, state }) {
  if (!idToken || !state) return null;
  const body = new URLSearchParams({ id_token: idToken, state });
  const res = await fetch(LAUNCH_URL, { method: 'POST', body, redirect: 'manual' });
  check('launch returns 302', res.status === 302, `status=${res.status}`);
  const location = res.headers.get('location');
  if (location) {
    const u = new URL(location);
    const token = u.searchParams.get('token');
    const courseId = u.searchParams.get('courseId');
    check('launch redirects to /lti/redirect', u.pathname.endsWith('/lti/redirect'), location);
    check('launch mints access token', Boolean(token));
    check('launch passes courseId', Boolean(courseId));
    return { token, courseId };
  }
  return null;
}

async function verifySession(token) {
  if (!token) return;
  const res = await fetch(ME_URL, { headers: { Authorization: `Bearer ${token}` } });
  const json = await res.json().catch(() => ({}));
  check('access token works (/auth/me)', res.ok && Boolean(json.user?.id), `user=${json.user?.email ?? '(none)'}`);
  return json.user;
}

async function verifyDb(subject, courseId) {
  const user = await User.findByLtiIdentity(FIXTURE.issuer, subject);
  check('user created with (iss, sub) identity', Boolean(user), user?.email ?? '(none)');

  const course = await Course.findOne({
    'ltiContext.issuer': FIXTURE.issuer,
    'ltiContext.contextId': 'ctx-cs101',
  });
  check('course mapped from ltiContext', Boolean(course), course?.title ?? '(none)');
  if (!course) return;

  const membership = await Membership.findOne({ courseId: course._id, userId: user?._id });
  check('membership created for launch user', Boolean(membership), membership ? `role=${membership.role}` : '(none)');
  check('membership role is student', membership?.role === 'student', membership?.role ?? '(none)');

  if (courseId && course) {
    check('redirect courseId matches mapped course', String(course._id) === courseId);
  }
}

async function run() {
  console.log('SPEngine LTI 1.3 E2E — Phase A launch');
  await connectDb();
  try {
    await registerPlatform();

    const authLocation = await stepLogin();
    if (authLocation) {
      const { idToken, state } = await stepAuth(authLocation);
      const launch = await stepLaunch({ idToken, state });
      if (launch) {
        await verifySession(launch.token);
        await verifyDb('user-1234', launch.courseId);
      }
    }
  } finally {
    await disconnectDb();
  }

  console.log(failures === 0 ? '\n✔ ALL E2E CHECKS PASSED' : `\n✖ ${failures} E2E CHECK(S) FAILED`);
  // Avoid process.exit(): it races with undici/mongoose handles and crashes on Windows
  // (libuv assertion). Setting the exit code lets Node drain the loop and exit cleanly.
  process.exitCode = failures === 0 ? 0 : 1;
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
