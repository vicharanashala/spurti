import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Teacher view of a checklist activity: the configured items plus each student's progress.
export default function TeacherChecklistPanel({ courseId, activity }) {
  const aid = activity.id ?? activity._id;
  const items = activity.config?.items ?? [];
  const required = activity.config?.minRequired ?? 1;
  const [results, setResults] = useState(null);

  useEffect(() => {
    api(`/courses/${courseId}/activities/${aid}/results`)
      .then((d) => setResults(d.items))
      .catch(() => setResults([]));
  }, [courseId, aid]);

  return (
    <div className="mt-2 space-y-3 text-sm">
      <p className="text-slate-500">
        {items.length} items · complete {required}+ to earn {activity.config?.sp} SP. Students tick items off themselves.
      </p>
      <ol className="list-decimal list-inside text-slate-500 dark:text-slate-400 space-y-0.5">
        {items.map((label, i) => (
          <li key={i}>{label}</li>
        ))}
      </ol>

      {!results && <p className="text-slate-400">Loading progress…</p>}
      {results?.length === 0 && <p className="text-slate-400">No student has started yet.</p>}
      {results?.length > 0 && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="text-left px-3 py-1.5 font-medium">Student</th>
                <th className="text-right px-3 py-1.5 font-medium">Completed</th>
                <th className="text-right px-3 py-1.5 font-medium">SP</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.userId} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-1.5">{r.u.name}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {r.completedCount}/{items.length}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums font-medium">{r.awardedSp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
