// End-to-end tool key rotation test (Phase D).
//
// Flow: login as admin -> snapshot the published tool JWKS -> rotate the tool signing key
// -> verify the JWKS now carries BOTH the old (grace) and new kid -> trigger an NRPS sync,
// which signs a client_assertion with the NEW key and exchanges it at the mock /token
// (which verifies against the tool JWKS), proving the whole signing chain still works.
//
// Prereqs: mongod + SPEngine server (http://localhost:4000) + mock LTI platform
// (http://localhost:9000). Run: node tests/e2e-key.mjs

import { connectDb, disconnectDb } from '../src/config/db.js';
import { LtiPlatform } from '../src/models/LtiPlatform.js';
import { Course } from '../src/models/Course.js';
import { Membership } from '../src/models/Membership.js';

const TOOL_BASE = process.env.TOOL_BASE ?? 'http://localhost:4000';
const MOCK_BASE = process.env.MOCK_BASE ?? 'http://localhost:9000';
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@spengine.local';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? 'admin12345';

const FIXTURE = {
  name: 'Mock LMS (E2E)',
  issuer: 'https://lms.mock.local',
  clientId: 'spengine-mock-client',
  authEndpoint: `${MOCK_BASE}/auth`,
  tokenEndpoint: `${MOCK_BASE}/token`,
  jwksUrl: `${MOCK_BASE}/.well-known/jwks`,
  deploymentIds: ['dev-deployment-1'],
};

const CONTEXT_ID = 'ctx-key-1';

let failures = 0;

function check(label, ok, detail = '') {
  const mark = ok ? '✔' : '✖';
  console.log(`  ${mark} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

async function getJwks() {
  const res = await fetch(`${TOOL_BASE}/api/lti/.well-known/jwks`);
  const data = await res.json();
  return data.keys ?? [];
}

async function loginAdmin() {
  const res = await fetch(`${TOOL_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const data = await res.json();
  return data.accessToken;
}

async function registerPlatform() {
  const existing = await LtiPlatform.findOne({ issuer: FIXTURE.issuer, clientId: FIXTURE.clientId });
  if (existing) {
    await existing.set(FIXTURE).save();
  } else {
    await LtiPlatform.create(FIXTURE);
  }
}

async function cleanupTestData() {
  const course = await Course.findOne({ 'ltiContext.contextId': CONTEXT_ID });
  if (course) {
    await Membership.deleteMany({ courseId: course._id });
    await course.deleteOne();
  }
}

async function run() {
  console.log('SPEngine LTI 1.3 — Phase D tool key rotation');
  await connectDb();
  try {
    await registerPlatform();
    await cleanupTestData();

    const adminToken = await loginAdmin();
    check('admin login works', Boolean(adminToken));

    const before = await getJwks();
    const beforeKids = before.map((k) => k.kid);
    check('JWKS serves the active key', before.length >= 1, `${before.length} key(s)`);

    const rotateRes = await fetch(`${TOOL_BASE}/api/admin/lti/key/rotate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const rotated = await rotateRes.json().catch(() => ({}));
    check('key rotation returns ok', rotateRes.ok && rotated.ok === true, `status=${rotateRes.status}`);
    check('rotation returns a new kid', Boolean(rotated.kid) && !beforeKids.includes(rotated.kid), `kid=…${String(rotated.kid).slice(-8)}`);

    const after = await getJwks();
    const afterKids = after.map((k) => k.kid);
    check('JWKS now has both keys (grace)', after.length === before.length + 1, `${after.length} key(s)`);
    check('old key still published', beforeKids.every((k) => afterKids.includes(k)), '(grace window)');
    check('new key published', afterKids.includes(rotated.kid), '(active)');

    // Prove the signing chain still works after rotation: an NRPS sync signs a
    // client_assertion with the NEW key, which the mock /token verifies against the
    // published JWKS. Admin bypasses course membership.
    const course = await Course.create({
      title: 'Key Rotation Course',
      description: 'Temp course for key rotation E2E.',
      ownerId: (await import('mongoose')).Types.ObjectId.createFromHexString('000000000000000000000000'),
      ltiContext: {
        issuer: FIXTURE.issuer,
        clientId: FIXTURE.clientId,
        deploymentId: 'dev-deployment-1',
        contextId: CONTEXT_ID,
        nrpsUrl: `${MOCK_BASE}/nps`,
        agsUrl: `${MOCK_BASE}/lineitems`,
      },
    });

    const syncRes = await fetch(`${TOOL_BASE}/api/courses/${course._id}/members/nrps`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const sync = await syncRes.json().catch(() => ({}));
    check('NRPS sync still works after rotation', syncRes.ok && sync.roster === 4, `roster=${sync.roster}`);
  } finally {
    await disconnectDb();
  }

  console.log(failures === 0 ? '\n✔ ALL KEY ROTATION E2E CHECKS PASSED' : `\n✖ ${failures} KEY ROTATION E2E CHECK(S) FAILED`);
  process.exitCode = failures === 0 ? 0 : 1;
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
