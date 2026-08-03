import { asyncHandler } from '../utils/asyncHandler.js';
import { User } from '../models/User.js';

// Admin-only paginated user list. Count and page are fetched concurrently; the query is
// index-backed (role), projected, and .lean() — no over-fetching, no post-filter loop.
export const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, role } = req.validatedQuery;
  const filter = role ? { role } : {};

  const [items, total] = await Promise.all([
    User.find(filter)
      .select('name email role isActive createdAt')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  res.json({ items, total, page, limit, pages: Math.ceil(total / limit) });
});
