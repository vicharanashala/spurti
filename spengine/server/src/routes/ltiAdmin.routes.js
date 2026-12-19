import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { listPlatforms, createPlatform, updatePlatform, deletePlatform } from '../controllers/ltiPlatform.controller.js';
import { rotateKey } from '../controllers/ltiToolKey.controller.js';

// Admin-only platform CRUD. Mounted under /api/admin/lti in routes/index.js.
const router = Router();

router.use(requireAuth, requireRole('admin'));

router.get('/platforms', listPlatforms);
router.post('/platforms', createPlatform);
router.patch('/platforms/:id', updatePlatform);
router.delete('/platforms/:id', deletePlatform);
// Rotate the tool's own LTI signing key (Phase D).
router.post('/key/rotate', rotateKey);

export default router;
