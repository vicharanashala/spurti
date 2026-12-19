import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { listPlugins } from '../plugins/registry.js';

// Catalog of available activity types for the teacher's "add activity" UI.
const router = Router();
router.get('/', requireAuth, (_req, res) => res.json({ plugins: listPlugins() }));

export default router;
