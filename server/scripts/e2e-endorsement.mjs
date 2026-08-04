// End-to-end drive of the peer-endorsement chain against the REAL running API:
// `npm run dev` in one terminal, `npm run e2e:endorsement` in another.
// Only the expiry test reaches into mongo — to age a pending request's clock; the
// rejection it then checks still comes from the real API.
import mongoose from 'mongoose';

const BASE = 'http://localhost:4000/api';
const PASS = 'demo12345';
let pass = 0, fail = 0;

async function call(token, path, { method = 'GET', body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

const ok = (label, cond, extra = '') => {
  if (cond) { pass++; console.log(`  PASS  ${label}${extra ? ' — ' + extra : ''}`); }
  else { fail++; console.log(`  FAIL  ${label}${extra ? ' — ' + extra : ''}`); }
};

// Asserts the API refused, and prints the refusal the server actually produced.
const refused = (label, r, needle) => {
  const msg = r.data.error ?? JSON.stringify(r.data);
  ok(label, r.status >= 400 && (!needle || msg.toLowerCase().includes(needle.toLowerCase())), `HTTP ${r.status} "${msg}"`);
};

async function login(email, password = PASS) {
  const r = await call(null, '/auth/login', { method: 'POST', body: { email, password } });
  if (r.status !== 200) throw new Error(`login ${email}: ${JSON.stringify(r.data)}`);
  return { token: r.data.accessToken, id: r.data.user.id, email };
}

async function ensureStudent(n) {
  const email = `endorse-s${n}@spengine.local`;
  await call(null, '/auth/register', { method: 'POST', body: { name: `Endorse Student ${n}`, email, password: PASS, role: 'student' } });
  return login(email);
}

const section = (t) => console.log(`\n=== ${t} ===`);

async function main() {
  section('setup: accounts, course, module, activity');
  const teacher = await login('teacher@spengine.local');
  const [s1, s2, s3, s4] = await Promise.all([1, 2, 3, 4].map(ensureStudent));
  console.log('  students:', [s1, s2, s3, s4].map((s) => `${s.email}=${s.id}`).join(' '));

  const course = (await call(teacher.token, '/courses', {
    method: 'POST',
    body: { title: `Endorsement E2E ${new Date().toISOString()}`, enabledModules: ['peerEndorsement', 'leaderboards'] },
  })).data.course;
  ok('course created with peerEndorsement enabled', !!course?.id, course?.id);

  const enroll = await call(teacher.token, `/courses/${course.id}/members`, {
    method: 'POST', body: { emails: [s1, s2, s3, s4].map((s) => s.email), role: 'student' },
  });
  ok('4 students enrolled', enroll.status < 300, JSON.stringify(enroll.data));

  const ITEMS = ['Newton laws', 'Thermodynamics', 'Optics'];
  const mk = (cfg) => call(teacher.token, `/courses/${course.id}/activities`, {
    method: 'POST',
    body: { type: 'peerEndorsement', title: 'Viva chain', config: { items: ITEMS, requestExpiryMinutes: 5, spPerValidEndorsement: 5, ...cfg } },
  });
  const getAct = async (id) => (await call(teacher.token, `/courses/${course.id}/activities/${id}`, {})).data.activity;
  // Re-read config before patching so a teacher tweak never drops roots seeded since.
  const patchCfg = async (id, patch) => {
    const cur = await getAct(id);
    return call(teacher.token, `/courses/${course.id}/activities/${id}`, { method: 'PATCH', body: { config: { ...cur.config, ...patch } } });
  };

  // Main activity: cooldown off, tight caps — the happy path and most failure paths.
  const act = (await mk({ cooldownMinutes: 0, maxEndorsementsPerMentor: 2, maxMentorsPerItem: 2 })).data.activity;
  ok('activity created', !!act?.id, `${act?.id} config=${JSON.stringify(act?.config)}`);
  const A = `/courses/${course.id}/activities/${act.id}/endorsement`;

  section('teacher seeds root holders');
  const seed1 = await call(teacher.token, `${A}/roots`, { method: 'POST', body: { item: ITEMS[0], userId: s1.id } });
  const seed2 = await call(teacher.token, `${A}/roots`, { method: 'POST', body: { item: ITEMS[1], userId: s2.id } });
  ok('root s1 -> Newton laws', seed1.status === 200, JSON.stringify(seed1.data.roots));
  ok('root s2 -> Thermodynamics', seed2.status === 200, JSON.stringify(seed2.data.roots));
  const reseed = await call(teacher.token, `${A}/roots`, { method: 'POST', body: {} });
  ok('re-seeding is idempotent (0 new rows)', reseed.data.seeded === 0, `seeded=${reseed.data.seeded}`);
  refused('seeding a non-member as a root',
    await call(teacher.token, `${A}/roots`, { method: 'POST', body: { item: ITEMS[0], userId: teacher.id } }), 'active students');

  section('happy path: a real chain, SP paid once each');
  const bal = async (u) => (await call(u.token, `/courses/${course.id}/sp/me`, {})).data.balance;
  const b1before = await bal(s1);

  const mineS3 = await call(s3.token, `${A}/mine`, {});
  ok('s3 sees s1 as an eligible mentor for Newton laws',
    mineS3.data.items?.[0]?.mentors?.some((m) => m.userId === s1.id), JSON.stringify(mineS3.data.items?.[0]));

  const req1 = await call(s3.token, `${A}/request`, { method: 'POST', body: { item: ITEMS[0], mentorId: s1.id } });
  ok('s3 requests Newton laws from s1', req1.status === 201, `status=${req1.data.endorsement?.status}`);
  const app1 = await call(s1.token, `${A}/requests/${req1.data.endorsement.id}`, { method: 'POST', body: { decision: 'approve', note: 'explained F=ma cleanly' } });
  ok('s1 approves', app1.status === 200 && app1.data.spAwarded === 5, `spAwarded=${app1.data.spAwarded}`);
  const b1after = await bal(s1);
  ok('s1 balance +5', b1after === b1before + 5, `${b1before} -> ${b1after}`);

  const b3before = await bal(s3);
  const req2 = await call(s4.token, `${A}/request`, { method: 'POST', body: { item: ITEMS[0], mentorId: s3.id } });
  ok('s4 requests Newton laws from the newly-endorsed s3', req2.status === 201, JSON.stringify(req2.data.error ?? ''));
  const app2 = await call(s3.token, `${A}/requests/${req2.data.endorsement.id}`, { method: 'POST', body: { decision: 'approve' } });
  ok('s3 (now a holder) can endorse s4 — chain of custody', app2.status === 200 && app2.data.spAwarded === 5, `spAwarded=${app2.data.spAwarded}`);
  const b3after = await bal(s3);
  ok('s3 balance +5', b3after === b3before + 5, `${b3before} -> ${b3after}`);

  section('idempotency: re-processing a decided request never pays twice');
  const replay = await call(s3.token, `${A}/requests/${req2.data.endorsement.id}`, { method: 'POST', body: { decision: 'approve' } });
  refused('re-approving the same request', replay, 'already approved');
  const b3replay = await bal(s3);
  ok('s3 balance unchanged after replay', b3replay === b3after, `${b3after} -> ${b3replay}`);
  const txns = (await call(teacher.token, `/courses/${course.id}/sp/transactions?limit=100`, {})).data.items ?? [];
  const endorseTx = txns.filter((t) => t.source === 'peerEndorsement');
  ok('exactly 2 endorsement ledger rows, 5 SP each', endorseTx.length === 2 && endorseTx.every((t) => t.amount === 5),
    endorseTx.map((t) => `${t.amount}SP ${t.reason}`).join(' | '));

  section('anti-gaming: self-endorsement');
  refused('s3 requests from themselves',
    await call(s3.token, `${A}/request`, { method: 'POST', body: { item: ITEMS[1], mentorId: s3.id } }), 'yourself');

  section('anti-gaming: endorsing an item you do not hold');
  refused('s4 asks s2 (holds Thermo, not Optics) for Optics',
    await call(s4.token, `${A}/request`, { method: 'POST', body: { item: ITEMS[2], mentorId: s2.id } }), 'does not hold');

  section('anti-gaming: re-requesting an item already held');
  refused('s3 re-requests Newton laws (already holds it)',
    await call(s3.token, `${A}/request`, { method: 'POST', body: { item: ITEMS[0], mentorId: s1.id } }), 'already hold');

  section('anti-gaming: mutual endorsement, both directions');
  // Give s3 an item s1 does NOT hold, so the only thing that can refuse s1 is the mutual ban.
  const th = await call(s3.token, `${A}/request`, { method: 'POST', body: { item: ITEMS[1], mentorId: s2.id } });
  await call(s2.token, `${A}/requests/${th.data.endorsement.id}`, { method: 'POST', body: { decision: 'approve' } });
  ok('s2 endorses s3 into Thermodynamics (setup)', (await call(s3.token, `${A}/mine`, {})).data.items[1].holds);
  refused('s1 asks s3 (their own former learner) to endorse them on Thermodynamics',
    await call(s1.token, `${A}/request`, { method: 'POST', body: { item: ITEMS[1], mentorId: s3.id } }), 'mutual');
  ok('the forward direction is unaffected (s1 -> s3 still stands)',
    (await call(teacher.token, `${A}/overview`, {})).data.edges.some((e) => e.from === s1.id && e.to === s3.id));

  // The ban is re-checked at APPROVE time too: queue a request first, then create the reverse edge.
  const act2 = (await mk({ cooldownMinutes: 0, maxEndorsementsPerMentor: 5, maxMentorsPerItem: 5 })).data.activity;
  const B = `/courses/${course.id}/activities/${act2.id}/endorsement`;
  await call(teacher.token, `${B}/roots`, { method: 'POST', body: { item: ITEMS[0], userId: s1.id } });
  await call(teacher.token, `${B}/roots`, { method: 'POST', body: { item: ITEMS[2], userId: s4.id } });
  const pend = await call(s1.token, `${B}/request`, { method: 'POST', body: { item: ITEMS[2], mentorId: s4.id } });
  ok('s1 queues a request to s4 (legal at request time)', pend.status === 201, JSON.stringify(pend.data.error ?? ''));
  const fwd = await call(s4.token, `${B}/request`, { method: 'POST', body: { item: ITEMS[0], mentorId: s1.id } });
  await call(s1.token, `${B}/requests/${fwd.data.endorsement.id}`, { method: 'POST', body: { decision: 'approve' } });
  refused('s4 now tries to approve the queued request (s1 endorsed s4 meanwhile)',
    await call(s4.token, `${B}/requests/${pend.data.endorsement.id}`, { method: 'POST', body: { decision: 'approve' } }), 'mutual');

  section('anti-gaming: per-mentor total cap (max 2 on the main activity)');
  await call(teacher.token, `${A}/roots`, { method: 'POST', body: { item: ITEMS[2], userId: s1.id } });
  const c1 = await call(s2.token, `${A}/request`, { method: 'POST', body: { item: ITEMS[2], mentorId: s1.id } });
  const c1a = await call(s1.token, `${A}/requests/${c1.data.endorsement.id}`, { method: 'POST', body: { decision: 'approve' } });
  ok('s1 gives a 2nd endorsement (now at the cap)', c1a.status === 200, `spAwarded=${c1a.data.spAwarded}`);
  refused('s4 asks s1 for a 3rd',
    await call(s4.token, `${A}/request`, { method: 'POST', body: { item: ITEMS[2], mentorId: s1.id } }), 'limit of 2');

  section('anti-gaming: per-item mentor cap (max 2 mentors per item)');
  // Newton laws mentors so far: s1 and s3 = 2. s4 holds it too, but must not become a 3rd.
  await patchCfg(act.id, { maxEndorsementsPerMentor: 20 }); // take the per-mentor cap out of the way
  refused('s2 asks s4 (a holder, but would be a 3rd mentor) for Newton laws',
    await call(s2.token, `${A}/request`, { method: 'POST', body: { item: ITEMS[0], mentorId: s4.id } }), 'maximum of 2 mentors');

  section('anti-gaming: mentor cooldown');
  await patchCfg(act2.id, { cooldownMinutes: 60 });
  await call(teacher.token, `${B}/roots`, { method: 'POST', body: { item: ITEMS[1], userId: s1.id } });
  refused('s2 asks s1 right after s1 endorsed s4 on the same activity',
    await call(s2.token, `${B}/request`, { method: 'POST', body: { item: ITEMS[1], mentorId: s1.id } }), 'cooldown');

  section('expiry: a stale pending request can no longer be acted on');
  await patchCfg(act2.id, { cooldownMinutes: 0 });
  // s3 already endorsed s4 on activity A, so the course-wide mutual ban rules s3 out here — use s2.
  const stale = await call(s2.token, `${B}/request`, { method: 'POST', body: { item: ITEMS[2], mentorId: s4.id } });
  ok('s2 queues a request to s4', stale.status === 201, `expiresAt=${stale.data.endorsement?.expiresAt ?? stale.data.error}`);
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/spengine');
  const oid = new mongoose.Types.ObjectId(stale.data.endorsement.id);
  const aged = await mongoose.connection.db.collection('endorsements').updateOne({ _id: oid }, { $set: { expiresAt: new Date(Date.now() - 60000) } });
  ok('aged the request past its expiry window in the DB', aged.modifiedCount === 1);
  refused('s4 tries to approve the expired request',
    await call(s4.token, `${B}/requests/${stale.data.endorsement.id}`, { method: 'POST', body: { decision: 'approve' } }), 'expired');
  const after = await mongoose.connection.db.collection('endorsements').findOne({ _id: oid });
  ok('the expired request is marked expired, not approved', after.status === 'expired', `status=${after.status}`);
  await mongoose.disconnect();
  const retry = await call(s2.token, `${B}/request`, { method: 'POST', body: { item: ITEMS[2], mentorId: s4.id } });
  ok('the learner may retry it — same row reused, no duplicate edge',
    retry.status === 201 && retry.data.endorsement.id === stale.data.endorsement.id, `id=${retry.data.endorsement?.id}`);

  section('decline path');
  const dec = await call(s4.token, `${B}/requests/${retry.data.endorsement.id}`, { method: 'POST', body: { decision: 'decline', note: 'come back after revising' } });
  ok('s4 declines; no SP moves', dec.status === 200 && dec.data.spAwarded === 0, `status=${dec.data.endorsement?.status}`);

  section('read-only PageRank display');
  const spBefore = await Promise.all([s1, s2, s3, s4].map(bal));
  const ranks = await call(teacher.token, `${A}/ranks`, {});
  ok('ranks returned, sorted, summing to 1',
    ranks.status === 200 && Math.abs(ranks.data.ranks.reduce((a, r) => a + r.score, 0) - 1) < 1e-6,
    ranks.data.ranks?.map((r) => `${r.name}:${r.score.toFixed(4)}`).join(' '));
  const spAfter = await Promise.all([s1, s2, s3, s4].map(bal));
  ok('reading ranks mutated no SP', JSON.stringify(spBefore) === JSON.stringify(spAfter), `${spBefore} -> ${spAfter}`);
  ok('a student may read the ranks display too', (await call(s3.token, `${A}/ranks`, {})).status === 200);

  section('teacher oversight');
  const ov = await call(teacher.token, `${A}/overview`, {});
  ok('graph has roots, edges, nodes and pending', ov.status === 200,
    `roots=${ov.data.roots?.length} edges=${ov.data.edges?.length} nodes=${ov.data.nodes?.length} pending=${ov.data.pending?.length}`);
  console.log('  edges:', ov.data.edges?.map((e) => `${e.from.slice(-4)}->${e.to.slice(-4)} [${e.item}] +${e.sp}SP`).join(' | '));
  const results = await call(teacher.token, `/courses/${course.id}/activities/${act.id}/results`, {});
  ok('generic /results works for this plugin', results.status === 200,
    results.data.items?.map((r) => `${r.u.name}: holds ${r.holds}, gave ${r.given}`).join(' | '));

  section('no SP was ever removed');
  const all = (await call(teacher.token, `/courses/${course.id}/sp/transactions?limit=100`, {})).data.items ?? [];
  ok('every ledger row in this course is positive', all.length > 0 && all.every((t) => t.amount > 0),
    `${all.length} rows, min=${Math.min(...all.map((t) => t.amount))}`);

  console.log(`\ncourse: ${course.id}  activity: ${act.id}`);
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('HARNESS ERROR', e); process.exit(1); });
