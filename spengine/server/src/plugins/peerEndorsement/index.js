import { z } from 'zod';
import { Activity } from '../../models/Activity.js';
import { Endorsement } from '../../models/Endorsement.js';
import { Membership } from '../../models/Membership.js';
import { User } from '../../models/User.js';
import { ApiError } from '../../utils/ApiError.js';
import { postTransaction } from '../../services/ledger.js';

// Teach-to-learn: the teacher seeds the first holder of each item; a holder can endorse a
// peer into that item after checking them on it, and that peer can then endorse others —
// a directed trust chain rooted at the teacher.
//
// SP here is a FLAT, capped, absolute award to the mentor only. No staking, no deposits,
// no percentage-of-balance math, and nothing is ever deducted — a wrong endorsement costs
// the mentor nothing but their reputation in the graph (PLAN.md: positive-only SP).
export const configSchema = z
  .object({
    items: z.array(z.string().trim().min(1).max(200)).min(1).max(200),
    // Teacher-seeded root holders. Materialized into root Endorsement rows by the
    // /roots route, which is the only writer of both.
    roots: z
      .array(
        z.object({
          item: z.string().trim().min(1).max(200),
          userId: z.string().regex(/^[a-f\d]{24}$/i, 'must be a user id'),
        })
      )
      .max(400)
      .default([]),
    cooldownMinutes: z.coerce.number().int().min(0).max(10080).default(60),
    maxEndorsementsPerMentor: z.coerce.number().int().min(1).max(100).default(5),
    maxMentorsPerItem: z.coerce.number().int().min(1).max(50).default(3),
    requestExpiryMinutes: z.coerce.number().int().min(5).max(20160).default(1440),
    spPerValidEndorsement: z.coerce.number().int().min(0).max(25).default(5),
  })
  .refine((c) => new Set(c.items).size === c.items.length, {
    message: 'items must be unique',
    path: ['items'],
  })
  .refine((c) => c.roots.every((r) => c.items.includes(r.item)), {
    message: 'every root must name one of the configured items',
    path: ['roots'],
  });

export const cfgOf = (activity) => configSchema.parse(activity.config ?? {});

const eq = (a, b) => a != null && b != null && String(a) === String(b);

/**
 * Every anti-gaming rule, checked against the DB. Called both when a learner requests an
 * endorsement (fail fast) and again — authoritatively — when the mentor approves it, so a
 * request that sat in the queue while the mentor hit a cap can never be approved.
 *
 * Scope: the mutual-endorsement ban is COURSE-wide and permanent ("if A ever endorsed B, B
 * can never endorse A"); the cooldown and the caps are per-activity.
 */
async function assertCanEndorse({ activity, cfg, mentorId, learnerId, item }) {
  if (!cfg.items.includes(item)) throw ApiError.badRequest('Unknown item for this activity');
  if (eq(mentorId, learnerId)) throw ApiError.badRequest('You cannot endorse yourself');

  const [mentorHolds, reverse, givenCount, lastGiven, itemMentors] = await Promise.all([
    Endorsement.exists({ activityId: activity._id, item, toUserId: mentorId, status: 'approved' }),
    Endorsement.exists({ courseId: activity.courseId, fromUserId: learnerId, toUserId: mentorId, status: 'approved' }),
    Endorsement.countDocuments({ activityId: activity._id, fromUserId: mentorId, status: 'approved' }),
    Endorsement.findOne({ activityId: activity._id, fromUserId: mentorId, status: 'approved' })
      .sort({ decidedAt: -1 })
      .select('decidedAt')
      .lean(),
    Endorsement.distinct('fromUserId', { activityId: activity._id, item, status: 'approved' }),
  ]);

  if (!mentorHolds) throw ApiError.badRequest('The mentor does not hold this item yet');
  if (reverse) throw ApiError.badRequest('Mutual endorsement is not allowed: this student has already endorsed the mentor');
  if (givenCount >= cfg.maxEndorsementsPerMentor) {
    throw ApiError.badRequest(`The mentor has reached the limit of ${cfg.maxEndorsementsPerMentor} endorsements`);
  }
  if (cfg.cooldownMinutes > 0 && lastGiven?.decidedAt) {
    const readyAt = new Date(lastGiven.decidedAt.getTime() + cfg.cooldownMinutes * 60000);
    if (readyAt > new Date()) {
      throw ApiError.badRequest(`The mentor is in cooldown until ${readyAt.toISOString()}`);
    }
  }
  const mentors = itemMentors.filter(Boolean); // drop the null of teacher-seeded roots
  if (!mentors.some((m) => eq(m, mentorId)) && mentors.length >= cfg.maxMentorsPerItem) {
    throw ApiError.badRequest(`This item already has its maximum of ${cfg.maxMentorsPerItem} mentors`);
  }

  return { givenCount };
}

