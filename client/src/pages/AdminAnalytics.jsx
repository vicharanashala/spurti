import { useEffect, useState } from 'react';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { api } from '../lib/api.js';

const PIE_COLORS = ['#10b981', '#f43f5e', '#0ea5e9', '#f59e0b', '#8b5cf6', '#14b8a6', '#fb7185', '#22d3ee'];

function Card({ title, children, className = '' }) {
  return (
    <div className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 ${className}`}>
      <h3 className="text-sm font-medium mb-4">{title}</h3>
      {children}
    </div>
  );
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs shadow-lg">
      {label !== undefined && <p className="font-semibold text-slate-500 dark:text-slate-300 mb-1">{label}</p>}
      {payload.map((p) => (
        <p key={p.dataKey} style={{ color: p.color }}>
          {p.name}: <span className="font-semibold">{p.value}</span>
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
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">Global Analytics</h2>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm">
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
      </div>

      {!data ? (
        <p className="text-sm text-slate-400">Loading analytics…</p>
      ) : data.error ? (
        <p className="text-sm text-rose-500">Failed to load analytics. Check server logs.</p>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500">Total Users</p>
              <p className="text-3xl font-bold mt-1">{data.totalUsers}</p>
              <div className="mt-2 text-xs text-slate-400 space-y-0.5">
                <div>Admin: {data.usersByRole.admin ?? 0}</div>
                <div>Teacher: {data.usersByRole.teacher ?? 0}</div>
                <div>Student: {data.usersByRole.student ?? 0}</div>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500">Active Courses</p>
              <p className="text-3xl font-bold mt-1">{data.totalCourses}</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500">SP Earned</p>
              <p className="text-3xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">+{data.spFlow.earned}</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500">SP Spent</p>
              <p className="text-3xl font-bold text-rose-500 mt-1">-{data.spFlow.spent}</p>
            </div>
          </div>

          {spFlowData.length > 0 && (
            <Card title="SP Flow Over Time">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={spFlowData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="earnedGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="spentGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:stroke-slate-800" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip content={<ChartTooltip />} />
                    <Legend />
                    <Area type="monotone" dataKey="earned" name="Earned" stroke="#10b981" fill="url(#earnedGrad)" strokeWidth={2} />
                    <Area type="monotone" dataKey="spent" name="Spent" stroke="#f43f5e" fill="url(#spentGrad)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}

          <div className="grid lg:grid-cols-2 gap-4">
            <Card title="Users by Role">
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={userRoleData} dataKey="value" nameKey="name" innerRadius={45} outerRadius={75} paddingAngle={3}>
                      {userRoleData.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {awardsData.length > 0 && (
              <Card title="Awards by Source (SP)">
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={awardsData} dataKey="value" nameKey="name" innerRadius={45} outerRadius={75} paddingAngle={3}>
                        {awardsData.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip />} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            )}
          </div>

          {redemptionsData.length > 0 && (
            <Card title="Redemptions by Status">
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={redemptionsData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:stroke-slate-800" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar dataKey="value" name="Redemptions" radius={[6, 6, 0, 0]}>
                      {redemptionsData.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}

          <div className="grid lg:grid-cols-2 gap-4">
            {topEarners.length > 0 && (
              <Card title="Top SP Earners">
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {topEarners.map((u) => (
                    <li key={u.email} className="py-2 flex justify-between">
                      <span className="truncate">{u.name}</span>
                      <span className={`tabular-nums ${u.total >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                        {u.total >= 0 ? '+' : ''}{u.total}
                        <span className="text-xs text-slate-400"> {u.role}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {data.teacherCourses?.length > 0 && (
              <Card title="Teachers by Courses">
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {data.teacherCourses.map((t) => (
                    <li key={t.ownerName} className="py-2 flex justify-between">
                      <span className="font-medium">{t.ownerName}</span>
                      <span className="text-xs text-slate-500">{t.courseCount} course{t.courseCount > 1 ? 's' : ''}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  );
}
