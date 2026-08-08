import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { LtiPlatform } from '../models/LtiPlatform.js';

// Admin/teacher CRUD for LTI platforms. The platform's auth/token/jwks URLs come from
// the LMS admin's "tool configuration" export. We never store the platform's private key
// (we don't have it — they sign id_tokens with it).
export const listPlatforms = asyncHandler(async (_req, res) => {
  const items = await LtiPlatform.find({ isActive: true })
    .select('-cachedKeys')
    .sort({ createdAt: -1 })
    .lean();
  res.json({ items });
});

export const createPlatform = asyncHandler(async (req, res) => {
  const { name, issuer, clientId, authEndpoint, tokenEndpoint, jwksUrl, deploymentIds = [] } = req.body ?? {};
  if (!name || !issuer || !clientId || !authEndpoint || !tokenEndpoint || !jwksUrl) {
    throw ApiError.badRequest('Missing required fields: name, issuer, clientId, authEndpoint, tokenEndpoint, jwksUrl');
  }

  const platform = await LtiPlatform.findOneAndUpdate(
    { issuer, clientId },
    { $set: { name, authEndpoint, tokenEndpoint, jwksUrl, deploymentIds, isActive: true }, $setOnInsert: { createdBy: req.user.id } },
    { upsert: true, new: true }
  );
  res.status(201).json({ platform });
});

export const updatePlatform = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const patch = { ...req.body };
  delete patch._id;
  delete patch.cachedKeys;
  const platform = await LtiPlatform.findByIdAndUpdate(id, { $set: patch }, { new: true });
  if (!platform) throw ApiError.notFound('Platform not found');
  res.json({ platform });
});

export const deletePlatform = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await LtiPlatform.updateOne({ _id: id }, { $set: { isActive: false } });
  res.json({ ok: true });
});

// Tool registration manifest. LMS admins paste this into their tool config.
export const registrationConfig = asyncHandler(async (_req, res) => {
  const { env } = await import('../config/env.js');
  const { getJwks } = await import('../models/LtiToolKey.js');
  const jwks = await getJwks();
  res.json({
    title: 'SPEngine',
    description: 'A per-course Spurti-Points reward engine (LTI 1.3 tool).',
    target_link_uri: `${env.LTI_TOOL_BASE_URL}${env.LTI_LAUNCH_PATH}`,
    oidc_initiation_url: `${env.LTI_TOOL_BASE_URL}/api/lti/login`,
    public_jwks_url: `${env.LTI_TOOL_BASE_URL}/api/lti/.well-known/jwks`,
    custom_parameters: {},
    scopes: ['openid'],
    extensions: [
      {
        platform: 'canvas.instructure.com',
        settings: {
          placements: [{ type: 'course_navigation', text: 'SPEngine' }],
        },
      },
    ],
    tool_jwks: jwks,
  });
});