/** A learner asks a specific holder to check them on an item. */
export async function requestEndorsement({ activity, learnerId, item, mentorId }) {
  const cfg = cfgOf(activity);
  const now = new Date();

  const existing = await Endorsement.findOne({ activityId: activity._id, item, toUserId: learnerId }).lean();
  if (existing?.status === 'approved') throw ApiError.badRequest('You already hold this item');
  if (existing?.status === 'pending' && existing.expiresAt > now) {
    throw ApiError.badRequest('You already have a pending request for this item');
  }

  await assertCanEndorse({ activity, cfg, mentorId, learnerId, item });

  try {
    // Reuses the (activity, item, learner) row, so a declined or expired attempt can be
    // retried without ever creating a second edge into the same holding.
    return await Endorsement.findOneAndUpdate(
      { activityId: activity._id, item, toUserId: learnerId },
      {
        $set: {
          courseId: activity.courseId,
          fromUserId: mentorId,
          status: 'pending',
          note: '',
          requestedAt: now,
          expiresAt: new Date(now.getTime() + cfg.requestExpiryMinutes * 60000),
          decidedAt: null,
          awardedSp: 0,
        },
      },
      { upsert: true, new: true }
    );
  } catch (err) {
    if (err.code === 11000) throw ApiError.badRequest('A request for this item is already in progress');
    throw err;
  }
}

/**
 * The mentor answers. Approving re-runs every rule, flips pending → approved atomically
 * (so a replay finds nothing to flip), and pays the mentor a flat award through the ledger
 * keyed on the endorsement id — double-processing can never pay twice.
 */
export async function respondToRequest({ activity, mentorId, requestId, decision, note = '' }) {
  const cfg = cfgOf(activity);
  const now = new Date();

  const request = await Endorsement.findOne({ _id: requestId, activityId: activity._id, fromUserId: mentorId });
  if (!request) throw ApiError.notFound('Endorsement request not found');
  if (request.status !== 'pending') throw ApiError.badRequest(`This request was already ${request.status}`);
  if (request.expiresAt && request.expiresAt <= now) {
    await Endorsement.updateOne({ _id: request._id, status: 'pending' }, { $set: { status: 'expired', decidedAt: now } });
    throw ApiError.badRequest('This request has expired');
  }

  if (decision === 'decline') {
    const declined = await Endorsement.findOneAndUpdate(
      { _id: request._id, status: 'pending' },
      { $set: { status: 'declined', decidedAt: now, note } },
      { new: true }
    );
    if (!declined) throw ApiError.badRequest('This request was already decided');
    return { endorsement: declined, spAwarded: 0 };
  }

  const { givenCount } = await assertCanEndorse({
    activity, cfg, mentorId, learnerId: request.toUserId, item: request.item,
  });

  const approved = await Endorsement.findOneAndUpdate(
    { _id: request._id, status: 'pending' },
    { $set: { status: 'approved', decidedAt: now, note, awardedSp: cfg.spPerValidEndorsement } },
    { new: true }
  );
  if (!approved) throw ApiError.badRequest('This request was already decided');

  let spAwarded = 0;
  if (cfg.spPerValidEndorsement > 0) {
    const { applied } = await postTransaction({
      courseId: activity.courseId,
      userId: mentorId,
      amount: cfg.spPerValidEndorsement,
      type: 'activity',
      source: 'peerEndorsement',
      reason: `Endorsement: ${approved.item}`,
      idempotencyKey: `endorse:${approved._id}`,
      activityId: activity._id,
      createdBy: mentorId,
    });
    spAwarded = applied ? cfg.spPerValidEndorsement : 0;
    if (applied) {
      await Activity.updateOne({ _id: activity._id }, {
        $inc: { 'stats.awardedStudents': givenCount === 0 ? 1 : 0, 'stats.totalSp': spAwarded },
        $set: { 'stats.lastIngestAt': now },
      });
    }
  }

  return { endorsement: approved, spAwarded };
}

