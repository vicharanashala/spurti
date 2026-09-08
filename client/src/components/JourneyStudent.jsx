import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

const LEVEL_MILESTONES = [100, 500, 1000, 1500, 2000];
const TREND_LABEL = { rising: 'Rising', steady: 'Steady', declining: 'Declining' };
const TREND_COLOR = { rising: '#22c55e', steady: '#f59e0b', declining: '#ef4444' };

function Sparkline({ values }) {
  if (!values || values.length === 0) return null;
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 1);
  return (
    <div className="flex items-end gap-px" style={{ height: 40 }}>
      {values.map((v, i) => {
        const pct = max === min ? 50 : ((v - min) / (max - min)) * 100;
        return (
          <div
            key={i}
            className="flex-1 rounded-t"
            style={{
              height: `${Math.max(8, pct)}%`,
              background: i === values.length - 1 ? 'var(--primary)' : 'var(--accent)',
              opacity: 0.8,
            }}
          />
        );
      })}
    </div>
  );
}

export default function JourneyStudent({ courseId }) {
  const [journey, setJourney] = useState(null);
  const [showChart, setShowChart] = useState(false);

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

  const { weeks, streak, trend, totalEarned, level } = journey;

  if (!weeks || weeks.length === 0) {
    return (
      <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
        <h2 className="font-medium mb-2">My Journey</h2>
        <p className="text-sm" style={{ color: 'var(--muted)' }}>No SP earned yet. Complete activities to start your trajectory.</p>
      </div>
    );
  }

  const weeklyEarned = weeks.map((w) => w.earned);
  const milestoneWeeks = weeks.filter((w) => w.milestone);

  return (
    <div className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-medium">My Journey</h2>
        <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--muted)' }}>
          <span style={{ color: TREND_COLOR[trend] }}>{TREND_LABEL[trend]}</span>
          <span>Streak: {streak}w</span>
          <span>Lv {level}</span>
          <span>{totalEarned} SP</span>
        </div>
      </div>

      {/* Sparkline + milestone badges */}
      <div className="flex items-end gap-3 mb-3">
        <div className="flex-1">
          <Sparkline values={weeklyEarned} />
        </div>
        {milestoneWeeks.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {milestoneWeeks.map((w) => (
              <span
                key={w.weekKey}
                className="px-2 py-0.5 rounded-full text-xs font-medium"
                style={{ background: 'var(--primary)', color: '#fff' }}
                title={`Level ${w.milestone.level} reached in ${w.weekKey}`}
              >
                Lv {w.milestone.level}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Trajectory chart button */}
      <button
        className="secondary text-xs"
        onClick={() => setShowChart(true)}
        style={{ marginTop: 4 }}
      >
        View trajectory
      </button>

      {/* Full trajectory modal */}
      {showChart && (
        <TrajectoryChart weeks={weeks} onClose={() => setShowChart(false)} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  TrajectoryChart — SVG polyline chart (Spurti-style)               */
/* ------------------------------------------------------------------ */
function TrajectoryChart({ weeks, onClose }) {
  const W = 760;
  const H = 320;
  const padL = 52;
  const padR = 18;
  const padT = 18;
  const padB = 42;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const yMax = Math.max(10, ...weeks.map((w) => w.cumulative));
  const xLen = weeks.length;

  const sx = (i) => padL + (xLen <= 1 ? 0 : (i / (xLen - 1)) * plotW);
  const sy = (sp) => padT + (1 - sp / yMax) * plotH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(yMax * f));
  const xTicks = weeks.map((w, i) => ({ i, label: w.weekKey }));

  // Cumulative polyline points
  const cumPoints = weeks.map((w, i) => `${sx(i)},${sy(w.cumulative)}`).join(' ');

  // Earned bar overlay points (area under curve)
  const earnedHeights = weeks.map((w) => w.earned);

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

        {/* Legend */}
        <div className="flex items-center gap-4 text-xs mb-2" style={{ color: 'var(--muted)' }}>
          <span className="flex items-center gap-1">
            <span className="inline-block w-3 h-3 rounded-full" style={{ background: 'var(--primary)' }} />
            You
          </span>
        </div>

        {/* SVG Chart */}
        <div className="traj-chart">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label="SP trajectory chart"
            style={{ width: '100%', height: 'auto' }}
          >
            {/* Grid lines + Y labels */}
            {yTicks.map((v) => (
              <g key={v}>
                <line
                  x1={padL} y1={sy(v)} x2={W - padR} y2={sy(v)}
                  stroke="var(--line)" strokeWidth="1"
                />
                <text
                  x={padL - 8} y={sy(v) + 4}
                  textAnchor="end"
                  className="text-xs"
                  fill="var(--muted)"
                  fontSize="11"
                >
                  {v}
                </text>
              </g>
            ))}

            {/* X labels */}
            {xTicks.map(({ i, label }) => (
              <text
                key={i}
                x={sx(i)} y={H - padB + 18}
                textAnchor="middle"
                fill="var(--muted)"
                fontSize="10"
              >
                {label.split('-W')[1] ? `W${label.split('-W')[1]}` : label}
              </text>
            ))}

            {/* X axis title */}
            <text
              x={padL + plotW / 2} y={H - 4}
              textAnchor="middle"
              fill="var(--muted)"
              fontSize="11"
            >
              Weeks
            </text>

            {/* Cumulative line */}
            <polyline
              points={cumPoints}
              fill="none"
              stroke="var(--primary)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />

            {/* Data points + milestone markers */}
            {weeks.map((w, i) => (
              <g key={w.weekKey}>
                {/* Dot */}
                <circle
                  cx={sx(i)} cy={sy(w.cumulative)} r="4"
                  fill="var(--primary)"
                  stroke="var(--panel)" strokeWidth="2"
                />
                {/* Milestone badge */}
                {w.milestone && (
                  <g>
                    <circle
                      cx={sx(i)} cy={sy(w.cumulative) - 14} r="8"
                      fill="var(--primary)"
                    />
                    <text
                      x={sx(i)} y={sy(w.cumulative) - 10}
                      textAnchor="middle"
                      fill="#fff"
                      fontSize="9"
                      fontWeight="bold"
                    >
                      {w.milestone.level}
                    </text>
                    {/* Earned value label */}
                    <text
                      x={sx(i)} y={sy(w.cumulative) - 26}
                      textAnchor="middle"
                      fill="var(--primary)"
                      fontSize="10"
                      fontWeight="bold"
                    >
                      +{w.earned}
                    </text>
                  </g>
                )}
                {/* Earned label on non-milestone points */}
                {!w.milestone && w.earned > 0 && (
                  <text
                    x={sx(i)} y={sy(w.cumulative) - 8}
                    textAnchor="middle"
                    fill="var(--muted)"
                    fontSize="9"
                  >
                    +{w.earned}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </div>

        <p className="text-xs mt-2" style={{ color: 'var(--muted)' }}>
          Cumulative SP. Milestones mark level-ups earned during that week.
        </p>
      </div>
    </div>
  );
}
