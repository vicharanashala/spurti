import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

// A student's side of the endorsement chain: ask a holder to check you on a topic, and
// answer the requests other students have addressed to you.
export default function StudentEndorsementPanel({ courseId, activity }) {
  const aid = activity.id ?? activity._id;
  const base = `/courses/${courseId}/activities/${aid}/endorsement`;
  const [state, setState] = useState(null);
  const [picked, setPicked] = useState({}); // item -> mentorId
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);

  const load = useCallback(() => {
    api(`${base}/mine`).then(setState).catch((e) => {
      setState({ items: [], incoming: [] });
      setErr(e.message);
    });
  }, [base]);
  useEffect(load, [load]);

  const run = async (fn) => {
    setErr(null);
    setMsg(null);
    try {
      setMsg(await fn());
      load();
    } catch (e) {
      setErr(e.message);
    }
  };

  const ask = (item) =>
    run(async () => {
      const mentorId = picked[item];
      if (!mentorId) throw new Error('Pick a mentor first');
      await api(`${base}/request`, { method: 'POST', body: { item, mentorId } });
      return 'Request sent';
    });

  const respond = (id, decision) =>
    run(async () => {
      const r = await api(`${base}/requests/${id}`, { method: 'POST', body: { decision } });
      return decision === 'approve' ? `Endorsed · +${r.spAwarded} SP` : 'Declined';
    });

  if (!state) return <p className="mt-2 text-sm text-slate-400">Loading…</p>;

  return (
    <div className="mt-2 space-y-3 text-sm">
      <p className="text-slate-500">
        Ask someone who already holds a topic to check you on it. Endorsing someone else earns you{' '}
        {state.spPerValidEndorsement} SP — nothing is ever deducted.
      </p>

      {state.incoming.length > 0 && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-500/5 p-3 space-y-2">
          <p className="font-medium text-amber-800 dark:text-amber-300">Waiting on you</p>
          {state.incoming.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2">
              <span>
                <b>{r.learner}</b> wants to be endorsed for <b>{r.item}</b>
              </span>
              <button
                onClick={() => respond(r.id, 'approve')}
                className="rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs px-2.5 py-1"
              >
                Endorse
              </button>
              <button onClick={() => respond(r.id, 'decline')} className="text-xs text-slate-500 hover:underline">
                decline
              </button>
              <span className="text-xs text-slate-400">expires {new Date(r.expiresAt).toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}

      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {state.items.map((it) => (
          <li key={it.item} className="py-2 flex flex-wrap items-center gap-2">
            <span className="flex-1 min-w-40">{it.item}</span>
            {it.holds && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                you hold this
              </span>
            )}
            {!it.holds && it.request?.status === 'pending' && (
              <span className="text-xs text-amber-600 dark:text-amber-400">waiting on {it.request.mentor}</span>
            )}
            {!it.holds && it.request?.status !== 'pending' && (
              <>
                {it.request && <span className="text-xs text-slate-400">{it.request.status}</span>}
                <select
                  value={picked[it.item] ?? ''}
                  onChange={(e) => setPicked((p) => ({ ...p, [it.item]: e.target.value }))}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1 text-xs"
                >
                  <option value="">pick a mentor…</option>
                  {it.mentors.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => ask(it.item)}
                  disabled={!it.mentors.length}
                  className="rounded-md border border-violet-300 dark:border-violet-700 text-violet-600 dark:text-violet-400 text-xs px-2.5 py-1 hover:bg-violet-50 dark:hover:bg-violet-500/10 disabled:opacity-50"
                >
                  {it.mentors.length ? 'Ask for a check' : 'no mentor available'}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>

      {msg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{msg}</p>}
      {err && <p className="text-xs text-rose-500">{err}</p>}
    </div>
  );
}
