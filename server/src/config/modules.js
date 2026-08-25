// The module catalog a teacher chooses from when creating a course. Some are activity
// plugins, some connectors, some built-in features. `enabledModules` on a Course gates which
// sections appear. SP ledger + student dashboard are always on and not listed here.
// Metadata per module: name, category, emoji, description, status (available | coming-soon),
// needsConnector (true when the module reads from an external platform/API).
export const MODULE_CATALOG = [
  { key: 'attendance', name: 'Attendance', category: 'activity', emoji: '🗓️', status: 'available', needsConnector: false, description: 'Session attendance via Zoom CSV or manual marking; banded SP.' },
  { key: 'exitTicket', name: 'Exit Tickets', category: 'activity', emoji: '🎟️', status: 'available', needsConnector: false, description: 'Students fill a short ticket to close a session; completing it earns SP.' },
  { key: 'generic', name: 'Generic Activity', category: 'activity', emoji: '📋', status: 'available', needsConnector: false, description: 'A checklist of questions/assignments; finishing the minimum earns SP.' },
  { key: 'checklist', name: 'Checklist', category: 'activity', emoji: '✅', status: 'available', needsConnector: false, description: 'A list of questions/assignments; finishing the required number earns SP.' },
  { key: 'peerEndorsement', name: 'Peer Endorsement Chain', category: 'activity', emoji: '🤝', status: 'available', needsConnector: false, description: 'Teach-to-learn: holders endorse peers into a topic after checking them; flat SP per valid endorsement.' },
  { key: 'spandan', name: 'Spandan Polls', category: 'connector', emoji: '📊', status: 'available', needsConnector: true, description: 'Sync poll sessions from the Spandan API; SP by correctness.' },
  { key: 'vibe', name: 'Vibe Courses', category: 'connector', emoji: '🎬', status: 'available', needsConnector: true, description: 'Sync video-course completion from Vibe; SP by completion %.' },
  { key: 'leaderboards', name: 'Leaderboards & Leagues', category: 'feature', emoji: '🏆', status: 'available', needsConnector: false, description: 'Weekly reset boards, a 5-tier league ladder, monthly seasons.' },
  { key: 'rewards', name: 'Rewards Store', category: 'feature', emoji: '🎁', status: 'available', needsConnector: false, description: 'Let students spend SP on rewards you configure.' },
  { key: 'goals', name: 'Goals & Commitments', category: 'feature', emoji: '🎯', status: 'available', needsConnector: false, description: 'Student-set goals + teacher-enabled activity commitments.' },
  // Planned modules — visible in the bucket as "coming soon" (not selectable).
  { key: 'projectPhases', name: 'Project Phases', category: 'activity', emoji: '🧩', status: 'coming-soon', needsConnector: false, description: 'A workflow activity that runs submit → review → finalize phases (coming soon).' },
  { key: 'lti', name: 'LTI 1.3 (LMS)', category: 'integration', emoji: '🔗', status: 'coming-soon', needsConnector: true, description: 'Sign in from your LMS with roster sync and grade passback (coming soon).' },
];

export const MODULE_KEYS = MODULE_CATALOG.map((m) => m.key);

// Sensible starter set; the teacher tweaks it at creation and in course settings.
export const DEFAULT_ENABLED = ['attendance', 'exitTicket', 'generic', 'leaderboards', 'goals', 'rewards'];
