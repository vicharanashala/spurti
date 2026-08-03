import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { listUsersSchema } from '../validators/admin.schema.js';
import { listUsers } from '../controllers/admin.controller.js';

// Every route here is admin-only. requireAuth resolves identity; requireRole gates it.
const router = Router();
router.use(requireAuth, requireRole('admin'));

router.get('/users', validate(listUsersSchema), listUsers);

export default router;
