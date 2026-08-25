import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { Course } from '../models/Course.js';
import { Activity } from '../models/Activity.js';
import { getPlugin } from '../plugins/registry.js';
import { generateIntegrationKey, hashIntegrationKey } from '../services/integration.js';

// Teacher views the course's push-Integration status (never the key itself).
export const getIntegrationStatus = asyncHandler(async (req, res) => {
  const integration = req.course.integration ?? {};
  res.json({
    enabled: !!integration.keyHash,
    keyHint: integration.keyHint ?? null,
    createdAt: integration.createdAt ?? null,
  });
});

// Generate (or rotate) the push-Integration API key. The plaintext key is returned once.
export const rotateIntegrationKey = asyncHandler(async (req, res) => {
  const { plain, keyHash, keyHint } = generateIntegrationKey();
  await Course.updateOne(
    { _id: req.course._id },
    { $set: { 'integration.keyHash': keyHash, 'integration.keyHint': keyHint, 'integration.createdAt': new Date() } }
  );
  res.status(201).json({ key: plain, keyHint, createdAt: new Date() });
});

// Revoke the push-Integration API key (invalidates every client using it).
export const revokeIntegrationKey = asyncHandler(async (req, res) => {
  await Course.updateOne({ _id: req.course._id }, { $unset: { integration: '' } });
  res.json({ ok: true });
});

// Public endpoint: authenticated by the per-course API key, funnels the pushed records
// into the same plugin.ingest pipeline (JSON -> 'manual' mode; raw CSV -> 'csv' mode).
export const ingest = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.courseId).select('integration ownerId').lean();
  if (!course?.integration?.keyHash) throw ApiError.unauthorized('Invalid integration key');

  const key = req.headers['x-integration-key'];
  if (!key || hashIntegrationKey(String(key)) !== course.integration.keyHash) {
    throw ApiError.unauthorized('Invalid integration key');
  }

  const contentType = (req.headers['content-type'] ?? '').toLowerCase();
  const isCsv = contentType.includes('text/csv') || contentType.includes('text/plain');

  let mode;
  let body = {};
  let file;
  let activityId;
  if (isCsv) {
    mode = 'csv';
    const raw = typeof req.body === 'string' ? req.body : '';
    file = { buffer: Buffer.from(raw) };
    activityId = req.query.activityId ?? req.headers['x-activity-id'];
  } else {
    mode = 'manual';
    body = req.body ?? {};
    activityId = body.activityId;
  }
  if (!activityId) throw ApiError.badRequest('activityId is required (JSON body, ?activityId=, or x-activity-id header)');

  const activity = await Activity.findOne({ _id: activityId, courseId: course._id }).lean();
  if (!activity) throw ApiError.notFound('Activity not found in this course');

  const plugin = getPlugin(activity.type);
  if (!plugin.ingest) throw ApiError.badRequest(`'${plugin.name}' activities have no ingest endpoint`);
  if (!plugin.ingestModes.includes(mode)) throw ApiError.badRequest(`'${plugin.name}' does not accept ${mode} pushes`);

  const summary = await plugin.ingest({ activity, mode, body, file, actorId: course.ownerId });
  res.json({ ok: true, activityId: activity._id, type: activity.type, ...summary });
});
