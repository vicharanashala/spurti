import { ApiError } from '../utils/ApiError.js';
import attendancePlugin from './attendance/index.js';
import checklistPlugin from './checklist/index.js';
import peerEndorsementPlugin from './peerEndorsement/index.js';
import spandanPollPlugin from './spandanPoll/index.js';
import vibeCoursePlugin from './vibeCourse/index.js';
import exitTicketPlugin from './exitTicket/index.js';
import genericPlugin from './generic/index.js';
import faqPlugin from './faq/index.js';

// The plugin registry. Adding a new activity type = implement the plugin contract
// ({ type, name, description, kind, ingestModes, configSchema, ingest?, results? }) and
// register it here — the generic activity controller and routes need no changes.
const registry = new Map([
  [attendancePlugin.type, attendancePlugin],
  [checklistPlugin.type, checklistPlugin],
  [peerEndorsementPlugin.type, peerEndorsementPlugin],
  [spandanPollPlugin.type, spandanPollPlugin],
  [vibeCoursePlugin.type, vibeCoursePlugin],
  [exitTicketPlugin.type, exitTicketPlugin],
  [genericPlugin.type, genericPlugin],
  [faqPlugin.type, faqPlugin],
]);

export function getPlugin(type) {
  const plugin = registry.get(type);
  if (!plugin) throw ApiError.badRequest(`Unknown activity type: ${type}`);
  return plugin;
}

export const hasPlugin = (type) => registry.has(type);

// All registered plugin type keys — used by startup migrations to reconcile stored data.
export const registryKeys = () => [...registry.keys()];

// Public catalog for the teacher's "add activity" UI.
export function listPlugins() {
  return [...registry.values()].map((p) => ({
    type: p.type,
    name: p.name,
    description: p.description,
    kind: p.kind ?? 'datasource',
    ingestModes: p.ingestModes,
    defaultConfig: p.defaultConfig,
  }));
}
