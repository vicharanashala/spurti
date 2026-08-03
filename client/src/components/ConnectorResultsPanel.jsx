import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Read-only per-student results for a connector-synced activity. Columns adapt to the source:
// Spandan → points + correctness %, Vibe → completion %.
export default function ConnectorResultsPanel({ courseId, activity }) {
  const aid = activity.id ?? activity._id;
  const isVibe = activity.type === 'vibeCourse';
  const [rows, setRows] = useState(null);
  useEffect(() => {
    api(`/courses/${courseId}/activities/${aid}/results`).then((d) => setRows(d.items)).catch(() => setRows([]));
  }, [courseId, aid]);

  if (!rows) return <p className="mt-2 text-sm text-slate-400">Loading…</p>;
  return (
    <div className="mt-2 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
          <tr>
            <th className="text-left px-3 py-1.5 font-medium">Student</th>
            {isVibe ? (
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
            <tr key={r.userId} className="border-t border-slate-100 dark:border-slate-800">
              <td className="px-3 py-1.5">{r.u.name}</td>
              {isVibe ? (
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
          {rows.length === 0 && <tr><td colSpan={isVibe ? 3 : 4} className="px-3 py-2 text-slate-400">No results.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
