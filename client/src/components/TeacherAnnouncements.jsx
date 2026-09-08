import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

export default function TeacherAnnouncements({ courseId, compact = false }) {
  const [items, setItems] = useState(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: '', body: '' });
  const [err, setErr] = useState(null);
  const [expanded, setExpanded] = useState({});

  const load = useCallback(() => {
    api(`/courses/${courseId}/announcements`).then((d) => setItems(d.items)).catch(() => setItems([]));
  }, [courseId]);
  useEffect(load, [load]);

  const create = async (e) => {
    e.preventDefault();
    setErr(null);
    try {
      await api(`/courses/${courseId}/announcements`, {
        method: 'POST',
        body: { title: form.title.trim(), body: form.body.trim() },
      });
      setForm({ title: '', body: '' });
      setOpen(false);
      load();
    } catch (e2) {
      setErr(e2.message);
    }
  };

  const deactivate = async (id) => {
    await api(`/courses/${courseId}/announcements/${id}`, { method: 'DELETE' }).catch(() => {});
    load();
  };

  const activate = async (id) => {
    await api(`/courses/${courseId}/announcements/${id}/activate`, { method: 'POST' }).catch(() => {});
    load();
  };

  const displayItems = compact ? (items ?? []).slice(0, 3) : items;

  if (!items) return null;

  // Empty state
  if (items.length === 0 && !open) {
    if (compact) {
      return (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-sm">📢 Announcements</h3>
            <button onClick={() => setOpen(true)} className="text-xs text-[var(--primary)] hover:underline">+ Post</button>
          </div>
          <p className="text-xs muted mt-1">No announcements yet.</p>
        </div>
      );
    }
    return (
      <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Announcements</h2>
          <button onClick={() => setOpen(true)} className="secondary btn-sm">+ Post announcement</button>
        </div>
        <p className="text-sm muted mt-3">No announcements yet.</p>
      </div>
    );
  }

  // Compact mode (banner above tabs)
  if (compact) {
    return (
      <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-medium text-sm">📢 Announcements</h3>
          <button onClick={() => setOpen(true)} className="text-xs text-[var(--primary)] hover:underline">+ Post</button>
        </div>
        {open && (
          <form onSubmit={create} className="mb-3 space-y-2">
            <input required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Title" maxLength={200} className="w-full rounded-lg px-3 py-2 text-sm" />
            <textarea required value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} placeholder="Body" maxLength={5000} rows={3} className="w-full rounded-lg px-3 py-2 text-sm resize-y" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="text-xs muted hover:underline">Cancel</button>
              <button className="primary btn-sm">Post</button>
            </div>
          </form>
        )}
        {err && <p className="text-xs text-error mb-2">{err}</p>}
        <div className="space-y-2">
          {displayItems.map((a) => (
            <div key={a._id} className={`text-sm ${!a.active ? 'opacity-50' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{a.title}</span>
                    {!a.active && <span className="text-xs px-1.5 py-0.5 rounded bg-[var(--line)] muted">hidden</span>}
                  </div>
                  {expanded[a._id] ? (
                    <p className="text-xs mt-1 whitespace-pre-wrap">{a.body}</p>
                  ) : (
                    <p className="text-xs muted truncate">{a.body}</p>
                  )}
                  {a.body.length > 80 && (
                    <button onClick={() => setExpanded((prev) => ({ ...prev, [a._id]: !prev[a._id] }))} className="text-xs text-[var(--primary)] hover:underline mt-0.5">
                      {expanded[a._id] ? 'See less' : 'See more'}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs muted">{a.readRate ?? 0}% read</span>
                  {a.active ? (
                    <button onClick={() => deactivate(a._id)} className="text-xs text-error hover:underline">hide</button>
                  ) : (
                    <button onClick={() => activate(a._id)} className="text-xs text-[var(--primary)] hover:underline">show</button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Full page mode (Announcements tab)
  return (
    <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Announcements</h2>
        <button onClick={() => setOpen((v) => !v)} className="secondary btn-sm">
          {open ? 'Cancel' : '+ Post announcement'}
        </button>
      </div>

      {open && (
        <form onSubmit={create} className="mt-3 space-y-2">
          <input required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Title" maxLength={200} className="w-full rounded-lg px-3 py-2 text-sm" />
          <textarea required value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} placeholder="Announcement body" maxLength={5000} rows={4} className="w-full rounded-lg px-3 py-2 text-sm resize-y" />
          <div className="flex justify-end">
            <button className="primary btn-sm">Post</button>
          </div>
        </form>
      )}
      {err && <p className="text-sm text-error mt-2">{err}</p>}

      <div className="mt-3 space-y-3">
        {items.map((a) => (
          <div key={a._id} className={`text-sm border-b border-[var(--line)] pb-3 last:border-0 ${!a.active ? 'opacity-50' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-medium">{a.title}</span>
                {!a.active && <span className="text-xs px-1.5 py-0.5 rounded bg-[var(--line)] muted">hidden</span>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs muted">{a.readRate ?? 0}% read</span>
                {a.active ? (
                  <button onClick={() => deactivate(a._id)} className="text-xs text-error hover:underline">hide</button>
                ) : (
                  <button onClick={() => activate(a._id)} className="text-xs text-[var(--primary)] hover:underline">show</button>
                )}
              </div>
            </div>
            <p className="text-xs muted mt-1 whitespace-pre-wrap">{a.body}</p>
            <p className="text-xs muted mt-1">{new Date(a.createdAt).toLocaleString()}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
