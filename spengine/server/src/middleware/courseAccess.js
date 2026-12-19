import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { Course } from '../models/Course.js';
import { Membership } from '../models/Membership.js';

// Course-scoped authorization. Loads the course, then checks the caller's per-course role.
// A global admin bypasses membership entirely. Attaches req.course and req.membership so
// handlers never re-load them. Must run after requireAuth.
export const requireCourseRole = (...roles) =>
  asyncHandler(async (req, _res, next) => {
    const course = await Course.findById(req.params.courseId);
    if (!course) throw ApiError.notFound('Course not found');
    req.course = course;

    if (req.user.role === 'admin') {
      req.membership = null; // global admin — no course membership required
      return next();
    }

    const membership = await Membership.findOne({
      courseId: course._id,
      userId: req.user.id,
      status: 'active',
    }).lean();
    if (!membership) throw ApiError.forbidden('Not a member of this course');
    if (roles.length && !roles.includes(membership.role)) {
      throw ApiError.forbidden(`Requires course role: ${roles.join(' or ')}`);
    }

    req.membership = membership;
    next();
  });
