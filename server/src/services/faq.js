import { Membership } from '../models/Membership.js';
import { Activity } from '../models/Activity.js';
import { FaqRecord } from '../models/FaqRecord.js';
import { awardMany } from './ledger.js';
import { evaluateCommitments } from './commitments.js';
import { ApiError } from '../utils/ApiError.js';

// Default SP bands for FAQ contributions.
export const DEFAULT_BANDS = [
  { condition: 'acceptedAnswer', sp: 15 },
  { condition: 'highValueAnswer', sp: 10 },
  { condition: 'activeContributor', sp: 8 },
  { condition: 'upvotedPost', sp: 5 },
  { condition: 'participation', sp: 2 },
];

const lc = (s) => String(s ?? '').toLowerCase().trim();

// Build a name → userId map from the course roster.
async function rosterNameMap(courseId) {
  const rows = await Membership.aggregate([
    { $match: { courseId, role: 'student', status: 'active' } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $project: { userId: 1, name: '$u.name', email: '$u.email' } },
  ]);
  // Primary key: lowercase name. Fallback: also index by email for offline JSON.
  const map = new Map();
  for (const r of rows) {
    const nameKey = lc(r.name);
    if (nameKey && !map.has(nameKey)) map.set(nameKey, r.userId);
    // Also allow email-based lookup for offline payloads that include emails.
    const emailKey = lc(r.email);
    if (emailKey && !map.has(emailKey)) map.set(emailKey, r.userId);
  }
  return map;
}

// Fetch all community posts for a batch, handling pagination.
async function fetchAllCommunityPosts(config, batchId) {
  const base = String(config.portalUrl ?? 'https://samagama.in').replace(/\/$/, '');
  const headers = {};
  if (config.apiToken) headers.Authorization = `Bearer ${config.apiToken}`;

  const allPosts = [];
  let cursor = undefined;
  for (;;) {
    const url = new URL(`${base}/csfaq/api/community`);
    url.searchParams.set('batchId', batchId);
    url.searchParams.set('limit', '100');
    if (cursor) url.searchParams.set('cursor', cursor);

    const r = await fetch(url, { headers });
    if (!r.ok) throw ApiError.badRequest(`FAQ portal API ${r.status}: ${await r.text().catch(() => '')}`);
    const d = await r.json();

    const posts = d.posts ?? d.data ?? d.items ?? [];
    allPosts.push(...posts);

    if (!d.hasMore || !d.nextCursor || posts.length === 0) break;
    cursor = d.nextCursor;
  }
  return allPosts;
}

// Fetch a single community post by ID (may return richer data including email).
async function fetchPostById(config, postId) {
  const base = String(config.portalUrl ?? 'https://samagama.in').replace(/\/$/, '');
  const headers = {};
  if (config.apiToken) headers.Authorization = `Bearer ${config.apiToken}`;
  const r = await fetch(`${base}/csfaq/api/community/${postId}`, { headers });
  if (!r.ok) return null;
  return r.json();
}

// Resolve a portal author object to a roster userId via name or email.
function resolveUser(author, rosterMap) {
  if (!author) return null;
  // Try email first (for offline payloads that include email).
  const email = lc(author.email);
  if (email && rosterMap.has(email)) return rosterMap.get(email);
  // Then try name.
  const name = lc(author.name);
  if (name && rosterMap.has(name)) return rosterMap.get(name);
  return null;
}

// Compute a student's contribution score from the posts they authored/commented on.
// `identity` is the author name/email used to identify "this student's" contributions.
function computeScore(posts, identity, rosterMap, bands) {
  let postsCount = 0;
  let answersCount = 0;
  let acceptedAnswers = 0;
  let upvotesReceived = 0;

  const idLc = lc(identity);

  for (const post of posts) {
    const postAuthorName = lc(post.author?.name ?? '');
    const postAuthorEmail = lc(post.author?.email ?? '');

    // Count posts authored by this student.
    if (postAuthorName === idLc || postAuthorEmail === idLc) {
      postsCount++;
      // upvotes is an array of user objects on the live portal.
      const postUpvotes = Array.isArray(post.upvotes) ? post.upvotes.length : (post.upvotes ?? 0);
      upvotesReceived += postUpvotes;
    }

    // Count answers/comments by this student.
    const comments = post.comments ?? [];
    for (const c of comments) {
      const commentAuthorName = lc(c.author?.name ?? '');
      const commentAuthorEmail = lc(c.author?.email ?? '');
      if (commentAuthorName === idLc || commentAuthorEmail === idLc) {
        answersCount++;
        const cUpvotes = Array.isArray(c.upvotes) ? c.upvotes.length : (c.upvotes ?? 0);
        upvotesReceived += cUpvotes;
        // Live portal uses `verified` or `isExpertAnswer` for accepted answers.
        if (c.verified || c.isExpertAnswer || c.isAccepted || c.acceptedAnswer) acceptedAnswers++;
      }
    }
  }

  // Apply bands — pick the highest applicable.
  let score = 0;
  const sorted = [...bands].sort((a, b) => b.sp - a.sp);
  for (const b of sorted) {
    if (b.condition === 'acceptedAnswer' && acceptedAnswers > 0) { score = b.sp; break; }
    if (b.condition === 'highValueAnswer' && answersCount > 0 && upvotesReceived >= 5) { score = b.sp; break; }
    if (b.condition === 'activeContributor' && postsCount >= 3) { score = b.sp; break; }
    if (b.condition === 'upvotedPost' && postsCount > 0 && upvotesReceived >= 3) { score = b.sp; break; }
    if (b.condition === 'participation' && (postsCount > 0 || answersCount > 0)) { score = b.sp; break; }
  }

  return { postsCount, answersCount, acceptedAnswers, upvotesReceived, totalScore: score };
}

