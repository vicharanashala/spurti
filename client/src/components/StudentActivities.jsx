import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';
import StudentExitTicketPanel from './StudentExitTicketPanel.jsx';
import StudentGenericPanel from './StudentGenericPanel.jsx';
import StudentConnectorResults from './StudentConnectorResults.jsx';
import StudentChecklistPanel from './StudentChecklistPanel.jsx';
import StudentEndorsementPanel from './StudentEndorsementPanel.jsx';

const COMMIT_STYLE = {
  pledged: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  met: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  missed: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
};

// Read-only activity list for a student, with SP-commitment pledging.
export default function StudentActivities({ courseId }) {
  const [items, setItems] = useState(null);
  const [commits, setCommits] = useState({}); // activityId -> status
  const [openId, setOpenId] = useState(null);

  const load = useCallback(() => {
    Promise.all([api(`/courses/${courseId}/activities`), api(`/courses/${courseId}/commitments/me`)])
      .then(([a, c]) => {
        setItems(a.items);
        setCommits(Object.fromEntries(c.items.map((x) => [String(x.activityId), x.status])));
      })
      .catch(() => setItems([]));
  }, [courseId]);
  useEffect(load, [load]);

  const pledge = async (activityId) => {
    await api(`/courses/${courseId}/activities/${activityId}/commit`, { method: 'POST', body: {} }).catch(() => {});
    load();
  };

  if (!items || items.length === 0) return null;

  return (
    <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
      <h2 className="font-medium mb-2">Activities</h2>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
        {items.map((a) => {
          const id = a.id ?? a._id;
          const status = commits[String(id)];
          const canPledge = a.commitments?.enabled && a.status !== 'closed' && !status;
const expandable = a.type === 'exitTicket' or a.type === 'generic' or a.type === 'spandanPoll' or a.type === 'vibeCourse' or a.type === 'faq' or a.type === 'attendance' or a.type === 'checklist' or a.type === 'peerEndorsement';
          const open = openId === id;
          return (
            <li key={id} className="py-2.5">
              <div className="flex items-center justify-between gap-3">
                <button
                  onClick={() => expandable && setOpenId(open ? null : id)}
                  className={`flex items-center gap-2 text-left ${expandable ? '' : 'cursor-default'}`}
                >
                  {expandable && <span className={`text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}>▸</span>}
                  <span>{a.title} <span className="text-xs text-slate-400">· {a.type}</span></span>
                </button>
                <div className="flex items-center gap-2">
                  {status && <span className={`text-xs px-2 py-0.5 rounded-full ${COMMIT_STYLE[status]}`}>{status}</span>}
                  {canPledge && (
                    <button
                      onClick={() => pledge(id)}
                      className="text-xs rounded-md border border-violet-300 dark:border-violet-700 text-violet-600 dark:text-violet-400 px-2 py-1 hover:bg-violet-50 dark:hover:bg-violet-500/10"
                    >
                      commit +{a.commitments.bonusSp} SP
                    </button>
                  )}
                  <span className={`text-xs px-2 py-0.5 rounded-full ${a.status === 'open' ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300' : 'bg-[var(--line)] muted'}`}>{a.status}</span>
                </div>
              </div>
              {open && a.type === 'exitTicket' && <StudentExitTicketPanel courseId={courseId} activity={a} />}
              {open && a.type === 'generic' && <StudentGenericPanel courseId={courseId} activity={a} />}
{open && a.type === 'checklist' && <StudentChecklistPanel courseId={courseId} activity={a} />}
              {open && a.type === 'peerEndorsement' && <StudentEndorsementPanel courseId={courseId} activity={a} />}
              {open && (a.type === 'spandanPoll' || a.type === 'vibeCourse') && <ConnectorResultsPanel courseId={courseId} activity={a} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
