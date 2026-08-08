import 'dotenv/config';
import { z } from 'zod';

// Single, validated source of truth for configuration. Fails fast on boot if the
// environment is misconfigured, so no downstream code has to defensively re-check.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGO_URI: z.string().min(1),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),

  JWT_ACCESS_SECRET: z.string().min(8),
  JWT_REFRESH_SECRET: z.string().min(8),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),

  SEED_ADMIN_EMAIL: z.string().email().default('admin@spengine.local'),
  SEED_ADMIN_PASSWORD: z.string().min(8).default('admin12345'),

  // LTI 1.3 (Phase A — SSO / launch). The tool signs `client_assertion` JWTs with its own
  // RS256 key (generated on first boot, persisted in the DB) and verifies platform id_tokens
  // against the LMS's JWKS.
  LTI_TOOL_BASE_URL: z.string().url().default('http://localhost:4000'),
  LTI_LAUNCH_PATH: z.string().default('/api/lti/launch'),
  LTI_DEPLOYMENT_ID: z.string().default('dev-deployment-1'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('✖ Invalid environment configuration:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