/**
 * Materialize the teacher's declared roots into root endorsement rows (fromUserId: null),
 * optionally adding one first. Idempotent: re-running seeds nothing new, and a student who
 * already earned an item is never overwritten by a root row.
 */
export async function seedRoots({ activity, add }) {
  const cfg = cfgOf(activity);
  let roots = cfg.roots;

  if (add) {
    if (!cfg.items.includes(add.item)) throw ApiError.badRequest('Unknown item for this activity');
    const member = await Membership.exists({ courseId: activity.courseId, userId: add.userId, role: 'student', status: 'active' });
    if (!member) throw ApiError.badRequest('Root holders must be active students in this course');
    if (!roots.some((r) => r.item === add.item && eq(r.userId, add.userId))) {
      roots = [...roots, { item: add.item, userId: String(add.userId) }];
      await Activity.updateOne({ _id: activity._id }, { $set: { 'config.roots': roots } });
    }
  }
  if (!roots.length) return { roots: [], seeded: 0 };

  const res = await Endorsement.bulkWrite(
    roots.map((r) => ({
      updateOne: {
        filter: { activityId: activity._id, item: r.item, toUserId: r.userId },
        update: {
          $setOnInsert: {
            courseId: activity.courseId, fromUserId: null, status: 'approved',
            requestedAt: new Date(), decidedAt: new Date(), awardedSp: 0,
          },
        },
        upsert: true,
      },
    })),
    { ordered: false }
  );
  return { roots, seeded: res.upsertedCount ?? 0 };
}

// ponytail: the read models below scan every row of one activity and shape it in JS —
// at class scale that is students×items rows. Move to an aggregation if an activity
// ever outgrows a classroom.
const loadRows = (activity) =>
  Endorsement.find({ activityId: activity._id })
    .select('item fromUserId toUserId status note requestedAt expiresAt decidedAt awardedSp')
    .lean();

async function withNames(rows) {
  const ids = [...new Set(rows.flatMap((r) => [r.fromUserId, r.toUserId]).filter(Boolean).map(String))];
  const users = await User.find({ _id: { $in: ids } }).select('name email').lean();
  return new Map(users.map((u) => [String(u._id), { name: u.name, email: u.email }]));
}

