import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { Membership } from '../../models/Membership.js';
import { Activity } from '../../models/Activity.js';
import { AttendanceRecord } from '../../models/AttendanceRecord.js';
import { awardMany } from '../../services/ledger.js';
import { ApiError } from '../../utils/ApiError.js';

// Banded, positive-only scoring: attendance % → SP. Highest satisfied band wins; below the
// lowest threshold earns 0 (absent).
const DEFAULT_BANDS = [
  { minPercent: 90, sp: 10 },
  { minPercent: 75, sp: 8 },
  { minPercent: 50, sp: 5 },
  { minPercent: 1, sp: 2 },
];

export const configSchema = z.object({
  sessionDate: z.coerce.date().optional(),
  durationMinutes: z.number().int().positive().max(1440).default(60),
  bands: z
    .array(z.object({ minPercent: z.number().min(0).max(100), sp: z.number().int().min(0).max(10000) }))
    .min(1)
    .default(DEFAULT_BANDS),
});

function scoreFor(pct, bands) {
  const sorted = [...bands].sort((a, b) => b.minPercent - a.minPercent);
  for (const b of sorted) if (pct >= b.minPercent) return b.sp;
  return 0;
}

// Parse a Zoom "participants" CSV. Column names vary across exports, so detect the email /
// duration / name columns by pattern, and sum durations per email (participants rejoin).
function parseZoomCsv(buffer) {
  const rows = parse(buffer, { columns: true, skip_empty_lines: true, relax_column_count: true, trim: true, bom: true });
  if (!rows.length) return new Map();
  const headers = Object.keys(rows[0]);
  const emailKey = headers.find((h) => /e-?mail/i.test(h));
  const durKey = headers.find((h) => /duration/i.test(h));
  const nameKey = headers.find((h) => /name/i.test(h));
  if (!emailKey) throw ApiError.badRequest('CSV has no recognizable email column');

  const byEmail = new Map();
  for (const r of rows) {
    const email = String(r[emailKey] ?? '').toLowerCase().trim();
    if (!email) continue;
    const mins = durKey ? parseFloat(r[durKey]) || 0 : 0;
    const cur = byEmail.get(email) ?? { minutes: 0, name: nameKey ? r[nameKey] : '' };
    cur.minutes += mins;
    byEmail.set(email, cur);
  }
  return byEmail;
}

async function roster(courseId) {
  return Membership.aggregate([
    { $match: { courseId, role: 'student', status: 'active' } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $project: { userId: 1, email: '$u.email' } },
  ]);
}

/**
 * Ingest attendance and award banded SP. Reconciles against prior awards for this activity,
 * so re-importing unchanged data posts nothing, and corrected data posts only the delta.
 */
async function ingest({ activity, mode, body, file, actorId }) {
  const cfg = configSchema.parse(activity.config ?? {});
  const duration = cfg.durationMinutes;

  const people = await roster(activity.courseId);
  const byId = new Map(people.map((p) => [p.userId.toString(), p]));
  const byEmail = new Map(people.map((p) => [p.email.toLowerCase(), p]));

  const desired = new Map(); // userId -> { userId, minutes, percent, present, sp }
  const unmatched = [];
  const clamp = (p) => Math.max(0, Math.min(100, p));

  if (mode === 'csv') {
    if (!file) throw ApiError.badRequest('CSV file is required for csv import');
    for (const [email, info] of parseZoomCsv(file.buffer)) {
      const entry = byEmail.get(email);
      if (!entry) {
        unmatched.push(email);
        continue;
      }
      const pct = clamp(duration > 0 ? (info.minutes / duration) * 100 : 0);
      desired.set(entry.userId.toString(), {
        userId: entry.userId, minutes: Math.round(info.minutes), percent: Math.round(pct * 10) / 10,
        present: pct > 0, sp: scoreFor(pct, cfg.bands),
      });
    }
  } else {
    const records = Array.isArray(body?.records) ? body.records : [];
    for (const rec of records) {
      const entry = rec.userId ? byId.get(String(rec.userId)) : rec.email ? byEmail.get(String(rec.email).toLowerCase()) : null;
      if (!entry) {
        unmatched.push(rec.email ?? rec.userId ?? '(blank)');
        continue;
      }
      const pct = clamp(rec.minutes != null ? (duration > 0 ? (rec.minutes / duration) * 100 : 0) : rec.present ? 100 : 0);
      desired.set(entry.userId.toString(), {
        userId: entry.userId, minutes: rec.minutes ?? (rec.present ? duration : 0),
        percent: Math.round(pct * 10) / 10, present: pct > 0, sp: scoreFor(pct, cfg.bands),
      });
    }
  }

  // Reconcile with what this activity already awarded each student.
  const existing = await AttendanceRecord.find({ activityId: activity._id }).select('userId awardedSp').lean();
  const prevByUser = new Map(existing.map((e) => [e.userId.toString(), e.awardedSp]));

  const recordOps = [];
  const awards = [];
  for (const [uid, d] of desired) {
    recordOps.push({
      updateOne: {
        filter: { activityId: activity._id, userId: d.userId },
        update: { $set: { courseId: activity.courseId, minutes: d.minutes, percent: d.percent, present: d.present, awardedSp: d.sp } },
        upsert: true,
      },
    });
    const delta = d.sp - (prevByUser.get(uid) ?? 0);
    if (delta !== 0) awards.push({ userId: d.userId, amount: delta });
  }
  if (recordOps.length) await AttendanceRecord.bulkWrite(recordOps, { ordered: false });

  const awardResult = await awardMany({
    courseId: activity.courseId, activityId: activity._id, type: 'activity', source: 'attendance',
    reason: `Attendance: ${activity.title}`, createdBy: actorId, awards,
  });

  const totalSp = [...desired.values()].reduce((s, d) => s + d.sp, 0);
  await Activity.updateOne(
    { _id: activity._id },
    { $set: { 'stats.awardedStudents': desired.size, 'stats.totalSp': totalSp, 'stats.lastIngestAt': new Date() } }
  );

  return {
    mode,
    matched: desired.size,
    unmatched,
    transactionsPosted: awardResult.count, // 0 on an unchanged re-import
    spDeltaApplied: awardResult.totalSp,
    totalSpForActivity: totalSp,
  };
}

// Per-student results for the teacher's activity view.
async function results(activity) {
  return AttendanceRecord.aggregate([
    { $match: { activityId: activity._id } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $project: { userId: 1, minutes: 1, percent: 1, present: 1, awardedSp: 1, 'u.name': 1, 'u.email': 1 } },
    { $sort: { percent: -1 } },
  ]);
}

export const attendancePlugin = {
  type: 'attendance',
  name: 'Attendance',
  description:
    'Award SP for session attendance. Import a Zoom participants CSV (matched by email) or mark manually; SP is banded by attendance %.',
  kind: 'datasource',
  ingestModes: ['manual', 'csv'],
  configSchema,
  defaultConfig: { durationMinutes: 60, bands: DEFAULT_BANDS },
  ingest,
  results,
};

export default attendancePlugin;
