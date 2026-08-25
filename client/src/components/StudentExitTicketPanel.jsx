import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

function QuestionInput({ q, value, onChange }) {
  const base = 'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm';
  if (q.type === 'rating') {
    return (
      <div className="flex items-center gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            className={`w-9 h-9 rounded-full text-sm font-medium border transition ${
              value === n
                ? 'bg-violet-600 border-violet-600 text-white'
                : 'border-slate-300 dark:border-slate-700 text-slate-500 hover:border-violet-400'
            }`}
          >
            {n}
          </button>
        ))}
      </div>
    );
  }
  if (q.type === 'choice') {
    return (
      <div className="space-y-1.5">
        {(q.options ?? []).map((opt) => (
          <label key={opt} className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="radio"
              name={q.prompt}
              checked={value === opt}
              onChange={() => onChange(opt)}
              className="accent-violet-600"
            />
            {opt}
          </label>
        ))}
      </div>
    );
  }
  return (
    <textarea
      rows={2}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Your answer…"
      className={base}
    />
  );
}

// Student-facing exit-ticket form: fill once for fixed SP, or multiple times if the
// teacher enabled that. Rewards are awarded server-side; this only drives the UI.
export default function StudentExitTicketPanel({ courseId, activity }) {
  const aid = activity.id ?? activity._id;
  const cfg = activity.config ?? {};
  const allowMultiple = !!cfg.allowMultiple;
  const maxResponses = cfg.maxResponses ?? 5;
  const [responses, setResponses] = useState(null);
  const [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);

  const load = () =>
    api(`/courses/${courseId}/activities/${aid}/exit-ticket/mine`)
      .then((d) => setResponses(d.responses))
      .catch(() => setResponses([]));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aid]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await api(`/courses/${courseId}/activities/${aid}/exit-ticket/submit`, { method: 'POST', body: { answers } });
      setMsg(r.alreadySubmitted ? 'Already submitted — no extra SP.' : `+${r.awardedSp} SP for completing the ticket${r.balance != null ? ` (balance ${r.balance})` : ''}`);
      setAnswers({});
      await load();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  if (!responses) return <p className="text-sm text-slate-400 mt-2">Loading…</p>;
  if (activity.status === 'closed') {
    return (
      <div className="mt-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-sm text-slate-500">
        This exit ticket is closed. {responses.length > 0 && `You submitted ${responses.length} time(s).`}
      </div>
    );
  }

  const done = !allowMultiple && responses.length > 0;
  const canSubmit = allowMultiple && responses.length >= maxResponses;

  return (
    <div className="mt-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
          +{cfg.spPerTicket ?? 5} SP per ticket
        </span>
        {allowMultiple && (
          <span className="text-xs text-slate-400">
            {responses.length}/{maxResponses} submitted · may submit again
          </span>
        )}
        {!allowMultiple && responses.length > 0 && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            completed
          </span>
        )}
      </div>

      {done ? (
        <p className="text-sm text-emerald-600 dark:text-emerald-400">You already filled this ticket. Nice work!</p>
      ) : canSubmit ? (
        <p className="text-sm text-slate-500">You have reached the maximum of {maxResponses} submissions for this ticket.</p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          {(cfg.questions ?? []).map((q, i) => (
            <div key={i}>
              <p className="text-sm font-medium mb-1">{q.prompt}</p>
              <QuestionInput q={q} value={answers[q.prompt]} onChange={(v) => setAnswers((a) => ({ ...a, [q.prompt]: v }))} />
            </div>
          ))}
          <div className="flex items-center gap-3">
            <button
              disabled={busy}
              className="rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-sm px-4 py-2"
            >
              {busy ? 'Submitting…' : `Submit ticket${cfg.spPerTicket ? ` (+${cfg.spPerTicket} SP)` : ''}`}
            </button>
            {msg && <span className="text-xs text-emerald-600 dark:text-emerald-400">{msg}</span>}
            {err && <span className="text-xs text-rose-500">{err}</span>}
          </div>
        </form>
      )}
    </div>
  );
}
