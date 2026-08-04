import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

const TYPE_LABEL = { reachSp: 'Reach SP', completeActivities: 'Complete activities' };
const STATUS_STYLE = {
  active: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  achieved: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  abandoned: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
};

export default function StudentGoals({ courseId }) {
  const [goals, setGoals] = useState(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ type: 'reachSp', title: '', target: '' });
  const [err, setErr] = useState(null);

  const load = useCallback(() => {
    // GET evaluates + pays achieved goals server-side, so this also refreshes SP.
    api(`/courses/${courseId}/goals`).then((d) => setGoals(d.items)).catch(() => setGoals([]));
  }, [courseId]);
  useEffect(load, [load]);

  const create = async (e) => {
    e.preventDefault();
    setErr(null);
    try {
      await api(`/courses/${courseId}/goals`, {
        method: 'POST',
        body: { type: form.type, title: form.title.trim(), target: Number(form.target) },
      });
      setForm({ type: 'reachSp', title: '', target: '' });
      setOpen(false);
      load();
    } catch (e2) {
      setErr(e2.message);
    }
  };

  const abandon = async (id) => {
    await api(`/courses/${courseId}/goals/${id}`, { method: 'DELETE' }).catch(() => {});
    load();
  };

  return (
    <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">My goals</h2>
        <button onClick={() => setOpen((v) => !v)} className="text-sm text-violet-600 dark:text-violet-400 hover:underline">
          {open ? 'cancel' : '+ set a goal'}
        </button>
      </div>

      {open && (
        <form onSubmit={create} className="mt-3 flex flex-wrap gap-2 items-center">
          <select
            value={form.type}
            onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 py-2 text-sm"
          >
            <option value="reachSp">Reach SP</option>
            <option value="completeActivities">Complete activities</option>
          </select>
          <input
            required
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="Goal title"
            className="flex-1 min-w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm"
          />
          <input
            type="number"
            min="1"
            required
            value={form.target}
            onChange={(e) => setForm((f) => ({ ...f, target: e.target.value }))}
            placeholder="target"
            className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 py-2 text-sm"
          />
          <button className="rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm px-4 py-2">Set</button>
        </form>
      )}
      {err && <p className="text-sm text-rose-500 mt-2">{err}</p>}

      {!goals && <p className="text-sm text-slate-400 mt-3">Loading…</p>}
      {goals?.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400 mt-3">No goals yet — set one to earn a bonus when you hit it.</p>}

      <div className="mt-3 space-y-3">
        {goals?.map((g) => {
          const pct = Math.max(0, Math.min(100, (g.progress / g.target) * 100));
          return (
            <div key={g._id ?? g.id} className="text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{g.title}</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">{TYPE_LABEL[g.type]}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_STYLE[g.status]}`}>{g.status}</span>
                  {g.status === 'active' && (
                    <button onClick={() => abandon(g._id ?? g.id)} className="text-xs text-rose-500 hover:underline">
                      drop
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${g.status === 'achieved' ? 'bg-emerald-500' : 'bg-violet-500'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="text-xs text-slate-400 tabular-nums w-16 text-right">
                  {g.progress}/{g.target}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
