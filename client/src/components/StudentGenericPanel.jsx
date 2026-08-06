import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Student-facing generic activity: a checklist of items. Toggling items updates the
// server; the SP award fires once when the count reaches the configured minimum.
export default function StudentGenericPanel({ courseId, activity }) {
  const aid = activity.id ?? activity._id;
  const cfg = activity.config ?? {};
  const items = cfg.items ?? [];
  const minimum = cfg.minimum ?? items.length;
  const sp = cfg.spOnCompletion ?? 5;

  const [completion, setCompletion] = useState(null);
  const [done, setDone] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);

  const load = () =>
    api(`/courses/${courseId}/activities/${aid}/generic/mine`)
      .then((d) => {
        setCompletion(d.completion);
        setDone(new Set(d.completion?.completed ?? []));
      })
      .catch(() => setCompletion({ completed: [], awarded: false, awardedSp: 0 }));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aid]);

  const toggle = (i) =>
    setDone((prev) => {
      const n = new Set(prev);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await api(`/courses/${courseId}/activities/${aid}/generic/submit`, {
        method: 'POST',
        body: { completed: [...done].sort((a, b) => a - b) },
      });
      setMsg(r.awarded ? `+${r.awardedSp} SP — you reached the minimum!` : r.alreadyAwarded ? 'Minimum already reached — no extra SP.' : `${r.itemCount}/${r.minimum} done. Keep going!`);
      await load();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  if (!completion) return <p className="text-sm text-slate-400 mt-2">Loading…</p>;

  const awarded = !!completion.awarded;
  const count = done.size;
  const locked = activity.status === 'closed';

  return (
    <div className="mt-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
          {count}/{minimum} items · +{sp} SP at minimum
        </span>
        {awarded && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            completed · +{completion.awardedSp} SP
          </span>
        )}
      </div>

      {locked && !awarded && <p className="text-sm text-slate-500">This activity is closed.</p>}

      <form onSubmit={save} className="space-y-2">
        {items.map((it, i) => (
          <label key={i} className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={done.has(i)}
              onChange={() => !locked && toggle(i)}
              disabled={locked}
              className="accent-violet-600"
            />
            <span className={done.has(i) ? 'text-emerald-600 dark:text-emerald-400' : ''}>{it}</span>
          </label>
        ))}
        <div className="flex items-center gap-3 pt-1">
          <button disabled={busy || locked} className="rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-sm px-4 py-2">
            {busy ? 'Saving…' : 'Save progress'}
          </button>
          {msg && <span className="text-xs text-emerald-600 dark:text-emerald-400">{msg}</span>}
          {err && <span className="text-xs text-rose-500">{err}</span>}
        </div>
      </form>
    </div>
  );
}
