import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

const TRIGGER_OPTIONS = [
  { value: 'sp', label: 'Total SP earned' },
  { value: 'activities', label: 'Activities completed' },
  { value: 'goals', label: 'Goals achieved' },
  { value: 'level', label: 'Level reached' },
];

const STATUS_STYLE = {
  active: 'bg-[var(--primary)]/15 text-[var(--primary)]',
  inactive: 'bg-[var(--line)] muted',
};

export default function TeacherMilestones({ courseId }) {
  const [milestones, setMilestones] = useState(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', icon: '🏆', triggerType: 'sp', triggerValue: '' });
  const [err, setErr] = useState(null);

  const load = useCallback(() => {
    api(`/courses/${courseId}/milestones`).then((d) => setMilestones(d.items)).catch(() => setMilestones([]));
  }, [courseId]);
  useEffect(load, [load]);

  const create = async (e) => {
    e.preventDefault();
    setErr(null);
    try {
      await api(`/courses/${courseId}/milestones`, {
        method: 'POST',
        body: {
          title: form.title.trim(),
          description: form.description.trim(),
          icon: form.icon || '🏆',
          triggerType: form.triggerType,
          triggerValue: Number(form.triggerValue),
        },
      });
      setForm({ title: '', description: '', icon: '🏆', triggerType: 'sp', triggerValue: '' });
      setOpen(false);
      load();
    } catch (e2) {
      setErr(e2.message);
    }
  };

  const toggle = async (id, active) => {
    await api(`/courses/${courseId}/milestones/${id}`, { method: 'PATCH', body: { active: !active } }).catch(() => {});
    load();
  };

  const remove = async (id) => {
    await api(`/courses/${courseId}/milestones/${id}`, { method: 'DELETE' }).catch(() => {});
    load();
  };

  return (
    <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Course Milestones</h2>
        <button onClick={() => setOpen((v) => !v)} className="secondary btn-sm">
          {open ? 'Cancel' : '+ Add milestone'}
        </button>
      </div>
      <p className="text-xs muted mt-1">Set achievement thresholds students earn automatically when they cross them.</p>

      {open && (
        <form onSubmit={create} className="mt-3 flex flex-wrap gap-2 items-end">
          <input
            required
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="e.g. Finish Vibe course A"
            className="flex-1 min-w-48 rounded-lg px-3 py-2 text-sm"
          />
          <input
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Description (optional)"
            className="flex-1 min-w-40 rounded-lg px-3 py-2 text-sm"
          />
          <select
            value={form.triggerType}
            onChange={(e) => setForm((f) => ({ ...f, triggerType: e.target.value }))}
            className="rounded-lg px-2 py-2 text-sm"
          >
            {TRIGGER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <input
            type="number"
            min="1"
            required
            value={form.triggerValue}
            onChange={(e) => setForm((f) => ({ ...f, triggerValue: e.target.value }))}
            placeholder="Target"
            className="w-24 rounded-lg px-2 py-2 text-sm"
          />
          <button className="primary btn-sm">Create</button>
        </form>
      )}
      {err && <p className="text-sm text-error mt-2">{err}</p>}

      {!milestones && <p className="text-sm muted mt-3">Loading…</p>}
      {milestones?.length === 0 && <p className="text-sm muted mt-3">No milestones yet — create one to set a course goal.</p>}

      <div className="mt-3 space-y-2">
        {milestones?.map((m) => (
          <div key={m._id} className="flex items-center justify-between gap-2 text-sm">
            <div className="flex items-center gap-2 min-w-0">
              <span>{m.icon}</span>
              <span className="font-medium truncate">{m.title}</span>
              {m.description && <span className="text-xs muted truncate hidden sm:inline">— {m.description}</span>}
              <span className="text-xs muted">{TRIGGER_OPTIONS.find((o) => o.value === m.triggerType)?.label} ≥ {m.triggerValue}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_STYLE[m.active ? 'active' : 'inactive']}`}>
                {m.active ? 'active' : 'paused'}
              </span>
              <button onClick={() => toggle(m._id, m.active)} className="text-xs muted hover:underline">
                {m.active ? 'pause' : 'enable'}
              </button>
              <button onClick={() => remove(m._id)} className="text-xs text-error hover:underline">delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
