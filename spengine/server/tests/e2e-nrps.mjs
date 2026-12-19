// End-to-end NRPS roster sync test (Phase B).
//
// Flow: register the mock platform -> launch as an Instructor (creates/owns a fresh course
// and captures the NRPS service URL from the id_token) -> call POST /courses/:courseId/members/nrps
// with the teacher token -> the tool exchanges a client_assertion at the mock /token, fetches
// the roster from the mock /nps, and bulk-upserts Users + Memberships.
//
// Asserts: Active roster members get memberships (launcher=teacher, three learners),
// the Inactive dropout is skipped, and new users carry the (iss, sub) LTI identity.
//
// Prereqs: mongod + SPEngine server (http://localhost:4000) + mock LTI platform
// (http://localhost:9000). Run: node tests/e2e-nrps.mjs

import { connectDb, disconnectDb } from '../src/config/db.js';
import { LtiPlatform } from '../src/models/LtiPlatform.js';
import { User } from '../src/models/User.js';
import { Course } from '../src/models/Course.js';
import { Membership } from '../src/models/Membership.js';

const TOOL_BASE = process.env.TOOL_BASE ?? 'http://localhost:4000';
const MOCK_BASE = process.env.MOCK_BASE ?? 'http://localhost:9000';
const LAUNCH_URL = `${TOOL_BASE}/api/lti/launch`;
const LOGIN_URL = `${TOOL_BASE}/api/lti/login`;

const FIXTURE = {
  name: 'Mock LMS (E2E)',
  issuer: 'https://lms.mock.local',
  clientId: 'spengine-mock-client',
  authEndpoint: `${MOCK_BASE}/auth`,
  tokenEndpoint: `${MOCK_BASE}/token`,
  jwksUrl: `${MOCK_BASE}/.well-known/jwks`,
  deploymentIds: ['dev-deployment-1'],
};

const TEACHER_SUB = 'user-teacher-1';
const CONTEXT_ID = 'ctx-cs202';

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
}

// Remove artifacts from previous runs so each pass starts clean: memberships for the test
// course and any users created solely by this test (roster learners). Shared accounts
// (user-1234, user-teacher-1) are kept but their test-course memberships are cleared.
async function cleanupTestData() {
  const course = await Course.findOne({ 'ltiContext.contextId': CONTEXT_ID });
  if (!course) return;

  const ltiSubs = ['user-1234', 'user-teacher-1', 'roster-student-1', 'roster-student-2', 'roster-dropout'];
  const users = await User.find({ 'lti.issuer': FIXTURE.issuer, 'lti.subject': { $in: ltiSubs } })
    .select('_id lti')
    .lean();
  const userIds = users.map((u) => u._id);
  await Membership.deleteMany({ courseId: course._id, userId: { $in: userIds } });

  const testOnlySubs = ['roster-student-1', 'roster-student-2', 'roster-dropout'];
  await User.deleteMany({ 'lti.issuer': FIXTURE.issuer, 'lti.subject': { $in: testOnlySubs } });
}

// Run the full OIDC launch as a given mock user; returns { token, courseId }.
async function launchAs({ sub, role, email, context, contextTitle }) {
  const login = new URL(LOGIN_URL);
  login.searchParams.set('iss', FIXTURE.issuer);
  login.searchParams.set('client_id', FIXTURE.clientId);
  login.searchParams.set('login_hint', sub);
  login.searchParams.set('target_link_uri', LAUNCH_URL);
  login.searchParams.set('deployment_id', 'dev-deployment-1');

  const loginRes = await fetch(login, { redirect: 'manual' });
  const authLocation = loginRes.headers.get('location');

  const authQuery = new URL(authLocation);
  authQuery.searchParams.set('sub', sub);
  authQuery.searchParams.set('role', role);
  if (email) authQuery.searchParams.set('email', email);
  authQuery.searchParams.set('context', context);
  authQuery.searchParams.set('contextTitle', contextTitle);

  const authRes = await fetch(authQuery, { redirect: 'manual' });
  const html = await authRes.text();
  const idToken = html.match(/name="id_token" value="([^"]+)"/)?.[1];
  const state = html.match(/name="state" value="([^"]+)"/)?.[1];

  const body = new URLSearchParams({ id_token: idToken, state });
  const launchRes = await fetch(LAUNCH_URL, { method: 'POST', body, redirect: 'manual' });
  const u = new URL(launchRes.headers.get('location'));
  return { token: u.searchParams.get('token'), courseId: u.searchParams.get('courseId') };
}

