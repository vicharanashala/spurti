import { connectDb, disconnectDb } from '../config/db.js';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Course } from '../models/Course.js';
import { Membership } from '../models/Membership.js';
import { isoWeek } from '../utils/isoWeek.js';
import { postTransaction } from '../services/ledger.js';
import { Reward } from '../models/Reward.js';

// Idempotent seed: safe to run any number of times. Uses $setOnInsert so re-running
// never rewrites (or re-hashes) an existing account. Grows with each phase.
const DEMO_PASSWORD = 'demo12345';

async function upsertUser({ name, email, role, password }) {
  const passwordHash = await User.hashPassword(password);
  const res = await User.updateOne(
    { email: email.toLowerCase() },
    { $setOnInsert: { name, email: email.toLowerCase(), role, passwordHash, isActive: true } },
    { upsert: true }
  );
  return res.upsertedCount === 1 ? 'created' : 'exists';
}

async function run() {
  await connectDb();
  console.log('✔ connected — seeding');

  // Build the demo roster declaratively, then upsert concurrently (no sequential loop of awaits).
  const roster = [
    { name: 'Platform Admin', email: env.SEED_ADMIN_EMAIL, role: 'admin', password: env.SEED_ADMIN_PASSWORD },
    { name: 'Demo Teacher', email: 'teacher@spengine.local', role: 'teacher', password: DEMO_PASSWORD },
    { name: 'Student One', email: 'student1@spengine.local', role: 'student', password: DEMO_PASSWORD },
    { name: 'Student Two', email: 'student2@spengine.local', role: 'student', password: DEMO_PASSWORD },
  ];

  const outcomes = await Promise.all(roster.map(upsertUser));
  roster.forEach((u, i) => console.log(`  [${outcomes[i]}] ${u.role.padEnd(7)} ${u.email}`));

  // Demo course owned by the teacher, with the two students enrolled (idempotent).
  const teacher = await User.findOne({ email: 'teacher@spengine.local' }).select('_id').lean();
  const students = await User.find({ email: { $in: ['student1@spengine.local', 'student2@spengine.local'] } })
    .select('_id')
    .lean();

  let course = await Course.findOne({ ownerId: teacher._id, title: 'Demo Course' });
  if (!course) {
    course = await Course.create({ title: 'Demo Course', description: 'Seeded course for local development.', ownerId: teacher._id });
    console.log('  [created] course  Demo Course');
  } else {
    console.log('  [exists]  course  Demo Course');
  }
  // Newer modules aren't in old defaults — enable them on the demo course (idempotent).
  await Course.updateOne({ _id: course._id }, { $addToSet: { enabledModules: 'exitTicket' } });
  await Course.updateOne({ _id: course._id }, { $addToSet: { enabledModules: 'generic' } });
  // Older modules removed from the catalog — drop them from existing courses.
  await Course.updateMany({}, { $pull: { enabledModules: 'peerReview' } });

  const week = isoWeek(new Date());
  const memberOps = [
    { userId: teacher._id, role: 'teacher' },
    ...students.map((s) => ({ userId: s._id, role: 'student' })),
  ].map((m) => ({
    updateOne: {
      filter: { courseId: course._id, userId: m.userId },
      update: { $set: { role: m.role, status: 'active' }, $setOnInsert: { cohortWeek: week, joinedAt: new Date() } },
      upsert: true,
    },
  }));
  await Membership.bulkWrite(memberOps, { ordered: false });

  // Demo SP awards (idempotent via fixed keys — safe to re-run).
  await Promise.all([
    postTransaction({
      courseId: course._id, userId: students[0]._id, amount: 130, type: 'discretionary',
      reason: 'Welcome bonus + early participation', createdBy: teacher._id,
      idempotencyKey: `seed:${course._id}:${students[0]._id}:welcome`,
    }),
    postTransaction({
      courseId: course._id, userId: students[1]._id, amount: 60, type: 'discretionary',
      reason: 'Welcome bonus', createdBy: teacher._id,
      idempotencyKey: `seed:${course._id}:${students[1]._id}:welcome`,
    }),
  ]);

  // Demo reward catalog (idempotent by course+title).
  const rewardDefs = [
    { title: 'Custom profile badge', emoji: '🏅', costSp: 150, stock: 10, autoFulfill: true },
    { title: 'Deadline extension (1 day)', emoji: '📅', costSp: 100, autoFulfill: false },
  ];
  await Reward.bulkWrite(
    rewardDefs.map((r) => ({
      updateOne: {
        filter: { courseId: course._id, title: r.title },
        update: { $setOnInsert: { ...r, courseId: course._id, createdBy: teacher._id } },
        upsert: true,
      },
    })),
    { ordered: false }
  );

  // Backfill highestSpEver for any legacy memberships that predate the field.
  await Membership.updateMany({}, [
    { $set: { highestSpEver: { $max: [{ $ifNull: ['$highestSpEver', 0] }, '$cachedSpBalance'] } } },
  ]);

  const [users, courses, memberships] = await Promise.all([
    User.estimatedDocumentCount(),
    Course.estimatedDocumentCount(),
    Membership.estimatedDocumentCount(),
  ]);
  console.log(`✔ seed complete — users:${users} courses:${courses} memberships:${memberships}`);
  await disconnectDb();
}

run().catch(async (err) => {
  console.error('✖ seed failed:', err);
  await disconnectDb();
  process.exit(1);
});
