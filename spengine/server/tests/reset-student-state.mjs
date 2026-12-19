// Reset the demo students' SP + achievement state to the seed baseline so the
// Playwright achievements spec is idempotent across runs.
//
// The achievements spec (test 6) permanently awards student2 past 500 SP. Without a
// reset, `sp:500`/`level:5` stay earned forever and the spec fails on every re-run at
// `expect(hunterBefore.earned).toBe(false)`. This script restores the ledger cache and
// clears earned-achievement rows so each run starts from a known baseline.
//
// Run (from server/ so dotenv + ESM resolve): node tests/reset-student-state.mjs
import { connectDb, disconnectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { Course } from '../src/models/Course.js';
import { Membership } from '../src/models/Membership.js';
import { Achievement } from '../src/models/Achievement.js';

const BASELINE = { 'student1@spengine.local': 130, 'student2@spengine.local': 60 };

async function run() {
  await connectDb();
  const course = await Course.findOne({ title: 'Demo Course' }).lean();
  if (!course) throw new Error('Demo Course not found');

  let updated = 0;
  for (const [email, baseline] of Object.entries(BASELINE)) {
    const user = await User.findOne({ email }).lean();
    if (!user) continue;
    const mem = await Membership.findOneAndUpdate(
      { courseId: course._id, userId: user._id },
      { $set: { cachedSpBalance: baseline, highestSpEver: baseline } }
    );
    await Achievement.deleteMany({ courseId: course._id, userId: user._id });
    if (mem) updated++;
    console.log(`  [${email}] balance/highest → ${baseline}, achievements cleared: ${!!mem}`);
  }

  console.log(`✔ reset complete (${updated} memberships reset)`);
  await disconnectDb();
}

run().catch(async (err) => {
  console.error('✖ reset failed:', err);
  await disconnectDb();
  process.exit(1);
});
