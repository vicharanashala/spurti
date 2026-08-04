import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export default function AdminAnalytics() {
  const [data, setData] = useState(null);
  const [days, setDays] = useState(30);

  useEffect(() => {
    api(`/api/admin/analytics?days=${days}`).then((d) => setData(d)).catch((e) => { console.error(e); setData({ error: true }); });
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
      )}

      {data && !data.error && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-sm font-medium mb-3">SP Flow (net: {data.spFlow.net})</h3>
          <div className="grid sm:grid-cols-3 gap-4 text-sm">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
              <p className="text-xs text-slate-500">Earned</p>
              <p className="font-semibold text-emerald-600 dark:text-emerald-400">+{data.spFlow.earned}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
              <p className="text-xs text-slate-500">Spent</p>
              <p className="font-semibold text-rose-500">-{data.spFlow.spent}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
              <p className="text-xs text-slate-500">Net</p>
              <p className={`font-semibold ${data.spFlow.net >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>{data.spFlow.net >= 0 ? '+' : ''}{data.spFlow.net}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
