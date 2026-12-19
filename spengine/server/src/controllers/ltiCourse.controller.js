import { asyncHandler } from '../utils/asyncHandler.js';
import { Activity } from '../models/Activity.js';
import { Membership } from '../models/Membership.js';

// Teacher view of the course's LTI connection: platform mapping, service endpoints, last
// sync summaries, and per-activity AGS line items — so the UI can offer roster sync and
// grade push with full context.
export const getLtiStatus = asyncHandler(async (req, res) => {
  const ctx = req.course.ltiContext ?? {};
  const issuer = ctx.issuer;
  const mapped = Boolean(issuer);

  const [activities, memberCount, ltiMemberCount] = await Promise.all([
    Activity.find({ courseId: req.course._id })
      .select('_id title type status ltiLineItem')
      .sort({ createdAt: -1 })
      .lean(),
    Membership.countDocuments({ courseId: req.course._id, status: 'active' }),
    mapped
      ? Membership.aggregate([
          { $match: { courseId: req.course._id, status: 'active' } },
          { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } },
          { $unwind: '$u' },
          { $match: { 'u.lti.issuer': issuer } },
          { $count: 'n' },
        ]).then((r) => r[0]?.n ?? 0)
      : 0,
  ]);

  res.json({
    mapped,
    issuer,
    clientId: ctx.clientId ?? null,
    deploymentId: ctx.deploymentId ?? null,
    contextId: ctx.contextId ?? null,
    nrpsUrl: ctx.nrpsUrl ?? null,
    agsUrl: ctx.agsUrl ?? null,
    lastRosterSync: ctx.lastRosterSync ?? null,
    members: memberCount,
    ltiStudents: ltiMemberCount,
    activities: activities.map((a) => ({
      activityId: a._id,
      title: a.title,
      type: a.type,
      status: a.status,
      scoreMaximum: a.ltiLineItem?.scoreMaximum ?? null,
      lineItemId: a.ltiLineItem?.id ?? null,
      lastScoreSync: a.ltiLineItem?.lastScoreSync ?? null,
    })),
  });
});
