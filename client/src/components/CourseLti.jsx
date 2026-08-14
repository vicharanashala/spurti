import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

function fmt(s) {
  return s ? new Date(s).toLocaleString() : null;
}

function Chip({ on, text }) {
  return (
    <span
      className={`text-xs px-2 py-0.5 rounded-full ${
        on
          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
      }`}
    >
      {text}
    </span>
  );
}

function Stat({ label, value }) {
  return (
    <div>
      <p className="text-xs text-slate-400">{label}</p>
      <p className="text-sm font-medium break-all">{value}</p>
    </div>
  );
}

// Teacher view of the course's LTI 1.3 connection: platform mapping, roster sync, and
// per-activity grade push into the LMS gradebook. Roster sync and grade push are
// teacher-triggered (like the API endpoints they wrap).
export default function CourseLti({ courseId }) {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);

  const load = useCallback(() => {
    api(`/courses/${courseId}/lti/status`)
      .then(setStatus)
      .catch((e) => setErr(e.message));
  }, [courseId]);
  useEffect(load, [load]);

  const run = async (action, activityId) => {
    setErr(null);
    setMsg(null);
    setBusy(activityId ? `${action}:${activityId}` : action);
    try {
      const path =
        action === 'roster'
          ? `/courses/${courseId}/members/nrps`
          : `/courses/${courseId}/ags/scores`;
      const r = await api(path, { method: 'POST', body: activityId ? { activityId } : {} });
      if (action === 'roster') {
        setMsg(`Roster synced: ${r.roster} members (${r.created} new, ${r.upserted} total upserts).`);
      } else {
        setMsg(`Grades pushed: ${r.posted} student(s) posted, ${r.skipped} skipped (${r.ltiStudents} LTI students).`);
      }
      load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(null);
    }
  };

  if (!status) return <p className="mt-6 text-sm text-slate-400">Loading LTI status…</p>;

  if (!status.mapped) {
    return (
      <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="font-medium">LMS (LTI 1.3)</h2>
        <p className="text-sm text-slate-400 mt-2 max-w-xl">
          This course isn't connected to an LMS yet. Launch it from your LMS (e.g. Canvas)
          at least once — the first launch maps the course to an LMS context. After that,
          come back here to sync the roster and push grades.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-6">
      {/* Connection + roster */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-medium">LMS connection</h2>
            <p className="text-xs text-slate-400 mt-1">LTI 1.3 — linked to an external LMS.</p>
          </div>
          <Chip on text="linked" />
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <Stat label="LMS (issuer)" value={status.issuer} />
          <Stat label="Context ID" value={status.contextId} />
          <Stat label="Deployment ID" value={status.deploymentId ?? '—'} />
          <Stat label="Client ID" value={status.clientId ?? '—'} />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => run('roster')}
            disabled={Boolean(busy)}
            className="rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-sm px-4 py-2"
          >
            {busy === 'roster' ? 'Syncing…' : 'Sync roster'}
          </button>
          {status.lastRosterSync && (
            <p className="text-xs text-slate-400">
              Last synced {fmt(status.lastRosterSync.at)} — {status.lastRosterSync.roster} members
              ({status.lastRosterSync.created} created, {status.lastRosterSync.upserted} upserted)
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-4 text-xs text-slate-400">
          <span>{status.members} members</span>
          <span>{status.ltiStudents} known to the LMS</span>
        </div>
      </div>

      {/* Gradebook passback */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-medium">Gradebook passback</h2>
            <p className="text-xs text-slate-400 mt-1">
              Push each student's earned SP for an activity into the LMS gradebook. The line
              item is created automatically on the first push.
            </p>
          </div>
          <Chip on={Boolean(status.agsUrl)} text={status.agsUrl ? 'AGS enabled' : 'no AGS endpoint'} />
        </div>

        {status.activities.length === 0 && (
          <p className="text-sm text-slate-400">No activities in this course yet.</p>
        )}

        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {status.activities.map((a) => (
            <li key={a.activityId} className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{a.title}</p>
                <p className="text-xs text-slate-400">
                  {a.type} · {a.status}
                  {a.lineItemId ? (
                    <>
                      {' '}· line item max {a.scoreMaximum}
                      {a.lastScoreSync && (
                        <> · pushed {fmt(a.lastScoreSync.at)} ({a.lastScoreSync.posted} posted, {a.lastScoreSync.skipped} skipped)</>
                      )}
                    </>
                  ) : (
                    ' · no line item yet'
                  )}
                </p>
              </div>
              <button
                onClick={() => run('scores', a.activityId)}
                disabled={Boolean(busy)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 text-sm px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
              >
                {busy === `scores:${a.activityId}` ? 'Pushing…' : 'Push grades'}
              </button>
            </li>
          ))}
        </ul>
      </div>

      {err && <p className="text-sm text-rose-500">{err}</p>}
      {msg && <p className="text-sm text-emerald-600 dark:text-emerald-400">{msg}</p>}
    </div>
  );
}
