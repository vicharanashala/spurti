import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { MODULE_CATALOG, DEFAULT_ENABLED } from '../config/modules.js';

// The module catalog for the "create course" checklist + course settings.
const router = Router();
router.get('/', requireAuth, (_req, res) => res.json({ modules: MODULE_CATALOG, defaultEnabled: DEFAULT_ENABLED }));

export default router;
