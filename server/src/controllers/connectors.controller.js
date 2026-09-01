import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { Connector } from '../models/Connector.js';
import { syncSpandan } from '../services/spandan.js';
import { syncVibe } from '../services/vibe.js';
import { syncFaq } from '../services/faq.js';

const SYNCERS = { spandan: syncSpandan, vibe: syncVibe, faq: syncFaq };
const SECRET_KEYS = ['researchKey', 'token', 'apiKey', 'apiToken'];

// Never return secrets; expose only whether they're set.
function mask(connector) {
  const config = { ...(connector.config ?? {}) };
  const secrets = {};
  for (const k of SECRET_KEYS) {
    if (config[k]) secrets[`has${k[0].toUpperCase()}${k.slice(1)}`] = true;
    delete config[k];
  }
  return {
    type: connector.type,
    enabled: connector.enabled,
    config: { ...config, ...secrets },
    lastSyncAt: connector.lastSyncAt,
    lastSyncSummary: connector.lastSyncSummary,
  };
}

async function loadOrInit(courseId, type) {
  let c = await Connector.findOne({ courseId, type });
  if (!c) c = new Connector({ courseId, type, enabled: false, config: {} });
  return c;
}

export const getConnector = asyncHandler(async (req, res) => {
  const c = await loadOrInit(req.course._id, req.params.type);
  res.json({ connector: mask(c) });
});

export const putConnector = asyncHandler(async (req, res) => {
  const c = await loadOrInit(req.course._id, req.params.type);
  if (req.body.enabled !== undefined) c.enabled = !!req.body.enabled;

  if (req.body.config) {
    const incoming = { ...req.body.config };
    // Preserve stored secrets when the client sends them blank/omitted.
    for (const k of SECRET_KEYS) if (!incoming[k]) delete incoming[k];
    c.config = { ...(c.config ?? {}), ...incoming };
  }
  await c.save();
  res.json({ connector: mask(c) });
});

export const syncConnector = asyncHandler(async (req, res) => {
  const type = req.params.type;
  const syncer = SYNCERS[type];
  if (!syncer) throw ApiError.badRequest(`No sync available for connector: ${type}`);

  const c = await loadOrInit(req.course._id, type);
  // Accept a pasted API-shaped payload for offline/testing; otherwise the syncer pulls live.
  // Each syncer reads the field it needs (spandan: sessions, vibe: courses).
  const result = await syncer({
    course: req.course,
    connector: c,
    sessionsPayload: Array.isArray(req.body?.sessions) ? req.body.sessions : undefined,
    payload: req.body,
    actorId: req.user.id,
  });
  res.json(result);
});
