import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

const LEVEL_MILESTONES = [100, 500, 1000, 1500, 2000];
const TREND_LABEL = { rising: 'Rising', steady: 'Steady', declining: 'Declining' };
const TREND_COLOR = { rising: '#22c55e', steady: '#f59e0b', declining: '#ef4444' };

export default function JourneyStudent({ courseId }) {
  const [journey, setJourney] = useState(null);
  const [showLineChart, setShowLineChart] = useState(false);

  const load = useCallback(() => {
    api(`/courses/${courseId}/journey/mine`)
      .then((d) => setJourney(d.journey))
      .catch(() => setJourney(null));
  }, [courseId]);
  useEffect(load, [load]);

  if (!journey) {
    return (
      <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
        <p className="text-sm" style={{ color: 'var(--muted)' }}>Loading journey data...</p>
      </div>
    );
  }

  const { days, streak, trend, totalEarned, level } = journey;

  if (!days || days.length === 0) {
    return (
      <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
        <h2 className="font-medium mb-2">My Journey</h2>
        <p className="text-sm" style={{ color: 'var(--muted)' }}>No SP earned yet. Complete activities to start your trajectory.</p>
      </div>
    );
  }

  const maxCumulative = Math.max(...days.map((d) => d.cumulative), 1);
  const milestoneDays = days.filter((d) => d.milestone);

  return (
    <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-medium">My Journey</h2>
        <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--muted)' }}>
          <span style={{ color: TREND_COLOR[trend] }}>{TREND_LABEL[trend]}</span>
          <span>Streak: {streak}d</span>
          <span>Lv {level}</span>
          <span>{totalEarned} SP</span>
          <button className="secondary text-xs" onClick={() => setShowLineChart(true)}>
            View trajectory
          </button>
        </div>
      </div>

      {/* Sparkline — cumulative SP per day */}
      <div
        style={{
          height: 94,
          display: 'flex',
          alignItems: 'end',
          gap: 4,
          border: '1px solid var(--line)',
          borderRadius: 8,
          padding: 8,
          background: '#fbfdff',
        }}
      >
        {days.map((d, i) => {
          const pct = maxCumulative > 0 ? (d.cumulative / maxCumulative) * 100 : 0;
          const isLast = i === days.length - 1;
          const hasMilestone = !!d.milestone;
          const dayLabel = d.date.slice(5); // MM-DD

          return (
            <i
              key={d.date}
              title={`${dayLabel}: ${d.cumulative} SP${d.milestone ? ` (Level ${d.milestone.level})` : ''}`}
              style={{
                flex: 1,
                minWidth: 2,
                background: 'var(--primary)',
                borderRadius: '3px 3px 0 0',
                height: `${Math.max(2, pct)}%`,
                opacity: isLast ? 1 : hasMilestone ? 1 : 0.55,
              }}
            />
          );
        })}
      </div>

      {/* Milestone badges */}
      {milestoneDays.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-3">
          {milestoneDays.map((d) => (
            <span
              key={d.date}
              className="px-2 py-0.5 rounded-full text-xs font-medium"
              style={{ background: 'var(--primary)', color: '#fff' }}
            >
              Lv {d.milestone.level} — {d.date.slice(5)}
            </span>
          ))}
        </div>
      )}

      {/* Line chart modal */}
      {showLineChart && (
        <TrajectoryChart days={days} onClose={() => setShowLineChart(false)} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  TrajectoryChart — SVG line chart                                   */
/* ------------------------------------------------------------------ */
function TrajectoryChart({ days, onClose }) {
  const W = 760;
  const H = 320;
  const padL = 52;
  const padR = 18;
  const padT = 18;
  const padB = 42;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const yMax = Math.max(10, ...days.map((d) => d.cumulative));
  const xLen = days.length;

  const sx = (i) => padL + (xLen <= 1 ? 0 : (i / (xLen - 1)) * plotW);
  const sy = (sp) => padT + (1 - sp / yMax) * plotH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(yMax * f));

  const cumPoints = days.map((d, i) => `${sx(i)},${sy(d.cumulative)}`).join(' ');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.5)' }}
      onClick={onClose}
    >
      <div
        className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5 w-full max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <p className="text-xs font-medium" style={{ color: 'var(--muted)' }}>Your trajectory</p>
            <h3 className="font-medium">SP over time</h3>
          </div>
          <button className="secondary text-xs" onClick={onClose}>Close</button>
        </div>

        <div className="flex items-center gap-4 text-xs mb-2" style={{ color: 'var(--muted)' }}>
          <span className="flex items-center gap-1">
            <span className="inline-block w-3 h-3 rounded-full" style={{ background: 'var(--primary)' }} />
            Cumulative SP
          </span>
        </div>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="xMidYMid meet"
          style={{ width: '100%', height: 'auto' }}
        >
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={padL} y1={sy(v)} x2={W - padR} y2={sy(v)} stroke="var(--line)" strokeWidth="1" />
              <text x={padL - 8} y={sy(v) + 4} textAnchor="end" fill="var(--muted)" fontSize="11">{v}</text>
            </g>
          ))}

          {days.filter((_, i) => i % Math.ceil(days.length / 10) === 0 || i === days.length - 1).map((d, _, arr) => {
            const i = days.indexOf(d);
            return (
              <text key={i} x={sx(i)} y={H - padB + 18} textAnchor="middle" fill="var(--muted)" fontSize="9">
                {d.date.slice(5)}
              </text>
            );
          })}

          <text x={padL + plotW / 2} y={H - 4} textAnchor="middle" fill="var(--muted)" fontSize="11">Days</text>

          <polyline points={cumPoints} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />

          {days.map((d, i) => (
            <g key={d.date}>
              <circle cx={sx(i)} cy={sy(d.cumulative)} r="3" fill="var(--primary)" stroke="var(--panel)" strokeWidth="1.5" />
              {d.milestone && (
                <g>
                  <circle cx={sx(i)} cy={sy(d.cumulative) - 12} r="7" fill="var(--primary)" />
                  <text x={sx(i)} y={sy(d.cumulative) - 8} textAnchor="middle" fill="#fff" fontSize="8" fontWeight="bold">
                    {d.milestone.level}
                  </text>
                </g>
              )}
            </g>
          ))}
        </svg>

        <p className="text-xs mt-2" style={{ color: 'var(--muted)' }}>
          Cumulative SP over the last 45 days. Milestones mark level-ups.
        </p>
      </div>
    </div>
  );
}
