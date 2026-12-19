import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

export default function StudentAnnouncements({ courseId, compact = false }) {
  const [items, setItems] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [showRead, setShowRead] = useState(false);

  const load = useCallback(() => {
    api(`/courses/${courseId}/announcements/student`).then((d) => setItems(d.items)).catch(() => setItems([]));
  }, [courseId]);
  useEffect(load, [load]);

  const markRead = async (id) => {
    await api(`/courses/${courseId}/announcements/${id}/read`, { method: 'POST' }).catch(() => {});
    setItems((prev) => (prev ?? []).map((a) => (a._id === id ? { ...a, read: true } : a)));
  };

  const unread = (items ?? []).filter((a) => !a.read);
  const read = (items ?? []).filter((a) => a.read);
  const unreadCount = unread.length;

  if (!items) return null;
  if (items.length === 0) return null;

  if (compact) {
    return (
      <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-medium text-sm">📢 Announcements</h3>
          {unreadCount > 0 && <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--primary)]/15 text-[var(--primary)]">{unreadCount} new</span>}
        </div>
        <div className="space-y-2">
          {unread.map((a) => (
            <div key={a._id} className="text-sm">
              <div className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--primary)] mt-1.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{a.title}</span>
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
                <button onClick={() => markRead(a._id)} className="text-xs text-[var(--primary)] hover:underline shrink-0">Got it</button>
              </div>
            </div>
          ))}
        </div>
        {read.length > 0 && (
          <div className="mt-2 pt-2 border-t border-[var(--line)]">
            <button onClick={() => setShowRead((v) => !v)} className="text-xs muted hover:text-[var(--primary)]">
              Read earlier ({read.length}) {showRead ? '▴' : '▾'}
            </button>
            {showRead && (
              <div className="mt-2 space-y-2">
                {read.map((a) => (
                  <div key={a._id} className="text-sm opacity-60">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <span className="font-medium">{a.title}</span>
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
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {unreadCount === 0 && read.length === 0 && null}
        {unreadCount === 0 && read.length > 0 && !showRead && (
          <p className="text-xs muted mt-2">All caught up ✓</p>
        )}
      </div>
    );
  }

  // Full page mode (Announcements tab — not used for students, but keep for completeness)
  return (
    <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
      <h2 className="font-medium">Announcements</h2>
      <div className="mt-3 space-y-3">
        {items.map((a) => (
          <div key={a._id} className={`text-sm border-b border-[var(--line)] pb-3 last:border-0 ${a.read ? 'opacity-60' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {!a.read && <span className="w-2 h-2 rounded-full bg-[var(--primary)] shrink-0" />}
                <span className="font-medium truncate">{a.title}</span>
              </div>
              {!a.read && (
                <button onClick={() => markRead(a._id)} className="text-xs primary hover:underline shrink-0">Got it</button>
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
