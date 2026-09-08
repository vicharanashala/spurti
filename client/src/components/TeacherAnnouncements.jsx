import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

export default function TeacherAnnouncements({ courseId }) {
  const [items, setItems] = useState(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: '', body: '' });
  const [err, setErr] = useState(null);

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

  const remove = async (id) => {
    await api(`/courses/${courseId}/announcements/${id}`, { method: 'DELETE' }).catch(() => {});
    load();
  };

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
          <input
            required
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="Title"
            maxLength={200}
            className="w-full rounded-lg px-3 py-2 text-sm"
          />
          <textarea
            required
            value={form.body}
            onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
            placeholder="Announcement body"
            maxLength={5000}
            rows={4}
            className="w-full rounded-lg px-3 py-2 text-sm resize-y"
          />
          <div className="flex justify-end">
            <button className="primary btn-sm">Post</button>
          </div>
        </form>
      )}
      {err && <p className="text-sm text-error mt-2">{err}</p>}

      {!items && <p className="text-sm muted mt-3">Loading…</p>}
      {items?.length === 0 && <p className="text-sm muted mt-3">No announcements yet.</p>}

      <div className="mt-3 space-y-3">
        {items?.map((a) => (
          <div key={a._id} className="text-sm border-b border-[var(--line)] pb-3 last:border-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{a.title}</span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs muted">{a.readCount ?? 0} read</span>
                <button onClick={() => remove(a._id)} className="text-xs text-error hover:underline">delete</button>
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
