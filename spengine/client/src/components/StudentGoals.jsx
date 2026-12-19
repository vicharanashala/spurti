import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

const TYPE_LABEL = { reachSp: 'Reach SP', completeActivities: 'Complete activities' };
const STATUS_STYLE = {
  active: 'bg-[var(--primary)]/15 text-[var(--primary)]',
  achieved: 'bg-[var(--green)]/20 text-success',
  abandoned: 'bg-[var(--line)] muted',
};

export default function StudentGoals({ courseId }) {
  const [goals, setGoals] = useState(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ type: 'reachSp', title: '', target: '', deadline: '' });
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
        body: { type: form.type, title: form.title.trim(), target: Number(form.target), ...(form.deadline ? { deadline: form.deadline } : {}) },
      });
      setForm({ type: 'reachSp', title: '', target: '', deadline: '' });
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
    <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">My goals</h2>
        <button onClick={() => setOpen((v) => !v)} className="secondary btn-sm">
          {open ? 'Cancel' : '+ Set a goal'}
        </button>
      </div>

      {open && (
        <form onSubmit={create} className="mt-3 flex flex-wrap gap-2 items-center">
          <select
            value={form.type}
            onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
            className="rounded-lg px-2 py-2 text-sm"
          >
            <option value="reachSp">Reach SP</option>
            <option value="completeActivities">Complete activities</option>
          </select>
          <input
            required
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="Goal title"
            className="flex-1 min-w-40 rounded-lg px-3 py-2 text-sm"
          />
          <input
            type="number"
            min="1"
            required
            value={form.target}
            onChange={(e) => setForm((f) => ({ ...f, target: e.target.value }))}
            placeholder="target"
            className="w-24 rounded-lg px-2 py-2 text-sm"
          />
          <input
            type="date"
            value={form.deadline}
            onChange={(e) => setForm((f) => ({ ...f, deadline: e.target.value }))}
            placeholder="deadline (optional)"
            className="w-36 rounded-lg px-2 py-2 text-sm"
            title="Deadline (optional)"
          />
          <button className="primary btn-sm">Set</button>
        </form>
      )}
      {err && <p className="text-sm text-error mt-2">{err}</p>}

      {!goals && <p className="text-sm muted mt-3">Loading…</p>}
      {goals?.length === 0 && <p className="text-sm muted mt-3">No goals yet — set one to earn a bonus when you hit it.</p>}

      <div className="mt-3 space-y-3">
        {goals?.map((g) => {
          const pct = Math.max(0, Math.min(100, (g.progress / g.target) * 100));
          return (
            <div key={g._id ?? g.id} className="text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{g.title}</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 muted">{TYPE_LABEL[g.type]}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_STYLE[g.status]}`}>{g.status}</span>
                  {g.deadline && <span className="text-xs text-slate-400 muted">due {new Date(g.deadline).toLocaleDateString()}</span>}
                  {g.status === 'active' && (
                    <button onClick={() => abandon(g._id ?? g.id)} className="text-xs text-error hover:underline">
                      drop
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <div className="flex-1 h-2 rounded-full bg-[var(--bg)] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${g.status === 'achieved' ? 'text-success' : 'bg-[var(--primary)]'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="text-xs text-slate-400 muted tabular-nums w-16 text-right">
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
