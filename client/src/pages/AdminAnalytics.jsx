import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { api } from '../lib/api.js';
import AppHeader from '../components/AppHeader.jsx';

const PIE_COLORS = ['#12805c', '#b42318', '#176b87', '#a15c07', '#6d28d9', '#14b8a6', '#fb7185', '#22d3ee'];

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="subpanel px-3 py-2 text-xs shadow-lg">
      {label !== undefined && <p className="font-bold mb-1">{label}</p>}
      {payload.map((p) => (
        <p key={p.dataKey} style={{ color: p.color }}>
          {p.name}: <span className="font-bold">{p.value}</span>
        </p>
      ))}
    </div>
  );
}

export default function AdminAnalytics() {
  const [data, setData] = useState(null);
  const [days, setDays] = useState(30);

  useEffect(() => {
    api(`/admin/analytics?days=${days}`).then((d) => setData(d)).catch((e) => { console.error(e); setData({ error: true }); });
  }, [days]);

  const spFlowData = data?.spOverTime ?? [];
  const userRoleData = Object.entries(data?.usersByRole ?? {}).map(([name, value]) => ({ name, value }));
  const awardsData = Object.entries(data?.awardsBySource ?? {}).map(([source, s]) => ({ name: source || 'manual', value: Math.abs(s.total) }));
  const redemptionsData = Object.entries(data?.redemptions ?? {}).map(([status, r]) => ({ name: status, value: r.count }));
  const topEarners = [...(data?.userWiseSP ?? [])].sort((a, b) => b.total - a.total).slice(0, 10);

  return (
    <div className="bg-[var(--bg)]">
      <AppHeader />
      <div className="page">
        <div className="topbar">
          <div>
            <h1>Global Analytics</h1>
            <p className="eyebrow">Platform-wide SP flow, users, and engagement metrics</p>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <Link to="/" className="secondary btn-xs">← Dashboard</Link>
            <Link to="/admin/lti" className="btn-ghost btn-sm">LTI Platforms</Link>
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
          </div>
        </div>

        {!data ? (
          <p className="muted">Loading analytics…</p>
        ) : data.error ? (
          <p className="error">Failed to load analytics. Check server logs.</p>
        ) : (
          <>
            {/* Stat metrics */}
            <div className="metric-grid">
              <div className="metric">
                <span>Total Users</span>
                <strong>{data.totalUsers}</strong>
              </div>
              <div className="metric">
                <span>Active Courses</span>
                <strong>{data.totalCourses}</strong>
              </div>
              <div className="metric">
                <span>SP Earned</span>
                <strong style={{ color: 'var(--green)' }}>+{data.spFlow.earned}</strong>
              </div>
              <div className="metric">
                <span>SP Spent</span>
                <strong style={{ color: 'var(--red)' }}>-{data.spFlow.spent}</strong>
              </div>
            </div>

            {/* SP Flow chart */}
            {spFlowData.length > 0 && (
              <div className="panel">
                <p className="eyebrow">SP Flow Over Time</p>
                <div style={{ height: 260 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={spFlowData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                      <defs>
                        <linearGradient id="earnedGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--green)" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="var(--green)" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="spentGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--red)" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="var(--red)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--muted)' }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: 'var(--muted)' }} tickLine={false} axisLine={false} />
                      <Tooltip content={<ChartTooltip />} />
                      <Legend />
                      <Area type="monotone" dataKey="earned" name="Earned" stroke="var(--green)" fill="url(#earnedGrad)" strokeWidth={2} />
                      <Area type="monotone" dataKey="spent" name="Spent" stroke="var(--red)" fill="url(#spentGrad)" strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Pie charts side by side */}
            <div className="analytics-grid">
              <div className="panel">
                <p className="eyebrow">Users by Role</p>
                <div style={{ height: 220 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={userRoleData} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70} paddingAngle={3}>
                        {userRoleData.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip />} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {awardsData.length > 0 && (
                <div className="panel">
                  <p className="eyebrow">Awards by Source (SP)</p>
                  <div style={{ height: 220 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={awardsData} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70} paddingAngle={3}>
                          {awardsData.map((_, i) => (
                            <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip content={<ChartTooltip />} />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>

            {/* Redemptions bar chart */}
            {redemptionsData.length > 0 && (
              <div className="panel">
                <p className="eyebrow">Redemptions by Status</p>
                <div style={{ height: 220 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={redemptionsData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--muted)' }} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--muted)' }} tickLine={false} axisLine={false} />
                      <Tooltip content={<ChartTooltip />} />
                      <Bar dataKey="value" name="Redemptions" radius={[6, 6, 0, 0]}>
                        {redemptionsData.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Earners + Teachers tables */}
            <div className="analytics-grid">
              {topEarners.length > 0 && (
                <div className="panel">
                  <p className="eyebrow">Top SP Earners</p>
                  <table className="table">
                    <thead>
                      <tr><th>Student</th><th style={{ textAlign: 'right' }}>SP</th><th>Role</th></tr>
                    </thead>
                    <tbody>
                      {topEarners.map((u) => (
                        <tr key={u.email}>
                          <td style={{ fontWeight: 700 }}>{u.name}</td>
                          <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: u.total >= 0 ? 'var(--green)' : 'var(--red)' }}>
                            {u.total >= 0 ? '+' : ''}{u.total}
                          </td>
                          <td className="muted">{u.role}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {data.teacherCourses?.length > 0 && (
                <div className="panel">
                  <p className="eyebrow">Teachers by Courses</p>
                  <table className="table">
                    <thead>
                      <tr><th>Teacher</th><th style={{ textAlign: 'right' }}>Courses</th></tr>
                    </thead>
                    <tbody>
                      {data.teacherCourses.map((t) => (
                        <tr key={t.ownerName}>
                          <td style={{ fontWeight: 700 }}>{t.ownerName}</td>
                          <td style={{ textAlign: 'right' }} className="muted">{t.courseCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
