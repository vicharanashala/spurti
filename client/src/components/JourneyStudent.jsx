import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

const LEVEL_MILESTONES = [100, 500, 1000, 1500, 2000];

function spLevel(sp) {
  let level = 1;
  for (const th of LEVEL_MILESTONES) {
    if (sp >= th) level++;
  }
  return level;
}

function weekKey(d) {
  const date = new Date(d);
  const year = date.getFullYear();
  const month = ('0' + (date.getMonth() + 1)).slice(-2);
  const day = ('0' + date.getDate()).slice(-2);
  // Approximate ISO week: year + week number
  // We'll just use year-month for simplicity in this lightweight component
  return `${year}-${month}`;
}

export default function JourneyStudent({ courseId }) {
  const [journey, setJourney] = useState(null);
  const [openModal, setOpenModal] = useState(false);
  const [streak, setStreak] = useState(0);

  const load = useCallback(() => {
    api(`/courses/${courseId}/journey/mine`).then((d) => {
      setJourney(d.journey);
      setStreak(d.journey?.streak ?? 0);
    }).catch(() => setJourney(null));
  }, [courseId]);
  useEffect(load, [load]);

  if (!journey) {
    return (
      <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
        <p className="text-sm muted mt-3">Loading journey data…</p>
      </div>
    );
  }

  // Render a tiny sparkline: a series of div bars whose heights map to weekly earned SP.
  function renderSparkline(weeks) {
    if (!weeks || weeks.length === 0) return null;
    const maxEarned = Math.max(...weeks.map((w) => w.earned), 1);
    const maxHeight = 120;
    return (
      <div className="mt-3 flex flex-col items-start gap-2">
        {weeks.map((w, i) => {
          const pct = Math.min(100, (w.earned / maxEarned) * 100);
          const isCurrent = i === weeks.length - 1;
          // Check if this week had a level-up.
          const levelUp = w.levelUp
            ? <span className="text-xs text-success ml-1" title="Level up!">
                🏆
              </span>
            : null;
          return (
            <div
              key={w.weekKey}
              className="flex items-center gap-1 text-xs"
              style={{ width: '48px' }}
            >
              <div
                className="flex-1 h-2 rounded bg-[var(--bg)] overflow-hidden"
                style={{ height: `${(pct / 100) * maxHeight}px`, background: isCurrent ? 'var(--primary)' : 'var(--accent)' }}
              />
              <span className="text-[var(--muted)]">{w.earned > 0 ? w.earned + ' SP' : ''}</span>
              {isCurrent && <span className="text-[var(--muted)] text-xs">streak: {streak}w</span>}
              {levelUp}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">My SP Journey</h2>
        <button onClick={() => setOpenModal(true)} className="secondary btn-sm">
          {openModal ? 'Cancel' : 'View details'}
        </button>
      </div>

      {openModal && (
        <div className="mt-3">
          <p className="text-sm muted">Current streak: <strong>{streak} weeks</strong></p>
          {renderSparkline(journey.weeks)}
          {journey.weeks.length > 0 && (
            <p className="text-xs text-slate-400 mt-1">
              Milestones: {' '}
              {LEVEL_MILESTONES.map((th) => (
                <span key={th}>
                  {th}{' '}
                </span>
              ))}
            </p>
          )}
        </div>
      )}

      {journey.weeks.length === 0 && (
        <p className="text-sm muted mt-3">No journey data yet — earn SP through activities and awards to see your curve.</p>
      )}
    </div>
  );
}