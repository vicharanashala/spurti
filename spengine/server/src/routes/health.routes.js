import { Router } from 'express';
import { dbState } from '../config/db.js';

const router = Router();

// Liveness + readiness in one call: the process is up, and here is the DB link state.
router.get('/', (_req, res) => {
  const db = dbState();
  res.status(db === 'connected' ? 200 : 503).json({
    status: db === 'connected' ? 'ok' : 'degraded',
    db,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

export default router;
