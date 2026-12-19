import { Membership } from '../models/Membership.js';
import { Activity } from '../models/Activity.js';
import { SpandanRecord } from '../models/SpandanRecord.js';
import { awardMany } from './ledger.js';
import { evaluateCommitments } from './commitments.js';
import { ApiError } from '../utils/ApiError.js';

// Default correctness bands (confirmed 2026-08-01): ≥90→10, ≥60→5, ≥30→3, else 0.
export const DEFAULT_BANDS = [
  { minPercent: 90, sp: 10 },
  { minPercent: 60, sp: 5 },
  { minPercent: 30, sp: 3 },
];

const lc = (s) => String(s ?? '').toLowerCase().trim();

function scoreFor(pct, bands) {
  const sorted = [...bands].sort((a, b) => b.minPercent - a.minPercent);
  for (const b of sorted) if (pct >= b.minPercent) return b.sp;
  return 0;
}

// Email → userId for the course's active students (one aggregation).
async function rosterEmailMap(courseId) {
  const rows = await Membership.aggregate([
    { $match: { courseId, role: 'student', status: 'active' } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $project: { userId: 1, email: '$u.email' } },
  ]);
  return new Map(rows.map((r) => [lc(r.email), r.userId]));
}

// Pull sessions from the Spandan Research API (matches spandan.fun's response shape).
async function fetchSessions(config, since) {
  const base = String(config.apiBase ?? 'https://spandan.fun/spandan/api').replace(/\/$/, '');
  const url = new URL(`${base}/research/sessions`);
  url.searchParams.set('preset', config.preset ?? 'evening');
  url.searchParams.set('limit', '1000');
  if (since) url.searchParams.set('since', since);
  const r = await fetch(url, { headers: { 'X-Research-Key': config.researchKey ?? '' } });
  if (!r.ok) throw ApiError.badRequest(`Spandan API ${r.status}: ${await r.text().catch(() => '')}`);
  return r.json(); // { count, nextCursor, sessions: [...] }
}

/**
 * Sync Spandan poll sessions → per-session activities + banded SP. Idempotent: a
 * SpandanRecord per (session, student) means re-sync posts only deltas. `sessionsPayload`
 * (the API's `sessions` array) can be passed to run offline / from a canned response.
 */
export async function syncSpandan({ course, connector, sessionsPayload, actorId }) {
  const cfg = connector.config ?? {};
  const bands = Array.isArray(cfg.bands) && cfg.bands.length ? cfg.bands : DEFAULT_BANDS;
  const basis = cfg.basis === 'top' ? 'top' : 'max';
  const nameRe = cfg.nameFilter ? new RegExp(cfg.nameFilter) : null;

  const roster = await rosterEmailMap(course._id);

  // Gather sessions from the payload, or pull all pages from the API (advancing the cursor).
  let sessions = [];
  if (sessionsPayload) {
    sessions = sessionsPayload;
  } else {
    if (!cfg.researchKey) throw ApiError.badRequest('Spandan researchKey is not configured');
    let since = connector.cursor;
    for (;;) {
      const page = await fetchSessions(cfg, since);
      sessions.push(...(page.sessions ?? []));
      const next = page.nextCursor ?? null;
      if (next) connector.cursor = next;
      if (!next || (page.count ?? 0) < 1000) break;
      since = next;
    }
  }

  const summary = { sessionsProcessed: 0, activities: 0, awarded: 0, totalSp: 0, unmatched: new Set() };

  for (const s of sessions) {
    if (nameRe && !nameRe.test(s.name ?? '')) continue;
    const students = s.students ?? [];
    const topPoints = students.reduce((mx, x) => Math.max(mx, x.pointsEarned ?? 0), 0);

    const activity = await Activity.findOneAndUpdate(
      { courseId: course._id, type: 'spandanPoll', 'config.roomId': s.roomId },
      {
        $set: {
          title: s.name ?? `Session ${s.roomId}`,
          status: 'closed',
          config: { roomId: s.roomId, date: s.date, maxPoints: s.maxPoints ?? 0, topPoints, totalQuestions: s.totalQuestions ?? 0 },
        },
        $setOnInsert: { createdBy: actorId },
      },
      { upsert: true, new: true }
    );

    const denom = basis === 'top' ? topPoints : s.maxPoints ?? 0;
    const existing = await SpandanRecord.find({ activityId: activity._id }).select('userId awardedSp').lean();
    const prev = new Map(existing.map((e) => [e.userId.toString(), e.awardedSp]));

    const recOps = [];
    const awards = [];
    for (const st of students) {
      const uid = roster.get(lc(st.studentEmail));
      if (!uid) {
        summary.unmatched.add(lc(st.studentEmail));
        continue;
      }
      const pct = denom > 0 ? Math.max(0, Math.min(100, ((st.pointsEarned ?? 0) / denom) * 100)) : 0;
      const sp = scoreFor(pct, bands);
      recOps.push({
        updateOne: {
          filter: { activityId: activity._id, userId: uid },
          update: { $set: { courseId: course._id, pointsEarned: st.pointsEarned ?? 0, correctnessPct: Math.round(pct * 10) / 10, awardedSp: sp } },
          upsert: true,
        },
      });
      const delta = sp - (prev.get(uid.toString()) ?? 0);
      if (delta !== 0) awards.push({ userId: uid, amount: delta });
    }
    if (recOps.length) await SpandanRecord.bulkWrite(recOps, { ordered: false });

    const ar = await awardMany({
      courseId: course._id, activityId: activity._id, type: 'activity', source: 'spandan',
      reason: `Spandan poll: ${activity.title}`, createdBy: actorId, awards,
    });
    const total = [...recOps].reduce((sum, o) => sum + (o.updateOne.update.$set.awardedSp || 0), 0);
    await Activity.updateOne({ _id: activity._id }, { $set: { 'stats.awardedStudents': recOps.length, 'stats.totalSp': total, 'stats.lastIngestAt': new Date() } });
    await evaluateCommitments(activity, actorId);

    summary.sessionsProcessed++;
    summary.activities++;
    summary.totalSp += ar.totalSp;
    summary.awarded += recOps.length;
  }

  connector.lastSyncAt = new Date();
  connector.lastSyncSummary = { ...summary, unmatched: [...summary.unmatched] };
  await connector.save();

  return { ...summary, unmatched: [...summary.unmatched] };
}
