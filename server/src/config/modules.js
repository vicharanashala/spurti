// The module catalog a teacher chooses from when creating a course. Some are activity
// plugins, some connectors, some built-in features. `enabledModules` on a Course gates which
// sections appear. SP ledger + student dashboard are always on and not listed here.
export const MODULE_CATALOG = [
  { key: 'attendance', name: 'Attendance', category: 'activity', emoji: '🗓️', description: 'Session attendance via Zoom CSV or manual marking; banded SP.' },
  { key: 'peerReview', name: 'Peer Review', category: 'activity', emoji: '🔍', description: 'Students blind-review each other; outlier-rejected grading.' },
  { key: 'checklist', name: 'Checklist', category: 'activity', emoji: '✅', description: 'A list of questions/assignments; finishing the required number earns SP.' },
  { key: 'peerEndorsement', name: 'Peer Endorsement Chain', category: 'activity', emoji: '🤝', description: 'Teach-to-learn: holders endorse peers into a topic after checking them; flat SP per valid endorsement.' },
  { key: 'spandan', name: 'Spandan Polls', category: 'connector', emoji: '📊', description: 'Sync poll sessions from the Spandan API; SP by correctness.' },
  { key: 'vibe', name: 'Vibe Courses', category: 'connector', emoji: '🎬', description: 'Sync video-course completion from Vibe; SP by completion %.' },
  { key: 'leaderboards', name: 'Leaderboards & Leagues', category: 'feature', emoji: '🏆', description: 'Weekly reset boards, a 5-tier league ladder, monthly seasons.' },
  { key: 'rewards', name: 'Rewards Store', category: 'feature', emoji: '🎁', description: 'Let students spend SP on rewards you configure.' },
  { key: 'goals', name: 'Goals & Commitments', category: 'feature', emoji: '🎯', description: 'Student-set goals + teacher-enabled activity commitments.' },
];

export const MODULE_KEYS = MODULE_CATALOG.map((m) => m.key);

// Sensible starter set; the teacher tweaks it at creation and in course settings.
export const DEFAULT_ENABLED = ['attendance', 'leaderboards', 'goals', 'rewards'];
