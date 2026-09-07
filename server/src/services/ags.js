import mongoose from 'mongoose';
import { LtiPlatform } from '../models/LtiPlatform.js';
import { Activity } from '../models/Activity.js';
import { Membership } from '../models/Membership.js';
import { User } from '../models/User.js';
import { SpTransaction } from '../models/SpTransaction.js';
import { signClientAssertion } from './lti.js';
import { ApiError } from '../utils/ApiError.js';

// AGS (Assignment and Grade Services) gradebook passback — Phase C.
//
// Flow: the teacher creates a gradebook line item for an SP activity
// (POST /courses/:courseId/ags/lineitems), then pushes each student's earned SP back to
// the LMS (POST /courses/:courseId/ags/scores). Like NRPS, the tool exchanges a
// client_assertion (signed with its own RS256 key) for an AGS-scoped bearer token at the
// platform's token endpoint, then calls the context's AGS service URL (captured at launch).

const AGS_LINEITEM_SCOPE = 'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem';
const AGS_SCORE_SCOPE = 'https://purl.imsglobal.org/spec/lti-ags/scope/score';
const ACCESS_TOKEN_TTL_MS = 5 * 60 * 1000;

// `${platformId}:ags` -> { token, expiresAt }. Kept separate from the NRPS cache because
// the requested scopes (and therefore the tokens) differ.
const tokenCache = new Map();

// Best-effort maximum SP a single student can earn on an activity, derived from its plugin
// config. Callers may override with an explicit scoreMaximum. Falls back to the largest
// amount actually awarded so far, then 1.
export function guessScoreMaximum(activity) {
  const cfg = activity.config ?? {};
  if (Number.isFinite(cfg.spOnCompletion)) return cfg.spOnCompletion;
  if (Number.isFinite(cfg.spPerTicket)) {
    const cap = Number.isFinite(cfg.maxResponses) && cfg.maxResponses > 0 ? cfg.maxResponses : 1;
    return cfg.spPerTicket * cap;
  }
  if (Array.isArray(cfg.bands) && cfg.bands.length) {
    return Math.max(...cfg.bands.map((b) => Number(b.sp) || 0));
  }
  return activity.stats?.totalSp ?? 1;
}

// Exchange a client_assertion for an AGS-scoped platform bearer token. Cached until expiry.
async function getLtiAccessToken(platform) {
  const cacheKey = `${platform._id}:ags`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 30_000) return cached.token;

  const assertion = await signClientAssertion({
    platformClientId: platform.clientId,
    tokenEndpoint: platform.tokenEndpoint,
  });

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
    client_assertion: assertion,
    scope: `${AGS_LINEITEM_SCOPE} ${AGS_SCORE_SCOPE}`,
  });

  let res;
  try {
    res = await fetch(platform.tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
  } catch (err) {
    throw ApiError.badGateway(`AGS token exchange failed: ${err.message}`);
  }
  if (!res.ok) throw ApiError.badGateway(`AGS token exchange failed (HTTP ${res.status})`);

  const data = await res.json().catch(() => ({}));
  if (!data.access_token) throw ApiError.badGateway('AGS token exchange returned no access_token');

  const expiresIn = Number(data.expires_in ?? 3600) * 1000;
  tokenCache.set(cacheKey, {
    token: data.access_token,
    expiresAt: Date.now() + Math.min(expiresIn, ACCESS_TOKEN_TTL_MS),
  });
  return data.access_token;
}

function requireLtiContext(course) {
  const issuer = course.ltiContext?.issuer;
  if (!issuer) {
    throw ApiError.badRequest('Course is not mapped to an LTI context — launch it from the LMS first');
  }
  const agsUrl = course.ltiContext?.agsUrl;
  if (!agsUrl) {
    throw ApiError.badRequest('Course has no AGS endpoint — launch it from the LMS first');
  }
  return { issuer, agsUrl };
}

async function loadPlatform(issuer) {
  const platform = await LtiPlatform.findOne({ issuer, isActive: true }).sort({ createdAt: -1 }).lean();
  if (!platform) throw ApiError.badRequest(`No registered LTI platform for issuer (${issuer})`);
  return platform;
}

