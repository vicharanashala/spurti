import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { Course } from '../models/Course.js';
import { Membership } from '../models/Membership.js';
import { User } from '../models/User.js';
import { isoWeek } from '../utils/isoWeek.js';

// Aggregate active member counts per role for a set of courses in one query (no per-course count).
async function memberCounts(courseIds) {
  const rows = await Membership.aggregate([
    { $match: { courseId: { $in: courseIds }, status: 'active' } },
    { $group: { _id: { courseId: '$courseId', role: '$role' }, n: { $sum: 1 } } },
  ]);
  const map = {};
  rows.forEach((r) => {
    const k = r._id.courseId.toString();
    (map[k] ??= { teacher: 0, student: 0 })[r._id.role] = r.n;
  });
  return map;
}

export const createCourse = asyncHandler(async (req, res) => {
  const { title, description = '', timezone, enabledModules } = req.body;
  const course = await Course.create({ title, description, timezone, enabledModules, ownerId: req.user.id });

  // The owner is also a teacher-member of their course.
  await Membership.updateOne(
    { courseId: course._id, userId: req.user.id },
    { $set: { role: 'teacher', status: 'active' }, $setOnInsert: { cohortWeek: isoWeek(new Date()), joinedAt: new Date() } },
    { upsert: true }
  );

  res.status(201).json({ course, memberCount: { teacher: 1, student: 0, total: 1 }, myRole: 'teacher' });
});

export const listCourses = asyncHandler(async (req, res) => {
  const { page, limit } = req.validatedQuery;
  const skip = (page - 1) * limit;

  let courses;
  let total;
  let roleByCourse = {};

  if (req.user.role === 'admin') {
    [courses, total] = await Promise.all([
      Course.find().sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Course.countDocuments(),
    ]);
  } else {
    const memberships = await Membership.find({ userId: req.user.id, status: 'active' })
      .select('courseId role')
      .lean();
    roleByCourse = Object.fromEntries(memberships.map((m) => [m.courseId.toString(), m.role]));
    const ids = memberships.map((m) => m.courseId);
    total = ids.length;
    courses = await Course.find({ _id: { $in: ids } }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean();
  }

  const counts = await memberCounts(courses.map((c) => c._id));
  const items = courses.map((c) => {
    const mc = counts[c._id.toString()] ?? { teacher: 0, student: 0 };
    return {
      ...c,
      memberCount: { ...mc, total: mc.teacher + mc.student },
      myRole: req.user.role === 'admin' ? 'admin' : roleByCourse[c._id.toString()],
    };
  });

  res.json({ items, total, page, limit, pages: Math.ceil(total / limit) });
});

export const getCourse = asyncHandler(async (req, res) => {
  const counts = await memberCounts([req.course._id]);
  const mc = counts[req.course._id.toString()] ?? { teacher: 0, student: 0 };
  res.json({
    course: req.course,
    memberCount: { ...mc, total: mc.teacher + mc.student },
    myRole: req.membership ? req.membership.role : 'admin',
  });
});

export const updateCourse = asyncHandler(async (req, res) => {
  const course = await Course.findByIdAndUpdate(
    req.course._id,
    { $set: req.body },
    { new: true, runValidators: true }
  );
  res.json({ course });
});

export const listMembers = asyncHandler(async (req, res) => {
  const { page, limit, role, status } = req.validatedQuery;
  const match = { courseId: req.course._id, status };
  if (role) match.role = role;

  const [items, total] = await Promise.all([
    Membership.aggregate([
      { $match: match },
      { $sort: { role: 1, joinedAt: 1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
      { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'user' } },
      { $unwind: '$user' },
      { $addFields: { level: { $floor: { $divide: [{ $max: ['$highestSpEver', 0] }, 100] } } } },
      {
        $project: {
          role: 1,
          cohortWeek: 1,
          cachedSpBalance: 1,
          highestSpEver: 1,
          level: 1,
          joinedAt: 1,
          userId: 1,
          'user.name': 1,
          'user.email': 1,
        },
      },
    ]),
    Membership.countDocuments(match),
  ]);

  res.json({ items, total, page, limit, pages: Math.ceil(total / limit) });
});

export const enrollMembers = asyncHandler(async (req, res) => {
  const { role } = req.body;
  const emails = [...new Set(req.body.emails.map((e) => e.toLowerCase().trim()))];
  const ownerId = req.course.ownerId.toString();

  const users = await User.find({ email: { $in: emails } }).select('_id email').lean();
  const foundEmails = new Set(users.map((u) => u.email));
  const notFound = emails.filter((e) => !foundEmails.has(e));

  const existing = await Membership.find({ courseId: req.course._id, userId: { $in: users.map((u) => u._id) } })
    .select('userId status')
    .lean();
  const exMap = new Map(existing.map((m) => [m.userId.toString(), m.status]));
  const week = isoWeek(new Date());

  const enrolled = [];
  const reactivated = [];
  const alreadyMember = [];
  const skippedOwner = [];
  const ops = [];

  for (const u of users) {
    const idStr = u._id.toString();
    if (idStr === ownerId) {
      skippedOwner.push(u.email); // never demote/alter the course owner
      continue;
    }
    const prev = exMap.get(idStr);
    if (prev === 'active') alreadyMember.push(u.email);
    else if (prev === 'removed') reactivated.push(u.email);
    else enrolled.push(u.email);

    ops.push({
      updateOne: {
        filter: { courseId: req.course._id, userId: u._id },
        update: { $set: { role, status: 'active' }, $setOnInsert: { cohortWeek: week, joinedAt: new Date() } },
        upsert: true,
      },
    });
  }

  if (ops.length) await Membership.bulkWrite(ops, { ordered: false });

  res.status(201).json({ enrolled, reactivated, alreadyMember, skippedOwner, notFound });
});

export const removeMember = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  if (userId === req.course.ownerId.toString()) throw ApiError.badRequest('Cannot remove the course owner');

  const r = await Membership.updateOne(
    { courseId: req.course._id, userId, status: 'active' },
    { $set: { status: 'removed' } }
  );
  if (r.matchedCount === 0) throw ApiError.notFound('Active membership not found');

  res.json({ ok: true });
});
