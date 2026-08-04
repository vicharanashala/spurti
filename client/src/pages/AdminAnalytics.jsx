import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export default function AdminAnalytics() {
  const [data, setData] = useState(null);
  const [days, setDays] = useState(30);

  useEffect(() => {
    api(`/admin/analytics?days=${days}`).then((d) => setData(d)).catch((e) => { console.error(e); setData({ error: true }); });
  }, [days]);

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

          {data.teacherCourses?.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="text-sm font-medium mb-3">Teachers by Courses</h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {data.teacherCourses.map((t) => (
                  <li key={t.ownerName} className="py-2 flex justify-between">
                    <span className="font-medium">{t.ownerName}</span>
                    <span className="text-xs text-slate-500">{t.courseCount} course{t.courseCount > 1 ? 's' : ''}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.userWiseSP?.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="text-sm font-medium mb-3">Top SP Earners</h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {[...data.userWiseSP]
                  .sort((a, b) => b.total - a.total)
                  .slice(0, 10)
                  .map((u) => (
                    <li key={u.email} className="py-2 flex justify-between">
                      <span className="truncate">{u.name}</span>
                      <span className={`tabular-nums ${u.total >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                        {u.total >= 0 ? '+' : ''}{u.total}
                        <span className="text-xs text-slate-400"> {u.role}</span>
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          )}

          {data.awardsBySource && Object.keys(data.awardsBySource).length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="text-sm font-medium mb-3">Awards by Source</h3>
              <dl className="grid sm:grid-cols-3 gap-4 text-sm">
                {Object.entries(data.awardsBySource).map(([source, stats]) => (
                  <div key={source} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
                    <dt className="text-xs text-slate-500 capitalize">{source || 'manual'}</dt>
                    <dd className="font-semibold">{stats.count} awards · {stats.total} SP</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </>
      )}
    </div>
  );
}