import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';
import { getSocket } from '../lib/socket.js';

const TABS = [
  { key: 'weekly', label: 'Weekly' },
  { key: 'league', label: 'League' },
  { key: 'season', label: 'Season' },
  { key: 'alltime', label: 'All-time' },
];

const ZONE = {
  promote: 'border-l-2 border-[var(--green)]',
  relegate: 'border-l-2 border-[var(--red)]',
  stay: 'border-l-2 border-transparent',
};

function Row({ r }) {
  return (
    <li
      className={`flex items-center justify-between gap-3 px-3 py-2 text-sm ${r.zone ? ZONE[r.zone] : ''} ${
        r.isMe ? 'bg-[var(--bg)] rounded-md' : ''
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-6 text-right tabular-nums muted">{r.rank}</span>
        <span className={`truncate ${r.hidden ? 'italic muted' : ''} ${r.isMe ? 'font-semibold' : ''}`}>
          {r.name}
          {r.isMe ? ' (you)' : ''}
        </span>
      </div>
      <span className="tabular-nums font-medium">{r.score}</span>
    </li>
  );
}

export default function Leaderboards({ courseId, role }) {
  const [tab, setTab] = useState('weekly');
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(() => {
    setData(null);
    api(`/courses/${courseId}/leaderboards/${tab}`).then(setData).catch(() => setData({ error: true }));
  }, [courseId, tab]);
  useEffect(load, [load]);

  // Real-time leaderboard updates
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const onReset = () => load();
    const onSeason = () => load();
    socket.on('leaderboard:reset', onReset);
    socket.on('leaderboard:season-end', onSeason);
    return () => {
      socket.off('leaderboard:reset', onReset);
      socket.off('leaderboard:season-end', onSeason);
    };
  }, [load]);

  const toggleHide = async () => {
    const next = !(data?.me?.hidden);
    await api(`/courses/${courseId}/leaderboards/hide`, { method: 'PATCH', body: { hidden: next } }).catch(() => {});
    load();
  };

  const runReset = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api(`/courses/${courseId}/leaderboards/reset`, { method: 'POST' });
      setMsg(`↑${r.promoted} promoted · ↓${r.relegated} relegated`);
      load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="font-medium">Leaderboards</h2>
        <div className="flex gap-1 bg-[var(--bg)] rounded-lg p-0.5">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`text-xs px-3 py-1 rounded-md transition ${
                tab === t.key ? 'bg-[var(--panel)] shadow-sm font-medium' : 'muted'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'league' && data && !data.error && (
        <div className="mt-3 flex items-center justify-between text-sm">
          <span>
            Your league:{' '}
            <span className="font-semibold px-2 py-0.5 rounded-full bg-[var(--amber)]/20 text-[var(--amber)]">
              {data.tierName}
            </span>
          </span>
          <span className="text-xs muted">
            top {data.promote} promote{data.relegate ? ` · bottom ${data.relegate} relegate` : ''}
          </span>
        </div>
      )}

      {!data && <p className="mt-3 text-sm muted">Loading…</p>}
      {data?.error && <p className="mt-3 text-sm text-error">Failed to load</p>}

      {data && !data.error && (
        <>
          <ul className="mt-3 divide-y divide-[var(--line)]">
            {data.items.map((r, i) => (
              <Row key={r.userId ?? `h${i}`} r={r} />
            ))}
            {data.items.length === 0 && <li className="px-3 py-2 text-sm muted">No scores yet this period.</li>}
          </ul>

          {data.me && data.me.rank && !data.items.some((r) => r.isMe) && (
            <div className="mt-2 border-t border-[var(--line)] pt-2">
              <Row r={{ rank: data.me.rank, name: 'You', score: data.me.score, isMe: true }} />
            </div>
          )}
        </>
      )}

      <div className="mt-4 flex items-center justify-between">
        {role === 'student' ? (
          <label className="flex items-center gap-2 text-xs muted">
            <input type="checkbox" checked={!!data?.me?.hidden} onChange={toggleHide} />
            Hide me from others (I stay ranked)
          </label>
        ) : (
          <span />
        )}
        {(role === 'teacher' || role === 'admin') && (
          <div className="flex items-center gap-2">
            {msg && <span className="text-xs muted">{msg}</span>}
            <button
              onClick={runReset}
              disabled={busy}
              className="text-xs rounded-lg border border-[var(--line)] px-3 py-1.5 hover:bg-[var(--bg)] disabled:opacity-60"
            >
              {busy ? 'Resetting…' : 'Run weekly reset'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