async function run() {
  console.log('SPEngine LTI 1.3 NRPS — Phase B roster sync');
  await connectDb();
  try {
    await registerPlatform();
    await cleanupTestData();

    // Instructor launch creates the LTI course and captures the NRPS service URL.
    const teacher = await launchAs({
      sub: TEACHER_SUB,
      role: 'Instructor',
      email: 'roster-teacher@school.edu',
      context: CONTEXT_ID,
      contextTitle: 'Data Structures',
    });
    check('instructor launch returns token + courseId', Boolean(teacher.token && teacher.courseId));

    const meRes = await fetch(`${TOOL_BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${teacher.token}` },
    });
    const me = await meRes.json();
    check('instructor token works (/auth/me)', meRes.ok && me.user?.role === 'teacher', me.user?.email ?? '(none)');

    // Trigger the roster sync.
    const syncRes = await fetch(`${TOOL_BASE}/api/courses/${teacher.courseId}/members/nrps`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${teacher.token}` },
    });
    const sync = await syncRes.json().catch(() => ({}));
    check('roster sync returns ok', syncRes.ok && sync.ok === true, `status=${syncRes.status}`);
    check('sync reports roster size', sync.roster === 4, `roster=${sync.roster}`);

    const course = await Course.findById(teacher.courseId);
    check('course captured NRPS service URL', Boolean(course?.ltiContext?.nrpsUrl), course?.ltiContext?.nrpsUrl ?? '(none)');
    check('course captured clientId', course?.ltiContext?.clientId === FIXTURE.clientId, course?.ltiContext?.clientId ?? '(none)');

    // LTI status endpoint exposes the mapping + the persisted sync summary.
    const statusRes = await fetch(`${TOOL_BASE}/api/courses/${teacher.courseId}/lti/status`, {
      headers: { Authorization: `Bearer ${teacher.token}` },
    });
    const status = await statusRes.json().catch(() => ({}));
    check('lti status returns ok', statusRes.ok && status.mapped === true, `status=${statusRes.status}`);
    check('lti status shows last roster sync', status.lastRosterSync?.roster === 4, status.lastRosterSync ? `roster=${status.lastRosterSync.roster}` : '(none)');
    check('lti status lists AGS URL', Boolean(status.agsUrl), status.agsUrl ?? '(none)');

    // Assert memberships from the roster.
    const expected = [
      { sub: TEACHER_SUB, role: 'teacher' },
      { sub: 'user-1234', role: 'student' },
      { sub: 'roster-student-1', role: 'student' },
      { sub: 'roster-student-2', role: 'student' },
    ];
    for (const { sub, role } of expected) {
      const user = await User.findByLtiIdentity(FIXTURE.issuer, sub);
      const membership = user
        ? await Membership.findOne({ courseId: course._id, userId: user._id, status: 'active' })
        : null;
      check(`membership for ${sub} (${role})`, Boolean(membership), membership ? `role=${membership.role}` : '(none)');
      if (membership) check(`role of ${sub} is ${role}`, membership.role === role, membership.role);
    }

    // Inactive member must be skipped.
    const dropout = await User.findByLtiIdentity(FIXTURE.issuer, 'roster-dropout');
    const dropoutMembership = dropout
      ? await Membership.findOne({ courseId: course._id, userId: dropout._id })
      : null;
    check('inactive dropout skipped', !dropoutMembership, dropoutMembership ? 'present' : 'absent');
  } finally {
    await disconnectDb();
  }

  console.log(failures === 0 ? '\n✔ ALL NRPS E2E CHECKS PASSED' : `\n✖ ${failures} NRPS E2E CHECK(S) FAILED`);
  // Avoid process.exit(): it races with undici/mongoose handles and crashes on Windows
  // (libuv assertion). Setting the exit code lets Node drain the loop and exit cleanly.
  process.exitCode = failures === 0 ? 0 : 1;
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
