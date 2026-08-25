import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

// A student's own checklist: tick items off, save, earn SP once the minimum is reached.
export default function StudentChecklistPanel({ courseId, activity }) {
  const aid = activity.id ?? activity._id;
  const items = activity.config?.items ?? [];
  const required = activity.config?.minRequired ?? 1;
  const sp = activity.config?.sp ?? 0;

  const [checked, setChecked] = useState(null); // Set of indexes
  const [awardedSp, setAwardedSp] = useState(0);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api(`/courses/${courseId}/activities/${aid}/checklist/mine`)
      .then((d) => {
        setChecked(new Set(d.completed));
        setAwardedSp(d.awardedSp);
      })
      .catch((e) => {
        setChecked(new Set());
        setErr(e.message);
      });
  }, [courseId, aid]);
  useEffect(load, [load]);

  const toggle = (i) =>
    setChecked((prev) => {
      const n = new Set(prev);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });

  const save = async () => {
    setErr(null);
    setMsg(null);
    setBusy(true);
    try {
      const r = await api(`/courses/${courseId}/activities/${aid}/checklist`, {
        method: 'POST',
        body: { completed: [...checked] },
      });
      setAwardedSp(r.awardedSp);
      setMsg(
        r.spAwarded > 0
          ? `+${r.spAwarded} SP earned · ${r.completedCount}/${r.total} done`
          : `Saved · ${r.completedCount}/${r.total} done${r.completedCount < r.required ? ` · ${r.required - r.completedCount} more for SP` : ''}`
      );
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!checked) return <p className="mt-2 text-sm text-slate-400">Loading…</p>;

  return (
    <div className="mt-2 space-y-2 text-sm">
      <p className="text-slate-500">
        Complete at least {required} of {items.length} to earn {sp} SP.
        {awardedSp > 0 && <span className="text-emerald-600 dark:text-emerald-400"> · {awardedSp} SP earned</span>}
      </p>
      <div className="grid sm:grid-cols-2 gap-1">
        {items.map((label, i) => (
          <label key={i} className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={checked.has(i)} onChange={() => toggle(i)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button
          onClick={save}
          disabled={busy}
          className="rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs px-3 py-1.5 disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Save progress'}
        </button>
        <span className="text-xs text-slate-400">
          {checked.size}/{items.length} ticked
        </span>
        {msg && <span className="text-xs text-emerald-600 dark:text-emerald-400">{msg}</span>}
        {err && <span className="text-xs text-rose-500">{err}</span>}
      </div>
    </div>
  );
}
