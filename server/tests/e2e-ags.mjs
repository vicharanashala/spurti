// End-to-end AGS gradebook passback test (Phase C).
//
// Flow: launch as an Instructor (creates/owns a course, captures the AGS service URL from
// the id_token) -> launch as a Learner into the same context (LTI identity + membership) ->
// teacher creates a generic activity -> student completes it and earns SP -> teacher calls
// POST /courses/:courseId/ags/lineitems (creates the gradebook line item) and
// POST /courses/:courseId/ags/scores (posts earned SP) -> verify the mock LMS received a
// result whose scoreGiven exactly matches the SP ledger.
//
// Prereqs: mongod + SPEngine server (http://localhost:4000) + mock LTI platform
// (http://localhost:9000). Run: node tests/e2e-ags.mjs

import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { LtiPlatform } from '../src/models/LtiPlatform.js';
import { User } from '../src/models/User.js';
import { Course } from '../src/models/Course.js';
import { Membership } from '../src/models/Membership.js';
import { Activity } from '../src/models/Activity.js';
import { SpTransaction } from '../src/models/SpTransaction.js';
import { GenericCompletion } from '../src/models/GenericCompletion.js';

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
const STUDENT_SUB = 'ags-student-1';
const CONTEXT_ID = 'ctx-cs303';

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

