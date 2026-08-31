import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { Activity } from '../models/Activity.js';
import { getPlugin, hasPlugin } from '../plugins/registry.js';
import { evaluateCommitments } from '../services/commitments.js';

// Loads :activityId within the current course, so handlers never re-check scope.
export const loadActivity = asyncHandler(async (req, _res, next) => {
  const activity = await Activity.findOne({ _id: req.params.activityId, courseId: req.course._id });
  if (!activity) throw ApiError.notFound('Activity not found');
  req.activity = activity;
  next();
});

// Validate plugin-specific config with the plugin's own schema.
function parseConfig(type, raw) {
  const result = getPlugin(type).configSchema.safeParse(raw ?? {});
  if (!result.success) throw ApiError.badRequest('Invalid activity config', result.error.flatten().fieldErrors);
  return result.data;
}

export const createActivity = asyncHandler(async (req, res) => {
  const { type, title, description, status } = req.body;
  if (!hasPlugin(type)) throw ApiError.badRequest(`Unknown activity type: ${type}`);
  if (getPlugin(type).kind === 'connector') {
    throw ApiError.badRequest(`'${getPlugin(type).name}' activities are created by syncing its connector, not manually`);
  }
  const config = parseConfig(type, req.body.config);

  const activity = await Activity.create({
    courseId: req.course._id,
    type,
    title,
    description,
    config,
    status: status ?? 'open',
    phase: getPlugin(type).kind === 'workflow' ? 'submit' : undefined,
    createdBy: req.user.id,
  });
  res.status(201).json({ activity });
});

export const listActivities = asyncHandler(async (req, res) => {
  const { type, status } = req.validatedQuery;
  const filter = { courseId: req.course._id };
  if (type) filter.type = type;
  if (status) filter.status = status;
  // Students never see drafts.
  if (req.membership?.role === 'student') filter.status = { $ne: 'draft' };

  const items = await Activity.find(filter).sort({ createdAt: -1 }).lean();
  res.json({ items });
});

export const getActivity = asyncHandler(async (req, res) => {
  res.json({ activity: req.activity });
});

export const updateActivity = asyncHandler(async (req, res) => {
  const patch = { ...req.body };
  if (patch.config !== undefined) patch.config = parseConfig(req.activity.type, patch.config);
  // Merge commitment settings so a partial toggle doesn't wipe the other fields.
  if (patch.commitments !== undefined) {
    const current = req.activity.commitments?.toObject?.() ?? req.activity.commitments ?? {};
    patch.commitments = { ...current, ...patch.commitments };
  }
  const activity = await Activity.findByIdAndUpdate(req.activity._id, { $set: patch }, { new: true, runValidators: true });
  res.json({ activity });
});

export const ingestActivity = asyncHandler(async (req, res) => {
  const plugin = getPlugin(req.activity.type);
  if (!plugin.ingest) throw ApiError.badRequest(`'${plugin.name}' is a workflow activity and has no import`);
  const mode = req.body?.mode ?? req.query.mode ?? (req.file ? 'csv' : 'manual');
  if (!plugin.ingestModes.includes(mode)) throw ApiError.badRequest(`Unsupported ingest mode: ${mode}`);

  const summary = await plugin.ingest({ activity: req.activity, mode, body: req.body, file: req.file, actorId: req.user.id });
  // Meeting an activity may fulfil pledged commitments — evaluate + pay them now.
  const commitments = await evaluateCommitments(req.activity, req.user.id);
  res.json({ ...summary, commitments });
});

export const activityResults = asyncHandler(async (req, res) => {
  const plugin = getPlugin(req.activity.type);
  const items = plugin.results ? await plugin.results(req.activity) : [];
  res.json({ items });
});

// Student-scoped results: returns only the current student's row.
export const myActivityResults = asyncHandler(async (req, res) => {
  const plugin = getPlugin(req.activity.type);
  if (!plugin.results) return res.json({ items: [] });
  const all = await plugin.results(req.activity);
  const items = all.filter((r) => r.userId?.toString() === req.user.id);
  res.json({ items });
});
