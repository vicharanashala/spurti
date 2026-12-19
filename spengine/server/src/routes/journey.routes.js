import { Router } from 'express';
import { requireCourseRole } from '../middleware/courseAccess.js';
import { journeyMine } from '../services/journey.service.js';

// Mounted at /courses/:courseId/journey.
const router = Router({ mergeParams: true });
router.get('/mine', requireCourseRole('student'), async (req, res) => {
  try {
    const data = await journeyMine(req.course._id, req.user.id);
    res.json({ journey: data });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

export default router;