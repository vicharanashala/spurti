import crypto from 'node:crypto';
import { LtiPlatform } from '../models/LtiPlatform.js';
import { User } from '../models/User.js';
import { Membership } from '../models/Membership.js';
import { Course } from '../models/Course.js';
import { signClientAssertion } from './lti.js';
import { ApiError } from '../utils/ApiError.js';
import { isoWeek } from '../utils/isoWeek.js';

// NRPS (Names and Roles Provisioning Service) — Phase B.
//
// Flow: the tool exchanges an OAuth2 client_assertion (signed with its own RS256 key) for a
// bearer access_token at the platform's token endpoint, then calls the context's NRPS
// service URL (captured at launch) with that token. The returned roster is upserted into
// Users (by federated (issuer, subject) identity) and Memberships (bulk, idempotent).

const NRPS_SCOPE = 'https://purl.imsglobal.org/spec/lti-nrps/scope/namesandroles.readonly';
const ACCESS_TOKEN_TTL_MS = 5 * 60 * 1000; // LMS tokens are short-lived; re-fetch when stale

// platformId -> { token, expiresAt }. Shared by all syncs for the same platform.
const tokenCache = new Map();

function mapLtiRole(roles) {
  if (!Array.isArray(roles)) return 'student';
  if (roles.some((r) => /Administrator/i.test(r))) return 'admin';
  if (roles.some((r) => /Instructor|Teacher/i.test(r))) return 'teacher';
  return 'student';
}

function mapMembershipRole(roles) {
  if (!Array.isArray(roles)) return 'student';
  return roles.some((r) => /Instructor|Teacher/i.test(r)) ? 'teacher' : 'student';
}

// NRPS members can carry a status; only Active/Current ones should be enrolled. Match the
// exact word so "Inactive"/"Removed" never sneak through.
function isActiveMember(member) {
  if (!member.status) return true;
  return /^(active|current|enrolled)$/i.test(String(member.status).trim());
}

// Exchange a client_assertion for a platform bearer token. Cached until expiry.
async function getLtiAccessToken(platform) {
  const cacheKey = String(platform._id);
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
    scope: NRPS_SCOPE,
  });

  let res;
  try {
    res = await fetch(platform.tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
  } catch (err) {
    throw ApiError.badGateway(`NRPS token exchange failed: ${err.message}`);
  }
  if (!res.ok) throw ApiError.badGateway(`NRPS token exchange failed (HTTP ${res.status})`);

  const data = await res.json().catch(() => ({}));
  if (!data.access_token) throw ApiError.badGateway('NRPS token exchange returned no access_token');

  const expiresIn = Number(data.expires_in ?? 3600) * 1000;
  tokenCache.set(cacheKey, {
    token: data.access_token,
    expiresAt: Date.now() + Math.min(expiresIn, ACCESS_TOKEN_TTL_MS),
  });
  return data.access_token;
}

// Call the course's NRPS service URL with the access token; returns the member list.
async function fetchMembers(course, accessToken) {
  const serviceUrl = course.ltiContext?.nrpsUrl;
  if (!serviceUrl) {
    throw ApiError.badRequest('Course has no NRPS service endpoint — launch once from the LMS first');
  }

  const url = new URL(serviceUrl);
  url.searchParams.set('context_id', course.ltiContext.contextId);

  let res;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  } catch (err) {
    throw ApiError.badGateway(`NRPS roster fetch failed: ${err.message}`);
  }
  if (!res.ok) throw ApiError.badGateway(`NRPS roster fetch failed (HTTP ${res.status})`);

  const data = await res.json().catch(() => ({}));
  return Array.isArray(data.members) ? data.members : [];
}

// Fetch the roster for a course's LTI context and bulk-upsert Users + Memberships.
// Returns a small summary for the response. Idempotent — safe to re-run.
export async function syncRoster({ course, issuer }) {
  const platform = await LtiPlatform.findOne({ issuer, isActive: true }).sort({ createdAt: -1 }).lean();
  if (!platform) throw ApiError.badRequest(`No registered LTI platform for issuer (${issuer})`);

  const accessToken = await getLtiAccessToken(platform);
  const members = await fetchMembers(course, accessToken);

  const roster = members.filter(isActiveMember);
  const subjects = [...new Set(roster.map((m) => m.user_id))];

  // Existing users by federated identity so we don't re-create already-known accounts.
  const existing = await User.find({ 'lti.issuer': issuer, 'lti.subject': { $in: subjects } })
    .select('_id lti')
    .lean();
  const bySubject = new Map();
  for (const u of existing) {
    const match = (u.lti ?? []).find((x) => x.issuer === issuer);
    if (match) bySubject.set(match.subject, u._id);
  }

  const placeholderDomain = issuer.replace(/[^a-z0-9]/gi, '-').toLowerCase();
  const week = isoWeek(new Date());
  const memberOps = [];
  let created = 0;

  for (const member of roster) {
    const sub = member.user_id;
    if (!sub) continue;

    const roles = member.roles ?? [];
    let userId = bySubject.get(sub);

    if (!userId) {
      const email =
        (member.email && member.email.toLowerCase()) || `lti-${sub}@${placeholderDomain}`;
      const user = await User.create({
        name: member.name || `LTI User ${String(sub).slice(0, 6)}`,
        email,
        passwordHash: await User.hashPassword(crypto.randomBytes(24).toString('hex')),
        role: mapLtiRole(roles),
        lti: [{ issuer, subject: sub, platformUserId: sub }],
      });
      userId = user._id;
      created += 1;
    }

    memberOps.push({
      updateOne: {
        filter: { courseId: course._id, userId },
        update: {
          $set: { role: mapMembershipRole(roles), status: 'active' },
          $setOnInsert: { cohortWeek: week, joinedAt: new Date() },
        },
        upsert: true,
      },
    });
  }

  if (memberOps.length) await Membership.bulkWrite(memberOps, { ordered: false });

  // Persist the sync summary so the teacher's LTI status view can show when/​how the roster
  // was last synced.
  await Course.updateOne(
    { _id: course._id },
    {
      $set: {
        'ltiContext.lastRosterSync': {
          at: new Date(),
          roster: roster.length,
          created,
          upserted: memberOps.length,
        },
      },
    }
  );

  return { platform: platform.clientId, roster: roster.length, created, upserted: memberOps.length };
}
