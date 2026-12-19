import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Read-only per-student results for a connector-synced activity. Columns adapt to the source:
// Spandan → points + correctness %, Vibe → completion %, FAQ → posts + answers + SP.
export default function ConnectorResultsPanel({ courseId, activity }) {
  const aid = activity.id ?? activity._id;
  const isVibe = activity.type === 'vibeCourse';
  const isFaq = activity.type === 'faq';
  const [rows, setRows] = useState(null);
  useEffect(() => {
    api(`/courses/${courseId}/activities/${aid}/results`).then((d) => setRows(d.items)).catch(() => setRows([]));
  }, [courseId, aid]);

  const colCount = isFaq ? 5 : isVibe ? 3 : 4;

  if (!rows) return <p className="mt-2 text-sm muted">Loading…</p>;
  return (
    <div className="mt-2 rounded-lg border border-[var(--line)] overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-[var(--bg)] muted">
          <tr>
            <th className="text-left px-3 py-1.5 font-medium">Student</th>
            {isFaq ? (
              <>
                <th className="text-right px-3 py-1.5 font-medium">Posts</th>
                <th className="text-right px-3 py-1.5 font-medium">Answers</th>
                <th className="text-right px-3 py-1.5 font-medium">Accepted</th>
              </>
            ) : isVibe ? (
              <th className="text-right px-3 py-1.5 font-medium">Completion %</th>
            ) : (
              <>
                <th className="text-right px-3 py-1.5 font-medium">Points</th>
                <th className="text-right px-3 py-1.5 font-medium">Correct %</th>
              </>
            )}
            <th className="text-right px-3 py-1.5 font-medium">SP</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.userId} className="border-t border-[var(--line)]">
              <td className="px-3 py-1.5">{r.u.name}</td>
              {isFaq ? (
                <>
                  <td className="px-3 py-1.5 text-right tabular-nums">{r.postsCount}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{r.answersCount}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{r.acceptedAnswers}</td>
                </>
              ) : isVibe ? (
                <td className="px-3 py-1.5 text-right tabular-nums">{r.completionPct}%</td>
              ) : (
                <>
                  <td className="px-3 py-1.5 text-right tabular-nums">{r.pointsEarned}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{r.correctnessPct}%</td>
                </>
              )}
              <td className="px-3 py-1.5 text-right tabular-nums font-medium">{r.awardedSp}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={colCount} className="px-3 py-2 muted">No results.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
