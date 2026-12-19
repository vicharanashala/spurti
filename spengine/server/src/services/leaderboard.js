import { SpTransaction } from '../models/SpTransaction.js';
import { Membership } from '../models/Membership.js';
import { LeagueMembership, TIERS, MAX_TIER } from '../models/LeagueMembership.js';
import { weekWindow, previousWeekWindow, seasonWindow } from '../utils/timeWindows.js';
import { postTransaction } from './ledger.js';
import { emitLeaderboardReset, emitSeasonEnded } from '../realtime/io.js';

const GROUP_SIZE = 30;
const PROMOTE = 5;
const RELEGATE = 5;

// SP EARNED (positive entries only) per user in a time window — spends/reversals don't
// count against weekly/season standing. One aggregation.
async function earnedInWindow(courseId, start, end, userIds) {
  const match = { courseId, createdAt: { $gte: start, $lt: end }, amount: { $gt: 0 } };
  if (userIds) match.userId = { $in: userIds };
  const rows = await SpTransaction.aggregate([
    { $match: match },
    { $group: { _id: '$userId', score: { $sum: '$amount' } } },
  ]);
  return new Map(rows.map((r) => [r._id.toString(), r.score]));
}

// Active students of a course with name + hide flag (one aggregation).
async function activeStudents(courseId) {
  return Membership.aggregate([
    { $match: { courseId, role: 'student', status: 'active' } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $project: { userId: 1, hideFromLeaderboard: 1, name: '$u.name' } },
  ]);
}

// Rank a list already sorted desc by score; masks hidden users' names (except the viewer),
// drops hidden rows from the returned list but keeps their rank position.
function rankAndProject(sorted, viewerId, { keepHidden = false } = {}) {
  const items = [];
  let me = null;
  sorted.forEach((r, i) => {
    const rank = i + 1;
    const isMe = r.userId.toString() === String(viewerId);
    if (isMe) me = { rank, score: r.score };
    if (r.hidden && !isMe) {
      if (keepHidden) items.push({ rank, userId: null, name: 'Hidden', score: r.score, isMe: false, hidden: true });
      return;
    }
    items.push({ rank, userId: r.userId, name: r.name, score: r.score, isMe });
  });
  return { items, me };
}

export async function weeklyBoard(course, viewerId, limit = 50) {
  const win = weekWindow(new Date(), course.timezone);
  const [scores, students] = await Promise.all([
    earnedInWindow(course._id, win.start, win.end),
    activeStudents(course._id),
  ]);
  const meta = new Map(students.map((s) => [s.userId.toString(), s]));
  const sorted = [...scores.entries()]
    .map(([uid, score]) => ({ userId: uid, score, name: meta.get(uid)?.name ?? 'Unknown', hidden: !!meta.get(uid)?.hideFromLeaderboard }))
    .sort((a, b) => b.score - a.score);

  const { items, me } = rankAndProject(sorted, viewerId);
  const hidden = !!meta.get(String(viewerId))?.hideFromLeaderboard;
  return {
    window: win,
    items: items.slice(0, limit),
    me: { ...(me ?? { rank: null, score: scores.get(String(viewerId)) ?? 0 }), hidden },
    hidden,
  };
}

export async function seasonBoard(course, viewerId, limit = 50) {
  const win = seasonWindow(new Date(), course.timezone);
  const [scores, students] = await Promise.all([
    earnedInWindow(course._id, win.start, win.end),
    activeStudents(course._id),
  ]);
  const meta = new Map(students.map((s) => [s.userId.toString(), s]));
  const sorted = [...scores.entries()]
    .map(([uid, score]) => ({ userId: uid, score, name: meta.get(uid)?.name ?? 'Unknown', hidden: !!meta.get(uid)?.hideFromLeaderboard }))
    .sort((a, b) => b.score - a.score);
  const { items, me } = rankAndProject(sorted, viewerId);
  const seasonHidden = !!meta.get(String(viewerId))?.hideFromLeaderboard;
  return { window: win, items: items.slice(0, limit), me: { ...(me ?? { rank: null, score: scores.get(String(viewerId)) ?? 0 }), hidden: seasonHidden }, hidden: seasonHidden };
}

