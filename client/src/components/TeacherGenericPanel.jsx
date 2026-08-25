import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Teacher view of a generic activity: config summary + per-student progress table.
export default function TeacherGenericPanel({ courseId, activity, onChange }) {
  const aid = activity.id ?? activity._id;
  const cfg = activity.config ?? {};
  const items = cfg.items ?? [];
  const minimum = cfg.minimum ?? items.length;
  const [results, setResults] = useState(null);

  useEffect(() => {
    api(`/courses/${courseId}/activities/${aid}/results`)
      .then((d) => setResults(d.items))
      .catch(() => setResults([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aid]);

  return (
    <div className="mt-2 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          {items.length} item{items.length === 1 ? '' : 's'} · minimum {minimum}
        </span>
        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          +{cfg.spOnCompletion ?? 5} SP on completion
        </span>
      </div>

      {!results ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : results.length === 0 ? (
        <p className="text-sm text-slate-500">No progress yet. Students work through the checklist in-app.</p>
      ) : (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="text-left px-3 py-1.5 font-medium">Student</th>
                <th className="text-left px-3 py-1.5 font-medium">Completed</th>
                <th className="text-right px-3 py-1.5 font-medium">SP</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.userId} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-1.5 whitespace-nowrap">{r.u?.name}</td>
                  <td className="px-3 py-1.5 text-slate-500">
                    {r.itemCount}/{minimum}
                    <span className="text-xs text-slate-400"> · {r.awarded ? 'awarded' : 'in progress'}</span>
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums font-medium text-emerald-600 dark:text-emerald-400">{r.awardedSp || 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
