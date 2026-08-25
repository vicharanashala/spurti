import { useEffect, useState } from 'react';
import { api, apiUpload } from '../lib/api.js';

function fmtDate(s) {
  return new Date(s).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

// Teacher view of an exit-ticket activity: config summary, Google Form CSV import, and
// the response list (with per-student totals).
export default function TeacherExitTicketPanel({ courseId, activity, onChange }) {
  const aid = activity.id ?? activity._id;
  const cfg = activity.config ?? {};
  const [results, setResults] = useState(null);
  const [summary, setSummary] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    api(`/courses/${courseId}/activities/${aid}/results`)
      .then((d) => setResults(d.items))
      .catch(() => setResults([]));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aid]);

  const importCsv = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await apiUpload(`/courses/${courseId}/activities/${aid}/ingest`, fd);
      setSummary(r);
      await load();
      onChange();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const perStudent = {};
  for (const r of results ?? []) {
    const key = r.userId;
    perStudent[key] = perStudent[key] ?? { name: r.u?.name, email: r.u?.email, count: 0, sp: 0 };
    perStudent[key].count += 1;
    perStudent[key].sp += r.awardedSp ?? 0;
  }

  return (
    <div className="mt-2 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          {cfg.spPerTicket ?? 5} SP per ticket
        </span>
        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          {cfg.allowMultiple ? `multiple submissions (max ${cfg.maxResponses ?? 5})` : 'one submission per student'}
        </span>
        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          {(cfg.questions ?? []).length} question{(cfg.questions ?? []).length === 1 ? '' : 's'}
        </span>
        <label className="text-sm rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
          {busy ? 'Importing…' : 'Import Google Form CSV'}
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={importCsv} disabled={busy} />
        </label>
      </div>

      {err && <p className="text-sm text-rose-500">{err}</p>}
      {summary && (
        <p className="text-sm text-emerald-600 dark:text-emerald-400">
          {summary.matched} student(s) new · {summary.transactionsPosted} SP change{summary.transactionsPosted === 1 ? '' : 's'} · {summary.totalSpForActivity} SP total
          {summary.unmatched?.length ? ` · unmatched: ${summary.unmatched.join(', ')}` : ''}
        </p>
      )}

      {!results ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : results.length === 0 ? (
        <p className="text-sm text-slate-500">No responses yet. Students can fill it in-app, or import a Google Form CSV.</p>
      ) : (
        <>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <p className="text-xs text-slate-500 mb-2">{Object.keys(perStudent).length} student(s) responded · {results.length} response(s) total</p>
            <div className="grid sm:grid-cols-2 gap-1 text-sm">
              {Object.entries(perStudent).map(([uid, s]) => (
                <div key={uid} className="flex justify-between gap-2">
                  <span className="truncate">{s.name}</span>
                  <span className="text-xs text-slate-500 tabular-nums shrink-0">
                    {s.count} ticket{s.count === 1 ? '' : 's'} · {s.sp} SP
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                <tr>
                  <th className="text-left px-3 py-1.5 font-medium">Student</th>
                  <th className="text-left px-3 py-1.5 font-medium">Answers</th>
                  <th className="text-right px-3 py-1.5 font-medium">SP</th>
                  <th className="text-right px-3 py-1.5 font-medium">Submitted</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r._id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-1.5 whitespace-nowrap">{r.u?.name}</td>
                    <td className="px-3 py-1.5 text-slate-500">
                      {Object.entries(r.answers ?? {})
                        .filter(([k, v]) => k && v != null && v !== '')
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(' · ') || '—'}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums font-medium text-emerald-600 dark:text-emerald-400">{r.awardedSp}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-slate-400">{fmtDate(r.submittedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