/**
 * Sync FAQ portal community contributions → per-batch activity + banded SP. Idempotent via
 * FaqRecord. `payload.posts` can be passed for offline sync; otherwise the portal API is called.
 *
 * User matching: the live portal returns `author: { _id, name }` (no email). We match by
 * lowercase-trimmed name against the course roster. Offline payloads may include `authorEmail`
 * for email-based matching.
 */
export async function syncFaq({ course, connector, payload, actorId }) {
  const cfg = connector.config ?? {};
  const bands = Array.isArray(cfg.bands) && cfg.bands.length ? cfg.bands : DEFAULT_BANDS;
  const batchId = cfg.batchId;
  if (!batchId) throw ApiError.badRequest('FAQ batch ID is not configured');

  const roster = await rosterNameMap(course._id);

  // Gather posts from payload or fetch live.
  let posts = [];
  if (payload?.posts) {
    posts = payload.posts;
  } else {
    posts = await fetchAllCommunityPosts(cfg, batchId);
  }

  // Collect all unique contributor identities (name or email) from posts + comments.
  const contributors = new Map(); // identity → { posts: [...all posts they touched] }
  for (const p of posts) {
    // Post author
    const postIdentity = p.authorEmail ?? p.author?.email ?? p.author?.name ?? '';
    if (postIdentity) {
      if (!contributors.has(postIdentity)) contributors.set(postIdentity, []);
      contributors.get(postIdentity).push(p);
    }
    // Comment authors
    for (const c of (p.comments ?? [])) {
      const commentIdentity = c.authorEmail ?? c.author?.email ?? c.author?.name ?? '';
      if (commentIdentity && !contributors.has(commentIdentity)) contributors.set(commentIdentity, []);
      if (commentIdentity) contributors.get(commentIdentity).push(p);
    }
  }

  // Create or find the activity for this batch.
  const activity = await Activity.findOneAndUpdate(
    { courseId: course._id, type: 'faq', 'config.batchId': batchId },
    {
      $set: {
        title: `FAQ: ${cfg.batchLabel ?? batchId}`,
        status: 'open',
        config: { batchId, batchLabel: cfg.batchLabel ?? batchId, portalUrl: cfg.portalUrl ?? 'https://samagama.in' },
      },
      $setOnInsert: { createdBy: actorId },
    },
    { upsert: true, new: true }
  );

  const existing = await FaqRecord.find({ activityId: activity._id }).select('userId awardedSp').lean();
  const prev = new Map(existing.map((e) => [e.userId.toString(), e.awardedSp]));

  const recOps = [];
  const awards = [];
  const summary = { postsProcessed: posts.length, activities: 0, awarded: 0, totalSp: 0, unmatched: new Set() };

  for (const [identity, userPosts] of contributors) {
    const uid = resolveUser({ name: identity, email: identity }, roster);
    if (!uid) {
      summary.unmatched.add(identity);
      continue;
    }

    const stats = computeScore(userPosts, identity, roster, bands);
    const sp = stats.totalScore;

    recOps.push({
      updateOne: {
        filter: { activityId: activity._id, userId: uid },
        update: {
          $set: {
            courseId: course._id,
            postsCount: stats.postsCount,
            answersCount: stats.answersCount,
            acceptedAnswers: stats.acceptedAnswers,
            upvotesReceived: stats.upvotesReceived,
            totalScore: stats.totalScore,
            awardedSp: sp,
          },
        },
        upsert: true,
      },
    });

    const delta = sp - (prev.get(uid.toString()) ?? 0);
    if (delta !== 0) awards.push({ userId: uid, amount: delta });
  }

  if (recOps.length) await FaqRecord.bulkWrite(recOps, { ordered: false });

  const ar = await awardMany({
    courseId: course._id, activityId: activity._id, type: 'activity', source: 'faq',
    reason: `FAQ contributions: ${cfg.batchLabel ?? batchId}`, createdBy: actorId, awards,
  });
  const total = recOps.reduce((sum, o) => sum + (o.updateOne.update.$set.awardedSp || 0), 0);
  await Activity.updateOne({ _id: activity._id }, { $set: { 'stats.awardedStudents': recOps.length, 'stats.totalSp': total, 'stats.lastIngestAt': new Date() } });
  await evaluateCommitments(activity, actorId);

  summary.activities++;
  summary.totalSp = ar.totalSp;
  summary.awarded = recOps.length;

  connector.lastSyncAt = new Date();
  connector.lastSyncSummary = { ...summary, unmatched: [...summary.unmatched] };
  await connector.save();

  return { ...summary, unmatched: [...summary.unmatched] };
}