// Create (or refresh) the gradebook line item for an activity. Posts to the AGS line-items
// collection on first run; subsequent calls PUT to the stored line item id so the LMS record
// stays in sync. Records the id on the activity so score posts target the same line item.
export async function ensureLineItem({ course, activity, label, scoreMaximum }) {
  const { agsUrl } = requireLtiContext(course);
  const platform = await loadPlatform(course.ltiContext.issuer);
  const token = await getLtiAccessToken(platform);

  const max = scoreMaximum ?? guessScoreMaximum(activity);
  const body = {
    label: label ?? activity.title,
    scoreMaximum: max,
    resourceId: `activity-${activity._id}`,
    tag: 'spengine',
  };

  const existing = activity.ltiLineItem?.id;
  let res;
  try {
    if (existing) {
      res = await fetch(existing, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/vnd.ims.lti.v1.lineitem+json',
        },
        body: JSON.stringify(body),
      });
    } else {
      res = await fetch(agsUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/vnd.ims.lti.v1.lineitem+json',
        },
        body: JSON.stringify(body),
      });
    }
  } catch (err) {
    throw ApiError.badGateway(`AGS line item request failed: ${err.message}`);
  }
  if (!res.ok) throw ApiError.badGateway(`AGS line item request failed (HTTP ${res.status})`);

  let created;
  if (!existing) {
    created = await res.json().catch(() => ({}));
    if (!created.id) throw ApiError.badGateway('AGS line item response missing id');
  }

  const id = existing ?? created.id;
  await Activity.updateOne(
    { _id: activity._id },
    { $set: { ltiLineItem: { id, label: body.label, scoreMaximum: max, updatedAt: new Date() } } }
  );
  return { id, label: body.label, scoreMaximum: max };
}

// Push each student's earned SP for an activity to the LMS gradebook. `scoreGiven` comes
// from the append-only ledger (sum of the activity's positive transactions). Pass
// `onlyUserId` to restrict to one student. Only students the LMS knows (they carry an LTI
// identity for this issuer) are posted; students with no earned SP are skipped.
export async function syncActivityScores({ course, activity, onlyUserId }) {
  const { issuer } = requireLtiContext(course);
  const platform = await loadPlatform(issuer);
  const token = await getLtiAccessToken(platform);
  const lineItem = await ensureLineItem({ course, activity });

  const match = { courseId: course._id, activityId: activity._id, type: 'activity' };
  // aggregate() does not auto-cast strings to ObjectId — validate + cast the optional
  // single-student filter or the $match would silently match nothing.
  if (onlyUserId) match.userId = new mongoose.Types.ObjectId(onlyUserId);

  const rows = await SpTransaction.aggregate([
    { $match: match },
    { $group: { _id: '$userId', earned: { $sum: '$amount' } } },
  ]);
  const earnedByUser = new Map(rows.map((r) => [String(r._id), r.earned]));

  const memberships = await Membership.find({ courseId: course._id, status: 'active' })
    .select('userId')
    .lean();
  const users = await User.find({ _id: { $in: memberships.map((m) => m.userId) }, 'lti.issuer': issuer })
    .select('lti')
    .lean();

  let posted = 0;
  let skipped = 0;
  for (const user of users) {
    const earned = earnedByUser.get(String(user._id)) ?? 0;
    if (earned <= 0) {
      skipped += 1;
      continue;
    }
    const identity = (user.lti ?? []).find((x) => x.issuer === issuer);
    if (!identity) {
      skipped += 1;
      continue;
    }

    const payload = {
      userId: identity.subject,
      scoreGiven: earned,
      scoreMaximum: lineItem.scoreMaximum,
      comment: `SP earned on ${activity.title} via SPEngine`,
      timestamp: new Date().toISOString(),
      activityProgress: 'Completed',
      gradingProgress: 'FullyGraded',
    };

    let res;
    try {
      res = await fetch(`${lineItem.id}/scores`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/vnd.ims.lti.v1.score+json',
        },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      throw ApiError.badGateway(`AGS score post failed: ${err.message}`);
    }
    if (!res.ok) throw ApiError.badGateway(`AGS score post failed (HTTP ${res.status})`);
    posted += 1;
  }

  // Persist the push summary so the teacher's LTI status view can show when the grades
  // were last pushed and how many students were posted/skipped.
  await Activity.updateOne(
    { _id: activity._id },
    {
      $set: {
        'ltiLineItem.lastScoreSync': { at: new Date(), posted, skipped },
      },
    }
  );

  return {
    lineItemId: lineItem.id,
    scoreMaximum: lineItem.scoreMaximum,
    posted,
    skipped,
    ltiStudents: users.length,
  };
}