// Remove artifacts from previous runs so each pass starts clean: the test course and
// everything scoped to it, plus any users created solely by this test.
async function cleanupTestData() {
  const course = await Course.findOne({ 'ltiContext.contextId': CONTEXT_ID });
  if (course) {
    await Membership.deleteMany({ courseId: course._id });
    await SpTransaction.deleteMany({ courseId: course._id });
    await GenericCompletion.deleteMany({ courseId: course._id });
    await Activity.deleteMany({ courseId: course._id });
    await course.deleteOne();
  }
  await User.deleteMany({ 'lti.issuer': FIXTURE.issuer, 'lti.subject': STUDENT_SUB });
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
  console.log('SPEngine LTI 1.3 AGS — Phase C gradebook passback');
  await connectDb();
  try {
    await registerPlatform();
    await cleanupTestData();

    // Instructor launch creates the LTI course and captures the AGS service URL.
    const teacher = await launchAs({
      sub: TEACHER_SUB,
      role: 'Instructor',
      email: 'roster-teacher@school.edu',
      context: CONTEXT_ID,
      contextTitle: 'Econ Principles',
    });
    check('instructor launch returns token + courseId', Boolean(teacher.token && teacher.courseId));

    const course = await Course.findById(teacher.courseId);
    check('course captured AGS service URL', Boolean(course?.ltiContext?.agsUrl), course?.ltiContext?.agsUrl ?? '(none)');

    // Learner launch into the same context gives us an LTI identity + membership to grade.
    const student = await launchAs({
      sub: STUDENT_SUB,
      role: 'Learner',
      email: 'ags-student@school.edu',
      context: CONTEXT_ID,
      contextTitle: 'Econ Principles',
    });
    check('student launch returns token', Boolean(student.token));

    const studentMembership = await Membership.findOne({ courseId: course._id, userId: (await User.findByLtiIdentity(FIXTURE.issuer, STUDENT_SUB))._id });
    check('student membership exists', Boolean(studentMembership), studentMembership ? `role=${studentMembership.role}` : '(none)');

    // Teacher creates a generic activity worth 5 SP.
    const createRes = await fetch(`${TOOL_BASE}/api/courses/${teacher.courseId}/activities`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${teacher.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'generic',
        title: 'Unit 1 Checklist',
        config: { items: ['Read the chapter', 'Attempt the quiz'], minimum: 2, spOnCompletion: 5 },
      }),
    });
    const created = await createRes.json().catch(() => ({}));
    const activityId = created.activity?._id;
    check('teacher created activity', createRes.ok && Boolean(activityId), activityId ?? `status=${createRes.status}`);

    // Student completes the checklist -> earns 5 SP from the ledger.
    const submitRes = await fetch(`${TOOL_BASE}/api/courses/${teacher.courseId}/activities/${activityId}/generic/submit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${student.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: [0, 1] }),
    });
    const submitted = await submitRes.json().catch(() => ({}));
    check('student earns SP on completion', submitRes.ok && submitted.awarded === true, `awardedSp=${submitted.awardedSp}`);

    // Ledger check: one 5 SP activity transaction for this student.
    const studentUser = await User.findByLtiIdentity(FIXTURE.issuer, STUDENT_SUB);
    const ledger = await SpTransaction.aggregate([
      { $match: { courseId: course._id, userId: studentUser._id, activityId: new mongoose.Types.ObjectId(activityId), type: 'activity' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]);
    const ledgerTotal = ledger[0]?.total ?? 0;
    check('ledger total for activity = 5', ledgerTotal === 5, `total=${ledgerTotal}`);

    // Teacher creates the gradebook line item.
    const liRes = await fetch(`${TOOL_BASE}/api/courses/${teacher.courseId}/ags/lineitems`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${teacher.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ activityId, scoreMaximum: 5 }),
    });
    const li = await liRes.json().catch(() => ({}));
    check('line item created in LMS', liRes.ok && Boolean(li.lineItem?.id), li.lineItem?.id ?? `status=${liRes.status}`);
    check('line item scoreMaximum = 5', li.lineItem?.scoreMaximum === 5, `max=${li.lineItem?.scoreMaximum}`);

    const activity = await Activity.findById(activityId);
    check('line item id stored on activity', activity?.ltiLineItem?.id === li.lineItem?.id, activity?.ltiLineItem?.id ?? '(none)');

    // Teacher pushes the scores to the gradebook.
    const scoresRes = await fetch(`${TOOL_BASE}/api/courses/${teacher.courseId}/ags/scores`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${teacher.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ activityId }),
    });
    const scores = await scoresRes.json().catch(() => ({}));
    check('scores posted', scoresRes.ok && scores.ok === true, `status=${scoresRes.status}`);
    check('one student got a score', scores.posted === 1, `posted=${scores.posted}`);
    check('teacher (0 SP) skipped', scores.skipped === 1, `skipped=${scores.skipped}`);

    // Verify the mock LMS received exactly the ledger amount for the LTI subject.
    const mockRes = await fetch(`${li.lineItem.id}/scores`);
    const mock = await mockRes.json().catch(() => ({}));
    const result = mock.results?.[0];
    check('mock LMS received the score', Boolean(result), result ? '' : '(no results)');
    check('score userId = LTI subject', result?.userId === STUDENT_SUB, result?.userId ?? '(none)');
    check('scoreGiven matches ledger', result?.scoreGiven === 5, `scoreGiven=${result?.scoreGiven}`);
    check('scoreMaximum matches line item', result?.scoreMaximum === 5, `scoreMaximum=${result?.scoreMaximum}`);
    check('grading progress = FullyGraded', result?.gradingProgress === 'FullyGraded', result?.gradingProgress ?? '(none)');

    // LTI status endpoint exposes the line item + the persisted push summary.
    const statusRes = await fetch(`${TOOL_BASE}/api/courses/${teacher.courseId}/lti/status`, {
      headers: { Authorization: `Bearer ${teacher.token}` },
    });
    const status = await statusRes.json().catch(() => ({}));
    const activityStatus = status.activities?.find((a) => String(a.activityId) === String(activityId));
    check('lti status returns ok', statusRes.ok && status.mapped === true, `status=${statusRes.status}`);
    check('lti status shows line item id', activityStatus?.lineItemId === li.lineItem?.id, activityStatus?.lineItemId ?? '(none)');
    check('lti status shows last score push', activityStatus?.lastScoreSync?.posted === 1, activityStatus?.lastScoreSync ? `posted=${activityStatus.lastScoreSync.posted}` : '(none)');

    const activityAfter = await Activity.findById(activityId);
    check('last score sync stored on activity', Boolean(activityAfter?.ltiLineItem?.lastScoreSync?.at), activityAfter?.ltiLineItem?.lastScoreSync?.at ? '' : '(none)');
  } finally {
    await disconnectDb();
  }

  console.log(failures === 0 ? '\n✔ ALL AGS E2E CHECKS PASSED' : `\n✖ ${failures} AGS E2E CHECK(S) FAILED`);
  // Avoid process.exit(): it races with undici/mongoose handles and crashes on Windows
  // (libuv assertion). Setting the exit code lets Node drain the loop and exit cleanly.
  process.exitCode = failures === 0 ? 0 : 1;
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
