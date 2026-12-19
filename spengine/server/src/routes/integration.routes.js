import { Router } from 'express';
import express from 'express';
import { ingest } from '../controllers/integration.controller.js';

// Public push-Integration API: orgs feed data into a course's plugin ingest, authed by the
// per-course API key (x-integration-key header). JSON bodies are parsed by the global json
// middleware; raw CSV is parsed here.
const router = Router();

router.post(
  '/:courseId/ingest',
  express.text({ type: ['text/csv', 'text/plain'], limit: '5mb' }),
  ingest
);

export default router;
