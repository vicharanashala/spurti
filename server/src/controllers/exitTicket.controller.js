import crypto from 'node:crypto';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { ExitTicketResponse } from '../models/ExitTicketResponse.js';
import { Activity } from '../models/Activity.js';
import { configSchema } from '../plugins/exitTicket/index.js';
import { postTransaction } from '../services/ledger.js';
import { evaluateCommitments } from '../services/commitments.js';

const ensureExitTicket = (activity) => {
  if (activity.type !== 'exitTicket') throw ApiError.badRequest('Not an exit-ticket activity');
};

// Student submits their ticket. One submission (idempotent via the unique index + fixed
// 'primary' key) unless allowMultiple, where each new submission awards SP up to the cap.
export const submit = asyncHandler(async (req, res) => {
  const activity = req.activity;
  ensureExitTicket(activity);
  if (activity.status === 'closed') throw ApiError.badRequest('This exit ticket is closed');

  const cfg = configSchema.parse(activity.config ?? {});
  const answers = req.body.answers ?? {};

  for (const q of cfg.questions) {
    const v = answers[q.prompt];
    if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) {
      throw ApiError.badRequest(`Missing answer for "${q.prompt}"`);
    }
    if (q.type === 'choice' && !q.options.includes(v)) {
      throw ApiError.badRequest(`Invalid option for "${q.prompt}"`);
    }
  }

  if (cfg.allowMultiple) {
    const count = await ExitTicketResponse.countDocuments({ activityId: activity._id, userId: req.user.id });
    if (count >= cfg.maxResponses) throw ApiError.badRequest(`Maximum of ${cfg.maxResponses} submissions reached`);
  }

  const submissionKey = cfg.allowMultiple ? crypto.randomUUID() : 'primary';
  const existing = await ExitTicketResponse.findOne({ activityId: activity._id, userId: req.user.id, submissionKey }).lean();
  if (existing) return res.json({ response: existing, alreadySubmitted: true, awardedSp: existing.awardedSp });

  let response;
  try {
    response = await ExitTicketResponse.create({
      courseId: activity.courseId, activityId: activity._id, userId: req.user.id,
      answers, submissionKey, awardedSp: cfg.spPerTicket, submittedAt: new Date(),
    });
  } catch (err) {
    if (err.code === 11000) {
      const dup = await ExitTicketResponse.findOne({ activityId: activity._id, userId: req.user.id, submissionKey }).lean();
      return res.json({ response: dup, alreadySubmitted: true, awardedSp: dup?.awardedSp ?? 0 });
    }
    throw err;
  }

  const { balance } = await postTransaction({
    courseId: activity.courseId, userId: req.user.id, amount: cfg.spPerTicket,
    type: 'activity', source: 'exitTicket', reason: `Exit ticket: ${activity.title}`,
    activityId: activity._id, createdBy: req.user.id,
    idempotencyKey: `exit-ticket:${activity._id}:${req.user.id}:${submissionKey}`,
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

  // Meeting this activity may fulfil a pledged commitment — evaluate + pay.
  const commitments = await evaluateCommitments(activity, req.user.id);

  res.status(201).json({ response, awardedSp: cfg.spPerTicket, balance, alreadySubmitted: false, commitments });
});

// Student's own submissions (read-only form values + SP earned).
export const mine = asyncHandler(async (req, res) => {
  ensureExitTicket(req.activity);
  const responses = await ExitTicketResponse.find({ activityId: req.activity._id, userId: req.user.id })
    .sort({ submittedAt: -1 })
    .lean();
  res.json({ responses });
});
