import { Activity } from '../models/Activity.js';
import { Course } from '../models/Course.js';
import { MODULE_KEYS } from '../config/modules.js';
import { registryKeys } from '../plugins/registry.js';

// Runs once at server startup (after DB connect) to reconcile stored data against the
// current plugin + module catalogs. Kept idempotent and cheap — it's a no-op on an
// already-consistent database.
//
// Orphaned activities: if a plugin is removed from the registry (e.g. `peerReview` was
// dropped), its existing Activity documents have no handler. They list fine (they carry a
// `type`), but every action (ingest / results / config / integration) 400s with "Unknown
// activity type". We mark them `closed` so they sink out of the teacher's active view and
// can't be acted on, instead of silently erroring on every request.
//
// Stale module keys: courses may still hold `enabledModules` entries (e.g. `peerReview`,
// `rewards`) that no longer exist in the catalog. We prune them so course settings don't
// reference modules the UI can't render.
export async function runDataMigrations(log = console.log) {
  const validTypes = registryKeys();

  // 1) Close activities whose plugin type is no longer registered.
  const closed = await Activity.updateMany(
    { type: { $nin: validTypes }, status: { $ne: 'closed' } },
    { $set: { status: 'closed' } }
  );

  // 2) Prune stale module keys (not in the current catalog) from every course. Uses an
  //    aggregation pipeline update to filter each course's own array in place.
  const pruned = await Course.updateMany(
    { enabledModules: { $exists: true, $nin: [[], null] } },
    [{ $set: { enabledModules: { $filter: { input: { $ifNull: ['$enabledModules', []] }, as: 'm', cond: { $in: ['$$m', MODULE_KEYS] } } } } }]
  );

  if (closed.modifiedCount || pruned.modifiedCount) {
    log(`[migrations] closed ${closed.modifiedCount} orphaned activities; pruned ${pruned.modifiedCount} course module lists`);
  }
}
