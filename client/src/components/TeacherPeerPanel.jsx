import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

const PHASE_STYLE = {
  submit: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  review: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  finalized: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
};

export default function TeacherPeerPanel({ courseId, activity, onChange }) {
  const aid = activity.id ?? activity._id;
  const [ov, setOv] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api(`/courses/${courseId}/activities/${aid}/peer/overview`).then(setOv).catch(() => setOv({ submissions: [] }));
  }, [courseId, aid]);
  useEffect(load, [load]);

  const run = async (action) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api(`/courses/${courseId}/activities/${aid}/peer/${action}`, { method: 'POST' });
      setMsg(
        action === 'assign'
          ? `${r.assignments} assignments (${r.reviewersPerSubmission}/submission)`
          : `finalized · ${r.rejectedReviews} outlier grade(s) rejected · ${r.totalSp} SP awarded`
      );
      load();
      onChange?.();
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const phase = ov?.phase ?? activity.phase;

  return (
    <div className="mt-2 space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className={`text-xs px-2 py-0.5 rounded-full ${PHASE_STYLE[phase] ?? ''}`}>phase: {phase}</span>
        {phase === 'submit' && (
          <button onClick={() => run('assign')} disabled={busy} className="rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs px-3 py-1.5 disabled:opacity-60">
            Assign reviewers
          </button>
        )}
        {phase === 'review' && (
          <button onClick={() => run('finalize')} disabled={busy} className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs px-3 py-1.5 disabled:opacity-60">
            Finalize &amp; award
          </button>
        )}
        {msg && <span className="text-xs text-slate-400">{msg}</span>}
      </div>

      {ov?.submissions?.length > 0 && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="text-left px-3 py-1.5 font-medium">Author</th>
                <th className="text-right px-3 py-1.5 font-medium">Reviews</th>
                <th className="text-right px-3 py-1.5 font-medium">★ avg</th>
                <th className="text-right px-3 py-1.5 font-medium">SP</th>
              </tr>
            </thead>
            <tbody>
              {ov.submissions.map((s) => (
                <tr key={s.userId} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-1.5">{s.u.name}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{s.graded}/{s.assigned}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{s.finalStars ?? '—'}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums font-medium">{s.awardedSp || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
