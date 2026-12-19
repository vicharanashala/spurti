import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { requestEndorsement, respondToRequest, seedRoots, myState, graph } from '../plugins/peerEndorsement/index.js';
import { pageRank } from '../plugins/peerEndorsement/pagerank.js';

function ensureEndorsement(req) {
  if (req.activity.type !== 'peerEndorsement') throw ApiError.badRequest('Not a peer-endorsement activity');
  if (!req.course.enabledModules.includes('peerEndorsement')) {
    throw ApiError.forbidden('The Peer Endorsement module is not enabled for this course');
  }
}

export const mine = asyncHandler(async (req, res) => {
  ensureEndorsement(req);
  res.json(await myState({ activity: req.activity, userId: req.user.id }));
});

export const request = asyncHandler(async (req, res) => {
  ensureEndorsement(req);
  if (req.activity.status === 'closed') throw ApiError.badRequest('This activity is closed');
  const endorsement = await requestEndorsement({
    activity: req.activity,
    learnerId: req.user.id,
    item: req.body.item,
    mentorId: req.body.mentorId,
  });
  res.status(201).json({ endorsement });
});

export const respond = asyncHandler(async (req, res) => {
  ensureEndorsement(req);
  if (req.activity.status === 'closed') throw ApiError.badRequest('This activity is closed');
  res.json(
    await respondToRequest({
      activity: req.activity,
      mentorId: req.user.id,
      requestId: req.params.requestId,
      decision: req.body.decision,
      note: req.body.note,
    })
  );
});

export const overview = asyncHandler(async (req, res) => {
  ensureEndorsement(req);
  res.json(await graph(req.activity));
});

export const seed = asyncHandler(async (req, res) => {
  ensureEndorsement(req);
  const add = req.body.item ? { item: req.body.item, userId: req.body.userId } : null;
  res.json(await seedRoots({ activity: req.activity, add }));
});

// Read-only centrality for the trust-graph display. Never touches SP.
export const ranks = asyncHandler(async (req, res) => {
  ensureEndorsement(req);
  const { nodes, edges } = await graph(req.activity);
  const scores = pageRank(nodes.map((n) => n.userId), edges.map((e) => [e.from, e.to]));
  res.json({
    ranks: nodes
      .map((n) => ({ userId: n.userId, name: n.name, score: scores[n.userId] ?? 0, holds: n.holds.length, given: n.given }))
      .sort((a, b) => b.score - a.score),
  });
});
