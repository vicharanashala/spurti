import { asyncHandler } from '../utils/asyncHandler.js';
import { Membership } from '../models/Membership.js';
import { weekWindow } from '../utils/timeWindows.js';
import {
  weeklyBoard,
  seasonBoard,
  allTimeBoard,
  leagueBoard,
  runWeeklyReset,
} from '../services/leaderboard.js';

const viewerId = (req) => req.user.id;

export const getWeekly = asyncHandler(async (req, res) => res.json(await weeklyBoard(req.course, viewerId(req))));
export const getSeason = asyncHandler(async (req, res) => res.json(await seasonBoard(req.course, viewerId(req))));
export const getAllTime = asyncHandler(async (req, res) => res.json(await allTimeBoard(req.course, viewerId(req))));
export const getLeague = asyncHandler(async (req, res) => res.json(await leagueBoard(req.course, viewerId(req))));

// Student toggles their own leaderboard visibility (still ranked, hidden from others).
export const toggleHide = asyncHandler(async (req, res) => {
  await Membership.updateOne(
    { courseId: req.course._id, userId: req.user.id, status: 'active' },
    { $set: { hideFromLeaderboard: !!req.body.hidden } }
  );
  res.json({ hidden: !!req.body.hidden });
});

// Teacher/admin manual reset — processes the CURRENT week so freshly-earned SP counts
// (the scheduler runs the same logic on the just-ended week every Monday).
export const runReset = asyncHandler(async (req, res) => {
  const result = await runWeeklyReset(req.course, weekWindow(new Date(), req.course.timezone));
  res.json(result);
});
