import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Student-facing read-only results for any scored activity. Fetches /results/me
// which returns only the current student's row.
export default function StudentConnectorResults({ courseId, activity }) {
  const aid = activity.id ?? activity._id;
  const type = activity.type;
  const [row, setRow] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    api(`/courses/${courseId}/activities/${aid}/results/me`)
      .then((d) => setRow(d.items?.[0] ?? null))
      .catch((e) => setErr(e.message));
  }, [courseId, aid]);

  if (err) return <p className="mt-2 text-sm text-error">{err}</p>;
  if (row === null) return <p className="mt-2 text-sm muted">Loading your results…</p>;
  if (!row) return <p className="mt-2 text-sm muted">No results recorded yet. Sync pending or your name wasn't matched.</p>;

  return (
    <div className="mt-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3 text-sm">
      {type === 'faq' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Stat label="Posts" value={row.postsCount} />
          <Stat label="Answers" value={row.answersCount} />
          <Stat label="Accepted" value={row.acceptedAnswers} />
          <Stat label="SP earned" value={row.awardedSp} highlight />
        </div>
      )}
      {type === 'vibeCourse' && (
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Completion" value={`${row.completionPct}%`} />
          <Stat label="SP earned" value={row.awardedSp} highlight />
        </div>
      )}
      {type === 'spandanPoll' && (
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Points" value={row.pointsEarned} />
          <Stat label="Correctness" value={`${row.correctnessPct}%`} />
          <Stat label="SP earned" value={row.awardedSp} highlight />
        </div>
      )}
      {type === 'attendance' && (
        <div className="grid grid-cols-3 gap-3">
          <Stat label={row.present ? 'Present' : 'Absent'} value={row.present ? '✓' : '✗'} />
          <Stat label="Minutes" value={row.minutes} />
          <Stat label="SP earned" value={row.awardedSp} highlight />
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, highlight }) {
  return (
    <div className="text-center">
      <p className={`text-lg font-bold ${highlight ? 'text-primary' : ''}`}>{value}</p>
      <p className="text-xs muted">{label}</p>
    </div>
  );
}
