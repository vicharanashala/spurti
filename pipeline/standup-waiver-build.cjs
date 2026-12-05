/* Stand-up minutes waiver — writes WRITE-ONCE `standup_waivers` rows.
 *
 * Stand-ups stopped after Day 157 (Sat 28 Nov 2026): no Spandan "Day N" session
 * from 30 Nov to 2 Dec, then one stray Day 158 on 3 Dec (32 students). The team
 * closed stand-ups (chat 2 Dec) and waived the remaining minutes; Sakshi's rule,
 * 4 Dec 2026. A student is waived when ALL hold:
 *   - has an internship start date (students.internshipStartDate or candidates.vinsStartDate)
 *   - never excused (students.excusedAt null, status not 'excused' on either side)
 *   - attended at least one session (attendancerecords minutes > 0)
 *   - still active: attended a stand-up in the last two weeks, 16-28 Nov (ACTIVE_FROM);
 *     students who stopped coming earlier are not waived (~104 vs ~950 for "ever attended")
 *   - is below the 3,600-minute goal
 *
 * Effect (read by the app + certificate-freeze.cjs):
 *   - My Journey shows the stand-up goal as done with a "Stand-ups waived" tag;
 *     minutes stay the real figure. No 3,600-Minute Club badge (that stays minutes-based).
 *   - certificate-freeze.cjs counts the minutes goal as met (standupWaived:true on
 *     the row, real minutes printed); the stand-up date is waivedFrom when Samagama
 *     sends none.
 *
 * The list is closed: stand-ups take no new entries, so only students who started
 * before WAIVED_FROM are considered. Insert-only and idempotent — a row is never
 * updated or deleted, re-running adds nothing new unless data changed.
 *
 * DRY RUN by default (prints counts). APPLY=1 inserts missing rows.
 */
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');

const ENV_FILE = [path.join(__dirname, '..', '.env'), path.join(process.cwd(), '.env')].find((p) => fs.existsSync(p));
for (const line of fs.readFileSync(ENV_FILE, 'utf8').split('\n')) {
  const m = line.match(/^([A-Za-z_]+)=(.*)$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"|"$/g, '');
}
const APPLY = process.env.APPLY === '1';

const WAIVED_FROM = new Date('2026-11-30T00:00:00+05:30'); // first day with no stand-up
const ACTIVE_FROM = new Date('2026-11-16T00:00:00+05:30'); // last two weeks of stand-ups
const MINUTES_GOAL = 3600;
const REASON = 'Stand-ups closed after Day 157 (28 Nov 2026); remaining minutes waived.';

(async () => {
  const conn = await MongoClient.connect(process.env.MONGO_URI);
  const db = conn.db();
  const Waivers = db.collection('standup_waivers');

  const minutes = new Map();
  const lastAttended = new Map();
  for (const r of await db.collection('attendancerecords').aggregate([
    { $group: {
      _id: { $toLower: '$email' },
      m: { $sum: '$attendedMinutes' },
      last: { $max: { $cond: [{ $gt: ['$attendedMinutes', 0] }, '$createdAt', null] } },
    } },
  ]).toArray()) { minutes.set(r._id, r.m); lastAttended.set(r._id, r.last); }

  const cand = new Map();
  for (const c of await db.collection('candidates').find({}, { projection: { email: 1, status: 1, vinsStartDate: 1 } }).toArray())
    cand.set(String(c.email).toLowerCase().trim(), c);

  const existing = new Set((await Waivers.find({}, { projection: { email: 1 } }).toArray()).map((d) => d.email));

  const count = { students: 0, noStart: 0, startedAfter: 0, excused: 0, noSession: 0, inactive: 0, reachedGoal: 0, waive: 0, alreadyWaived: 0 };
  const rows = [];
  for (const s of await db.collection('students').find({}, { projection: { email: 1, internshipStartDate: 1, excusedAt: 1, status: 1 } }).toArray()) {
    count.students++;
    const email = String(s.email).toLowerCase().trim();
    const c = cand.get(email) || {};
    const start = s.internshipStartDate || c.vinsStartDate;
    if (!start) { count.noStart++; continue; }
    if (new Date(start) >= WAIVED_FROM) { count.startedAfter++; continue; }
    if (s.excusedAt || s.status === 'excused' || c.status === 'excused') { count.excused++; continue; }
    const m = minutes.get(email) || 0;
    if (m <= 0) { count.noSession++; continue; }
    if (m >= MINUTES_GOAL) { count.reachedGoal++; continue; }
    const last = lastAttended.get(email);
    if (!last || new Date(last) < ACTIVE_FROM) { count.inactive++; continue; }
    count.waive++;
    if (existing.has(email)) { count.alreadyWaived++; continue; }
    rows.push({ email, minutesAtWaiver: m, lastAttendedAt: new Date(last), startDate: new Date(start), waivedFrom: WAIVED_FROM, reason: REASON, createdAt: new Date() });
  }

  console.log(JSON.stringify(count));
  const band = { '<600': 0, '600-1799': 0, '1800-2999': 0, '3000-3599': 0 };
  for (const r of rows) band[r.minutesAtWaiver < 600 ? '<600' : r.minutesAtWaiver < 1800 ? '600-1799' : r.minutesAtWaiver < 3000 ? '1800-2999' : '3000-3599']++;
  console.log(`new rows: ${rows.length} ${JSON.stringify(band)}`);

  if (APPLY && rows.length) {
    await Waivers.createIndex({ email: 1 }, { unique: true });
    const r = await Waivers.insertMany(rows, { ordered: false });
    console.log(`inserted ${r.insertedCount} into standup_waivers`);
  } else if (!APPLY) {
    console.log('DRY RUN — APPLY=1 to insert');
  }
  await conn.close();
})().catch((e) => { console.error(e); process.exit(1); });
