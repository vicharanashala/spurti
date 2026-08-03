import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

function Stars({ value, onChange, disabled }) {
  return (
    <span className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={disabled}
          onClick={() => onChange?.(n)}
          className={`text-lg leading-none ${n <= value ? 'text-amber-400' : 'text-slate-300 dark:text-slate-600'} ${
            disabled ? '' : 'hover:text-amber-400'
          }`}
        >
          ★
        </button>
      ))}
    </span>
  );
}

export default function StudentPeerPanel({ courseId, activity }) {
  const aid = activity.id ?? activity._id;
  const [data, setData] = useState(null);
  const [text, setText] = useState('');
  const [grades, setGrades] = useState({}); // reviewId -> stars
  const [err, setErr] = useState(null);

  const load = useCallback(() => {
    api(`/courses/${courseId}/activities/${aid}/peer/mine`)
      .then((d) => {
        setData(d);
        if (d.submission) setText(d.submission.content ?? '');
      })
      .catch(() => setData({ phase: activity.phase, queue: [] }));
  }, [courseId, aid, activity.phase]);
  useEffect(load, [load]);

  const submit = async () => {
    setErr(null);
    try {
      await api(`/courses/${courseId}/activities/${aid}/peer/submit`, { method: 'POST', body: { content: text } });
      load();
    } catch (e) {
      setErr(e.message);
    }
  };

  const grade = async (reviewId) => {
    const stars = grades[reviewId];
    if (!stars) return;
    setErr(null);
    try {
      await api(`/courses/${courseId}/activities/${aid}/peer/reviews/${reviewId}`, { method: 'POST', body: { stars } });
      load();
    } catch (e) {
      setErr(e.message);
    }
  };

  if (!data) return <p className="mt-2 text-sm text-slate-400">Loading…</p>;
  const phase = data.phase;

  return (
    <div className="mt-2 space-y-3 text-sm">
      {err && <p className="text-rose-500">{err}</p>}

      {phase === 'submit' && (
        <div>
          <p className="text-slate-500 mb-1">{activity.config?.prompt}</p>
          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Your submission…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 outline-none focus:ring-2 focus:ring-violet-500"
          />
          <button onClick={submit} className="mt-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs px-3 py-1.5">
            {data.submission ? 'Update submission' : 'Submit'}
          </button>
        </div>
      )}

      {phase === 'review' && (
        <div className="space-y-2">
          <p className="text-slate-500">Grade your assigned submissions (anonymous):</p>
          {data.queue.map((q) => (
            <div key={q._id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <p className="whitespace-pre-wrap">{q.content}</p>
              {q.link && <a href={q.link} className="text-violet-600 text-xs" target="_blank" rel="noreferrer">{q.link}</a>}
              <div className="mt-2 flex items-center gap-3">
                {q.status === 'graded' ? (
                  <span className="text-emerald-600 dark:text-emerald-400 text-xs">graded <Stars value={q.stars} disabled /></span>
                ) : (
                  <>
                    <Stars value={grades[q._id] ?? 0} onChange={(n) => setGrades((g) => ({ ...g, [q._id]: n }))} />
                    <button onClick={() => grade(q._id)} className="rounded-md bg-violet-600 hover:bg-violet-700 text-white text-xs px-2.5 py-1">
                      submit
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
          {data.queue.length === 0 && <p className="text-slate-400">No assignments.</p>}
        </div>
      )}

      {phase === 'finalized' && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
          {data.submission ? (
            <p>
              Your result: <Stars value={Math.round(data.submission.finalStars ?? 0)} disabled />{' '}
              <span className="text-slate-500">
                ({data.submission.finalStars ?? '—'} avg · {data.submission.awardedSp} SP earned)
              </span>
            </p>
          ) : (
            <p className="text-slate-400">You didn't submit to this activity.</p>
          )}
        </div>
      )}
    </div>
  );
}