export async function allTimeBoard(course, viewerId, limit = 50) {
  const [rows, viewer] = await Promise.all([
    Membership.aggregate([
      { $match: { courseId: course._id, role: 'student', status: 'active' } },
      { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
      { $unwind: '$u' },
      { $sort: { highestSpEver: -1 } },
      { $project: { userId: 1, score: '$highestSpEver', name: '$u.name', hidden: '$hideFromLeaderboard' } },
    ]),
    Membership.findOne({ courseId: course._id, userId: viewerId, role: 'student', status: 'active' }).select('hideFromLeaderboard').lean(),
  ]);
  const { items, me } = rankAndProject(rows.map((r) => ({ ...r, hidden: !!r.hidden })), viewerId);
  return { items: items.slice(0, limit), me: me ?? { rank: null, score: 0 }, hidden: !!viewer?.hideFromLeaderboard };
}

// Ensure every active student has a league membership (new joiners start at Bronze).
export async function ensureLeagueMemberships(courseId) {
  const [students, existing] = await Promise.all([
    Membership.find({ courseId, role: 'student', status: 'active' }).select('userId').lean(),
    LeagueMembership.find({ courseId }).select('userId tier').lean(),
  ]);
  const have = new Set(existing.map((e) => e.userId.toString()));
  const missing = students.filter((s) => !have.has(s.userId.toString()));
  if (missing.length) {
    await LeagueMembership.insertMany(missing.map((s) => ({ courseId, userId: s.userId, tier: 0 })), { ordered: false });
  }
  const all = await LeagueMembership.find({ courseId }).select('userId tier').lean();
  return all;
}

// Deterministically chunk a tier's members (stable by userId) into groups of GROUP_SIZE.
function groupsForTier(members) {
  const sorted = [...members].sort((a, b) => a.userId.toString().localeCompare(b.userId.toString()));
  const groups = [];
  for (let i = 0; i < sorted.length; i += GROUP_SIZE) groups.push(sorted.slice(i, i + GROUP_SIZE));
  return groups;
}

export async function leagueBoard(course, viewerId) {
  const league = await ensureLeagueMemberships(course._id);
  const meEntry = league.find((l) => l.userId.toString() === String(viewerId));
  const tier = meEntry?.tier ?? 0;

  const tierMembers = league.filter((l) => l.tier === tier);
  const groups = groupsForTier(tierMembers);
  const myGroup = groups.find((g) => g.some((m) => m.userId.toString() === String(viewerId))) ?? [];
  const userIds = myGroup.map((m) => m.userId);

  const win = weekWindow(new Date(), course.timezone);
  const [scores, students] = await Promise.all([
    earnedInWindow(course._id, win.start, win.end, userIds),
    activeStudents(course._id),
  ]);
  const meta = new Map(students.map((s) => [s.userId.toString(), s]));

  const sorted = userIds
    .map((uid) => ({
      userId: uid,
      score: scores.get(uid.toString()) ?? 0,
      name: meta.get(uid.toString())?.name ?? 'Unknown',
      hidden: !!meta.get(uid.toString())?.hideFromLeaderboard,
    }))
    .sort((a, b) => b.score - a.score);

  const size = sorted.length;
  const promote = tier < MAX_TIER ? Math.min(PROMOTE, Math.floor(size / 3)) : 0;
  const relegate = tier > 0 ? Math.min(RELEGATE, Math.floor(size / 3)) : 0;

  const { items } = rankAndProject(sorted, viewerId, { keepHidden: true });
  items.forEach((it) => {
    it.zone = it.rank <= promote ? 'promote' : it.rank > size - relegate ? 'relegate' : 'stay';
  });

  return {
    tier,
    tierName: TIERS[tier],
    maxTier: MAX_TIER,
    tiers: TIERS,
    groupSize: size,
    promote,
    relegate,
    window: win,
    items,
    hidden: !!meta.get(String(viewerId))?.hideFromLeaderboard,
  };
}

/**
 * Run a weekly reset: within each tier's groups, the top `PROMOTE` move up and the bottom
 * `RELEGATE` move down, ranked by the reset window's SP. Tier only — never touches SP.
 * @param window optional {start,end}; defaults to the just-ended week (cron). Manual triggers
 *               pass the current week so freshly-earned SP counts.
 */
export async function runWeeklyReset(course, window) {
  const win = window ?? previousWeekWindow(new Date(), course.timezone);
  const league = await ensureLeagueMemberships(course._id);
  const scores = await earnedInWindow(course._id, win.start, win.end, league.map((l) => l.userId));

  const byTier = new Map();
  for (const m of league) {
    if (!byTier.has(m.tier)) byTier.set(m.tier, []);
    byTier.get(m.tier).push(m);
  }

  const ops = [];
  let promoted = 0;
  let relegated = 0;
  for (const [tier, members] of byTier) {
    for (const group of groupsForTier(members)) {
      const ranked = group
        .map((m) => ({ userId: m.userId, score: scores.get(m.userId.toString()) ?? 0 }))
        .sort((a, b) => b.score - a.score);
      const size = ranked.length;
      const promote = tier < MAX_TIER ? Math.min(PROMOTE, Math.floor(size / 3)) : 0;
      const relegate = tier > 0 ? Math.min(RELEGATE, Math.floor(size / 3)) : 0;
      ranked.forEach((r, i) => {
        let newTier = tier;
        if (i < promote) newTier = tier + 1;
        else if (i >= size - relegate) newTier = tier - 1;
        if (newTier !== tier) {
          ops.push({ updateOne: { filter: { courseId: course._id, userId: r.userId }, update: { $set: { tier: newTier } } } });
          if (newTier > tier) promoted++;
          else relegated++;
        }
      });
    }
  }
  if (ops.length) await LeagueMembership.bulkWrite(ops, { ordered: false });

  emitLeaderboardReset({
    courseId: course._id,
    promoted,
    relegated,
    weekKey: win.key,
  });

  return { promoted, relegated, weekKey: win.key };
}

// Season-end: award the top-3 earners of the ended season a bonus (positive-only reward).
export async function runSeasonEnd(course, window) {
  const win = window ?? seasonWindow(new Date(), course.timezone);
  const rewards = course.settings?.seasonRewardSp ?? [];
  if (!rewards.length) return { rewarded: 0, seasonKey: win.key, _skipped: true };

  const scores = await earnedInWindow(course._id, win.start, win.end);
  const top = [...scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, rewards.length);
  await Promise.all(
    top.map(([uid, score], i) =>
      score > 0 && rewards[i] > 0
        ? postTransaction({
            courseId: course._id, userId: uid, amount: rewards[i], type: 'leaderboard', source: 'season',
            reason: `Season ${win.key} — rank ${i + 1}`, idempotencyKey: `season:${course._id}:${win.key}:${uid}`,
          })
        : null
    )
  );
  const rewarded = top.filter(([, s]) => s > 0).length;
  emitSeasonEnded({ courseId: course._id, seasonKey: win.key, rewarded });
  return { rewarded, seasonKey: win.key };
}
