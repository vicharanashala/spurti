import { Membership } from '../models/Membership.js';
import { Activity } from '../models/Activity.js';
import { VibeRecord } from '../models/VibeRecord.js';
import { awardMany } from './ledger.js';
import { evaluateCommitments } from './commitments.js';
import { ApiError } from '../utils/ApiError.js';

// Default completion bands: 100→10, 75→7, 50→5, 25→3, else 0.
export const DEFAULT_BANDS = [
  { minPercent: 100, sp: 10 },
  { minPercent: 75, sp: 7 },
  { minPercent: 50, sp: 5 },
  { minPercent: 25, sp: 3 },
];

const lc = (s) => String(s ?? '').toLowerCase().trim();

function scoreFor(pct, bands) {
  const sorted = [...bands].sort((a, b) => b.minPercent - a.minPercent);
  for (const b of sorted) if (pct >= b.minPercent) return b.sp;
  return 0;
}

async function rosterEmailMap(courseId) {
  const rows = await Membership.aggregate([
    { $match: { courseId, role: 'student', status: 'active' } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $project: { userId: 1, email: '$u.email' } },
  ]);
  return new Map(rows.map((r) => [lc(r.email), r.userId]));
}

// Fetch one course's leaderboard from the Vibe API. Tries an auth'd path if a token is set,
// else the public `no-auth` path. Normalises the various possible envelope shapes.
async function fetchLeaderboard(config, courseId, versionId) {
  const base = String(config.apiBase ?? 'https://vibe-backend-production-239934307367.asia-south1.run.app').replace(/\/$/, '');
  const suffix = config.token ? 'leaderboard' : 'leaderboard/no-auth';
  const url = `${base}/api/users/progress/courses/${courseId}/versions/${versionId}/${suffix}`;
  const headers = config.token ? { Authorization: `Bearer ${config.token}` } : {};
  const r = await fetch(url, { headers });
  if (!r.ok) throw ApiError.badRequest(`Vibe API ${r.status} for course ${courseId}`);
  const d = await r.json();
  const arr = Array.isArray(d) ? d : d.data ?? d.leaderboard ?? d.users ?? [];
  return arr;
}

function normalize(rows) {
  return rows.map((x) => ({
    email: lc(x.email ?? x.userEmail ?? x.studentEmail),
    completionPercentage: Number(x.completionPercentage ?? x.completion ?? x.progress ?? 0),
  }));
}

/**
 * Sync Vibe course completion → per-course activities + banded SP. Idempotent via
 * VibeRecord. `payload.courses` (each with an inline `learners` array) runs offline; otherwise
 * each configured course is pulled live.
 */
export async function syncVibe({ course, connector, payload, actorId }) {
  const cfg = connector.config ?? {};
  const bands = Array.isArray(cfg.bands) && cfg.bands.length ? cfg.bands : DEFAULT_BANDS;
  const roster = await rosterEmailMap(course._id);

  const targets = payload?.courses ?? (cfg.courses ?? []).map((c) => ({ ...c, learners: null }));
  if (!targets.length) throw ApiError.badRequest('No Vibe courses configured');

  const summary = { coursesProcessed: 0, activities: 0, awarded: 0, totalSp: 0, unmatched: new Set() };

  for (const t of targets) {
    const learners = normalize(t.learners ?? (await fetchLeaderboard(cfg, t.courseId ?? t.vibeCourseId, t.versionId)));
    const label = t.label ?? `Vibe ${t.courseId ?? t.vibeCourseId}`;

    const activity = await Activity.findOneAndUpdate(
      { courseId: course._id, type: 'vibeCourse', 'config.vibeCourseId': t.courseId ?? t.vibeCourseId, 'config.versionId': t.versionId },
      { $set: { title: label, status: 'open', config: { vibeCourseId: t.courseId ?? t.vibeCourseId, versionId: t.versionId, label } }, $setOnInsert: { createdBy: actorId } },
      { upsert: true, new: true }
    );

    const existing = await VibeRecord.find({ activityId: activity._id }).select('userId awardedSp').lean();
    const prev = new Map(existing.map((e) => [e.userId.toString(), e.awardedSp]));

    const recOps = [];
    const awards = [];
    for (const l of learners) {
      const uid = roster.get(l.email);
      if (!uid) {
        summary.unmatched.add(l.email);
        continue;
      }
      const pct = Math.max(0, Math.min(100, l.completionPercentage));
      const sp = scoreFor(pct, bands);
      recOps.push({
        updateOne: {
          filter: { activityId: activity._id, userId: uid },
          update: { $set: { courseId: course._id, completionPct: Math.round(pct * 10) / 10, awardedSp: sp } },
          upsert: true,
        },
      });
      const delta = sp - (prev.get(uid.toString()) ?? 0);
      if (delta !== 0) awards.push({ userId: uid, amount: delta });
    }
    if (recOps.length) await VibeRecord.bulkWrite(recOps, { ordered: false });

    const ar = await awardMany({
      courseId: course._id, activityId: activity._id, type: 'activity', source: 'vibe',
      reason: `Vibe course: ${label}`, createdBy: actorId, awards,
    });
    const total = recOps.reduce((sum, o) => sum + (o.updateOne.update.$set.awardedSp || 0), 0);
    await Activity.updateOne({ _id: activity._id }, { $set: { 'stats.awardedStudents': recOps.length, 'stats.totalSp': total, 'stats.lastIngestAt': new Date() } });
    await evaluateCommitments(activity, actorId);

    summary.coursesProcessed++;
    summary.activities++;
    summary.totalSp += ar.totalSp;
    summary.awarded += recOps.length;
  }

  connector.lastSyncAt = new Date();
  connector.lastSyncSummary = { ...summary, unmatched: [...summary.unmatched] };
  await connector.save();
  return { ...summary, unmatched: [...summary.unmatched] };
}