/** A student's view: what they hold, what they owe an answer on, and who can check them. */
export async function myState({ activity, userId }) {
  const cfg = cfgOf(activity);
  const now = new Date();
  const [rows, blockedIds] = await Promise.all([
    loadRows(activity),
    Endorsement.distinct('toUserId', { courseId: activity.courseId, fromUserId: userId, status: 'approved' }),
  ]);
  const names = await withNames(rows);
  const blocked = new Set(blockedIds.map(String)); // I endorsed them → they may never endorse me

  const given = new Map(); // mentorId -> approved endorsements given in this activity
  for (const r of rows) {
    if (r.status === 'approved' && r.fromUserId) {
      given.set(String(r.fromUserId), (given.get(String(r.fromUserId)) ?? 0) + 1);
    }
  }

  const items = cfg.items.map((item) => {
    const forItem = rows.filter((r) => r.item === item);
    const mine = forItem.find((r) => eq(r.toUserId, userId));
    const mentorsUsed = new Set(forItem.filter((r) => r.status === 'approved' && r.fromUserId).map((r) => String(r.fromUserId)));
    const itemFull = mentorsUsed.size >= cfg.maxMentorsPerItem;

    const mentors = forItem
      .filter((r) => r.status === 'approved' && !eq(r.toUserId, userId))
      .map((r) => String(r.toUserId))
      .filter((id) => !blocked.has(id))
      .filter((id) => (given.get(id) ?? 0) < cfg.maxEndorsementsPerMentor)
      .filter((id) => !itemFull || mentorsUsed.has(id))
      .map((id) => ({ userId: id, name: names.get(id)?.name ?? id }));

    return {
      item,
      holds: mine?.status === 'approved',
      request: mine && mine.status !== 'approved'
        ? { id: mine._id, status: mine.status === 'pending' && mine.expiresAt <= now ? 'expired' : mine.status, mentor: names.get(String(mine.fromUserId))?.name, expiresAt: mine.expiresAt }
        : null,
      mentors,
    };
  });

  const incoming = rows
    .filter((r) => eq(r.fromUserId, userId) && r.status === 'pending' && r.expiresAt > now)
    .map((r) => ({ id: r._id, item: r.item, learner: names.get(String(r.toUserId))?.name, expiresAt: r.expiresAt }));

  return { items, incoming, spPerValidEndorsement: cfg.spPerValidEndorsement };
}

/** Teacher oversight: the whole trust graph, roots included. */
export async function graph(activity) {
  const cfg = cfgOf(activity);
  const rows = await loadRows(activity);
  const names = await withNames(rows);

  const nodes = [...new Set(rows.flatMap((r) => [r.fromUserId, r.toUserId]).filter(Boolean).map(String))].map((id) => ({
    userId: id,
    name: names.get(id)?.name ?? id,
    holds: rows.filter((r) => r.status === 'approved' && eq(r.toUserId, id)).map((r) => r.item),
    given: rows.filter((r) => r.status === 'approved' && eq(r.fromUserId, id)).length,
  }));

  const edges = rows
    .filter((r) => r.status === 'approved' && r.fromUserId)
    .map((r) => ({ from: String(r.fromUserId), to: String(r.toUserId), item: r.item, at: r.decidedAt, sp: r.awardedSp }));

  const pending = rows
    .filter((r) => r.status === 'pending')
    .map((r) => ({
      id: r._id, item: r.item, mentor: names.get(String(r.fromUserId))?.name,
      learner: names.get(String(r.toUserId))?.name, expiresAt: r.expiresAt,
    }));

  const roots = rows
    .filter((r) => r.status === 'approved' && !r.fromUserId)
    .map((r) => ({ item: r.item, userId: String(r.toUserId), name: names.get(String(r.toUserId))?.name }));

  return { items: cfg.items, config: cfg, nodes, edges, pending, roots };
}

// Per-student rollup for the generic /results endpoint.
async function results(activity) {
  const { nodes } = await graph(activity);
  return nodes
    .map((n) => ({ userId: n.userId, u: { name: n.name }, holds: n.holds.length, given: n.given }))
    .sort((a, b) => b.given - a.given || b.holds - a.holds);
}

export const peerEndorsementPlugin = {
  type: 'peerEndorsement',
  name: 'Peer Endorsement Chain',
  description:
    'Teach-to-learn: the teacher seeds the first holder of each topic; a holder endorses a peer after checking them on it, and that peer can endorse others. Mentors earn a flat SP award per valid endorsement.',
  kind: 'workflow',
  ingestModes: [],
  configSchema,
  defaultConfig: {
    cooldownMinutes: 60,
    maxEndorsementsPerMentor: 5,
    maxMentorsPerItem: 3,
    requestExpiryMinutes: 1440,
    spPerValidEndorsement: 5,
  },
  results,
};

export default peerEndorsementPlugin;
