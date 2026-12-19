import { createHash, randomUUID } from 'node:crypto';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { Membership } from '../../models/Membership.js';
import { ExitTicketResponse } from '../../models/ExitTicketResponse.js';
import { Activity } from '../../models/Activity.js';
import { awardMany } from '../../services/ledger.js';
import { ApiError } from '../../utils/ApiError.js';

const questionSchema = z
  .object({
    prompt: z.string().trim().min(1).max(1000),
    type: z.enum(['text', 'rating', 'choice']).default('text'),
    options: z.array(z.string().trim().min(1)).min(2).optional(),
  })
  .superRefine((q, ctx) => {
    if (q.type === 'choice' && (!q.options || q.options.length < 2)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'choice questions need at least 2 options', path: ['options'] });
    }
  });

// Exit tickets are a SUBMIT-AND-AWARD datasource plugin: the student fills a short form
// in-app (one ticket = fixed SP, positive-only). Teachers can also import Google Form
// response CSVs (matched by email); each imported row is recorded once and awards SP.
export const configSchema = z.object({
  questions: z.array(questionSchema).min(1).max(20),
  spPerTicket: z.number().int().min(0).max(10000).default(5),
  allowMultiple: z.boolean().default(false),
  maxResponses: z.number().int().min(1).max(100).default(5),
});

async function roster(courseId) {
  return Membership.aggregate([
    { $match: { courseId, role: 'student', status: 'active' } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $project: { userId: 1, email: '$u.email' } },
  ]);
}

function rowKey(row) {
  return 'csv:' + createHash('sha1').update(JSON.stringify(row)).digest('hex').slice(0, 16);
}

/**
 * Import a Google Form "responses" CSV and award SP for the rows that are new. Rows are
 * matched to students by email; each row is stored once (keyed by content hash) and the
 * award is per NEW row. A per-call `ingestBatch` marker lets us reliably identify exactly
 * which rows THIS call inserted (Mongoose 8's bulkWrite result has no `upserted` array),
 * so re-importing the same export awards nothing and no SP is lost or double-paid.
 */
async function ingest({ activity, mode, file, actorId }) {
  if (mode !== 'csv') throw ApiError.badRequest('Exit tickets accept only Google Form CSV import (mode: csv)');
  if (!file) throw ApiError.badRequest('CSV file is required for csv import');

  const cfg = configSchema.parse(activity.config ?? {});
  const rows = parse(file.buffer, { columns: true, skip_empty_lines: true, relax_column_count: true, trim: true, bom: true });
  if (!rows.length) throw ApiError.badRequest('CSV has no data rows');

  const headers = Object.keys(rows[0]);
  const emailKey = headers.find((h) => /e-?mail/i.test(h));
  if (!emailKey) throw ApiError.badRequest('CSV has no recognizable email column');

  const people = await roster(activity.courseId);
  const byEmail = new Map(people.map((p) => [p.email.toLowerCase(), p]));

  // Record each row once (idempotent by content hash), resolving the student by email.
  const batch = randomUUID();
  const ops = [];
  const unmatched = [];
  for (const row of rows) {
    const email = String(row[emailKey] ?? '').toLowerCase().trim();
    const entry = byEmail.get(email);
    if (!entry) {
      unmatched.push(email);
      continue;
    }
    ops.push({
      updateOne: {
        filter: { activityId: activity._id, submissionKey: rowKey(row) },
        update: {
          $setOnInsert: { courseId: activity.courseId, userId: entry.userId, answers: row, submittedAt: new Date(), awardedSp: cfg.spPerTicket, ingestBatch: batch },
        },
        upsert: true,
      },
    });
  }

  await ExitTicketResponse.bulkWrite(ops, { ordered: false });

// Only rows this call actually INSERTED award SP (matches the ingestion batch marker;
  // rows matched by upsert carry no/other batch and award nothing — mandatory for retries).
  // Mongoose 8's bulkWrite result has no `upserted` array, so we identify inserted rows
  // by the ingestBatch marker via a targeted find() — this is reliable across retries.
  const inserted = await ExitTicketResponse.find({
    activityId: activity._id,
    ingestBatch: batch,
    userId: { $ne: null },
  }).select('userId');

  // Build a Map of how many rows per student were awarded in PRIOR imports (excluding this batch).
  // This lets us enforce the per-student cap even on re-imports, so a student cannot earn SP
  // multiple times from the same or different CSVs beyond the cap.
  const priorRows = await ExitTicketResponse.aggregate([
    { $match: {
        activityId: activity._id,
        ingestBatch: { $ne: batch },
        userId: { $in: inserted.map((r) => r.userId) },
      },
    },
    { $group: { _id: '$userId', n: { $sum: 1 } } },
  ]);
  const priorByUser = new Map(priorRows.map((r) => [r._id.toString(), r.n]));

  // Build a per-student count of NEW rows inserted in this batch.
  const awarded = new Map();
  for (const r of inserted) {
    const uid = r.userId.toString();
    awarded.set(uid, (awarded.get(uid) ?? 0) + 1);
  }

  // Determine, for each student, how many of their new rows can earn SP
  // (capped by maxResponses minus what they already had from prior imports).
  const capPerStudent = cfg.maxResponses;
  const awards = [];
  for (const [uid, n] of awarded) {
    const prior = priorByUser.get(uid) ?? 0;
    const count = Math.min(n, Math.max(0, capPerStudent - prior));
    if (count > 0) awards.push({ userId: uid, amount: count * cfg.spPerTicket });
  }

  const awardResult = await awardMany({
    courseId: activity.courseId, activityId: activity._id, type: 'activity', source: 'exitTicket',
    reason: `Exit ticket: ${activity.title}`, createdBy: actorId, awards,
  });

  const [totalSp, awardedStudents] = await Promise.all([
    ExitTicketResponse.aggregate([
      { $match: { activityId: activity._id } },
      { $group: { _id: null, t: { $sum: '$awardedSp' } } },
    ]).then((r) => r[0]?.t ?? 0),
    ExitTicketResponse.distinct('userId', { activityId: activity._id }),
  ]);
  await Activity.updateOne(
    { _id: activity._id },
    {
      $set: {
        'stats.awardedStudents': awardedStudents.length,
        'stats.totalSp': totalSp,
        'stats.lastIngestAt': new Date(),
      },
    }
  );

  return {
    mode,
    matched: awarded.size,
    unmatched: [...new Set(unmatched)],
    transactionsPosted: awardResult.count,
    spDeltaApplied: awardResult.totalSp,
    totalSpForActivity: totalSp,
  };
}

// Per-student results for the teacher's activity view.
async function results(activity) {
  return ExitTicketResponse.aggregate([
    { $match: { activityId: activity._id } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $project: { userId: 1, answers: 1, awardedSp: 1, submittedAt: 1, submissionKey: 1, 'u.name': 1, 'u.email': 1 } },
    { $sort: { submittedAt: -1 } },
  ]);
}

export const exitTicketPlugin = {
  type: 'exitTicket',
  name: 'Exit Ticket',
  description:
    'A short ticket students fill to close a session; completing it earns fixed SP. Supports in-app submissions and Google Form CSV imports (matched by email).',
  kind: 'datasource',
  ingestModes: ['csv'],
  configSchema,
  defaultConfig: { questions: [{ prompt: 'What did you learn today?', type: 'text' }], spPerTicket: 5, allowMultiple: false, maxResponses: 5 },
  ingest,
  results,
};

export default exitTicketPlugin;
