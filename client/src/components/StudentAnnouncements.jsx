import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

export default function StudentAnnouncements({ courseId }) {
  const [items, setItems] = useState(null);

  const load = useCallback(() => {
    api(`/courses/${courseId}/announcements/student`).then((d) => setItems(d.items)).catch(() => setItems([]));
  }, [courseId]);
  useEffect(load, [load]);

  const markRead = async (id) => {
    await api(`/courses/${courseId}/announcements/${id}/read`, { method: 'POST' }).catch(() => {});
    // Update local state to show as read
    setItems((prev) => (prev ?? []).map((a) => (a._id === id ? { ...a, read: true } : a)));
  };

  return (
    <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
      <h2 className="font-medium">Announcements</h2>

      {!items && <p className="text-sm muted mt-3">Loading…</p>}
      {items?.length === 0 && <p className="text-sm muted mt-3">No announcements yet.</p>}

      <div className="mt-3 space-y-3">
        {items?.map((a) => (
          <div
            key={a._id}
            className={`text-sm border-b border-[var(--line)] pb-3 last:border-0 ${a.read ? 'opacity-60' : ''}`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {!a.read && <span className="w-2 h-2 rounded-full bg-[var(--primary)] shrink-0" />}
                <span className="font-medium truncate">{a.title}</span>
              </div>
              {!a.read && (
                <button
                  onClick={() => markRead(a._id)}
                  className="text-xs primary hover:underline shrink-0"
                >
                  Got it
                </button>
              )}
            </div>
            <p className="text-xs muted mt-1 whitespace-pre-wrap">{a.body}</p>
            <p className="text-xs muted mt-1">{new Date(a.createdAt).toLocaleString()}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
