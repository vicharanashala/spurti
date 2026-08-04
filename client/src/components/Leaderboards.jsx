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
  promote: 'border-l-2 border-emerald-500',
  relegate: 'border-l-2 border-rose-500',
  stay: 'border-l-2 border-transparent',
};

function Row({ r }) {
  return (
    <li
      className={`flex items-center justify-between gap-3 px-3 py-2 text-sm ${r.zone ? ZONE[r.zone] : ''} ${
        r.isMe ? 'bg-violet-50 dark:bg-violet-500/10 rounded-md' : ''
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-6 text-right tabular-nums text-slate-400">{r.rank}</span>
        <span className={`truncate ${r.hidden ? 'italic text-slate-400' : ''} ${r.isMe ? 'font-semibold' : ''}`}>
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
    <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="font-medium">Leaderboards</h2>
        <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`text-xs px-3 py-1 rounded-md transition ${
                tab === t.key ? 'bg-white dark:bg-slate-900 shadow-sm font-medium' : 'text-slate-500'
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
            <span className="font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
              {data.tierName}
            </span>
          </span>
          <span className="text-xs text-slate-400">
            top {data.promote} promote{data.relegate ? ` · bottom ${data.relegate} relegate` : ''}
          </span>
        </div>
      )}

      {!data && <p className="mt-3 text-sm text-slate-400">Loading…</p>}
      {data?.error && <p className="mt-3 text-sm text-rose-500">Failed to load</p>}

      {data && !data.error && (
        <>
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {data.items.map((r, i) => (
              <Row key={r.userId ?? `h${i}`} r={r} />
            ))}
            {data.items.length === 0 && <li className="px-3 py-2 text-sm text-slate-400">No scores yet this period.</li>}
          </ul>

          {data.me && data.me.rank && !data.items.some((r) => r.isMe) && (
            <div className="mt-2 border-t border-slate-100 dark:border-slate-800 pt-2">
              <Row r={{ rank: data.me.rank, name: 'You', score: data.me.score, isMe: true }} />
            </div>
          )}
        </>
      )}

      <div className="mt-4 flex items-center justify-between">
        {role === 'student' ? (
          <label className="flex items-center gap-2 text-xs text-slate-500">
            <input type="checkbox" checked={!!data?.me?.hidden} onChange={toggleHide} />
            Hide me from others (I stay ranked)
          </label>
        ) : (
          <span />
        )}
        {(role === 'teacher' || role === 'admin') && (
          <div className="flex items-center gap-2">
            {msg && <span className="text-xs text-slate-400">{msg}</span>}
            <button
              onClick={runReset}
              disabled={busy}
              className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
            >
              {busy ? 'Resetting…' : 'Run weekly reset'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
