import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { syncRoster } from '../services/nrps.js';

// Teacher-triggered NRPS roster sync for a course. The course must have been launched
// from an LMS at least once (Course.ltiContext carries the NRPS service URL).
export const syncCourseRoster = asyncHandler(async (req, res) => {
  const issuer = req.course.ltiContext?.issuer;
  if (!issuer) {
    throw ApiError.badRequest('Course is not mapped to an LTI context — launch it from the LMS first');
  }

  const result = await syncRoster({ course: req.course, issuer });
  res.json({ ok: true, ...result });
});
