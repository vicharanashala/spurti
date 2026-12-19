import { useEffect, useState, useCallback, useRef } from 'react';
import { api } from '../lib/api.js';

// Friendly labels for the transaction source chips. Unknown sources fall back to the raw tag.
const SOURCE_LABELS = {
  attendance: 'Attendance',
  spandan: 'Polls',
  vibe: 'Vibe',
  vibecourse: 'Vibe',
  faq: 'FAQ',
  exitTicket: 'Exit Tickets',
  generic: 'Activities',
  activity: 'Activities',
  manual: 'Manual',
  commitment: 'Commitments',
  goal: 'Goals',
  leaderboard: 'Leaderboards',
  system: 'System',
};

const sourceLabel = (s) => (s && s !== 'manual' ? SOURCE_LABELS[s.toLowerCase()] ?? s : s ?? 'Other');

function fmtDate(iso) {
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

function SourceChips({ sources, active, onSelect }) {
  if (!sources || sources.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <button
        onClick={() => onSelect(null)}
        className={`px-3 py-1.5 text-xs rounded-full border transition ${!active ? 'border-[var(--primary)] text-primary font-semibold' : 'border-[var(--line)] muted hover:border-[var(--primary)]'}`}
      >
        All
      </button>
      {sources.map((s) => {
        const net = s.earned - s.spent;
        return (
          <button
            key={s.source}
            onClick={() => onSelect(s.source)}
            title={`${s.count} transaction(s) · +${s.earned} earned / ${s.spent} spent`}
            className={`px-3 py-1.5 text-xs rounded-full border transition ${
              active === s.source ? 'border-[var(--primary)] text-primary font-semibold' : 'border-[var(--line)] muted hover:border-[var(--primary)]'
            }`}
          >
            {sourceLabel(s.source)} · <span className={net >= 0 ? 'text-success font-bold' : 'text-error font-bold'}>{net >= 0 ? '+' : ''}{net}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function SpBank({ courseId }) {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [source, setSource] = useState(null);
  // Monotonic request sequence — a stale in-flight response from an earlier page/source is
  // ignored so the UI never shows an out-of-date page (e.g. page 3 of a filtered view).
  const seqRef = useRef(0);

  const load = useCallback(() => {
    const seq = ++seqRef.current;
    api(`/courses/${courseId}/sp-bank/mine?page=${page}&limit=20${source ? `&source=${encodeURIComponent(source)}` : ''}`)
      .then((d) => { if (seqRef.current === seq) setData(d); })
      .catch(() => { if (seqRef.current === seq) setData({ error: true }); });
  }, [courseId, page, source]);
  useEffect(load, [load]);

  // Changing the source filter must send us back to page 1. Because React batches state, we
  // can't rely on a second effect to reset `page` before the (stale-page) fetch fires, so we
  // derive the source-change here and reset the page — the load effect below re-runs with
  // page=1 — while the sequence guard in load() drops any stale in-flight response.
  const selectSource = (s) => {
    setSource(s);
    setPage(1);
  };

  if (!data) return <p className="text-sm muted">Loading SP Bank…</p>;
  if (data.error) return <p className="text-sm text-error">Failed to load SP Bank</p>;

  const pct = data.nextLevelAt - data.highestSpEver > 0
    ? Math.max(0, Math.min(100, Math.round(((data.highestSpEver - (data.nextLevelAt - 100)) / 100) * 100)))
    : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-gradient-to-br from-[#176b87] to-[#0f4d62] text-white p-5" style={{ boxShadow: '0 18px 60px rgba(23, 32, 51, 0.12)' }}>
        <p className="text-sm/none opacity-80">Your SP Balance</p>
        <p className="text-4xl font-bold mt-1">{data.balance}</p>
        <p className="text-xs opacity-90 mt-2">Level {data.level} · {data.nextLevelAt} SP → L{data.level + 1}</p>
        <div className="mt-2 h-2.5 rounded-full bg-white/25 overflow-hidden">
          <div className="h-full bg-white rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="panel">
        <h2 className="font-semibold mb-2">By source</h2>
        <SourceChips sources={data.sources} active={source} onSelect={selectSource} />
      </div>

      <div className="panel">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-semibold">Transactions</h2>
          <span className="text-xs muted">{data.total} total</span>
        </div>
        {data.items.length === 0 && <p className="text-sm muted">No transactions{source ? ` in ${sourceLabel(source)}` : ''}.</p>}
        <ul className="divide-y divide-[var(--line)] text-sm">
          {data.items.map((t) => (
            <li key={t.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="font-medium">{sourceLabel(t.source)}</span>
                {t.note && <span className="muted"> · {t.note}</span>}
                <span className="block text-xs muted mt-0.5">{fmtDate(t.date)}</span>
              </div>
              <div className="text-right shrink-0">
                <span className={`font-bold tabular-nums ${t.amount >= 0 ? 'text-success' : 'text-error'}`}>
                  {t.amount >= 0 ? '+' : ''}{t.amount}
                </span>
                <span className="block text-xs muted tabular-nums">bal {t.balanceAfter}</span>
              </div>
            </li>
          ))}
        </ul>

        {data.pages > 1 && (
          <div className="flex items-center justify-between mt-3">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="secondary btn-xs">
              ← Prev
            </button>
            <span className="text-xs muted">Page {data.page} / {data.pages}</span>
            <button disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)} className="secondary btn-xs">
              Next →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
