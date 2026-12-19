import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

// Teacher oversight: seed the first holder of a topic, then watch the trust graph grow.
// The PageRank column is display only — it never touches SP.
export default function TeacherEndorsementPanel({ courseId, activity, students = [] }) {
  const aid = activity.id ?? activity._id;
  const base = `/courses/${courseId}/activities/${aid}/endorsement`;
  const [ov, setOv] = useState(null);
  const [ranks, setRanks] = useState(null);
  const [item, setItem] = useState('');
  const [userId, setUserId] = useState('');
  const [msg, setMsg] = useState(null);

  const load = useCallback(() => {
    api(`${base}/overview`).then((d) => {
      setOv(d);
      setItem((cur) => cur || d.items[0] || '');
    }).catch(() => setOv({ items: [], nodes: [], edges: [], pending: [], roots: [] }));
  }, [base]);
  useEffect(load, [load]);

  const seed = async () => {
    setMsg(null);
    try {
      await api(`${base}/roots`, { method: 'POST', body: { item, userId } });
      setMsg('root seeded');
      load();
    } catch (e) {
      setMsg(e.message);
    }
  };

  if (!ov) return <p className="mt-2 text-sm text-slate-400">Loading…</p>;
  const cfg = ov.config ?? {};

  return (
    <div className="mt-2 space-y-3 text-sm">
      <p className="text-slate-500">
        {ov.items.length} topics · {cfg.spPerValidEndorsement} SP per valid endorsement (flat) · max{' '}
        {cfg.maxEndorsementsPerMentor}/mentor · max {cfg.maxMentorsPerItem} mentors/topic · {cfg.cooldownMinutes} min cooldown.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <select value={item} onChange={(e) => setItem(e.target.value)} className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1">
          {ov.items.map((i) => (
            <option key={i} value={i}>{i}</option>
          ))}
        </select>
        <select value={userId} onChange={(e) => setUserId(e.target.value)} className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1">
          <option value="">seed first holder…</option>
          {students.map((s) => (
            <option key={s.userId} value={s.userId}>{s.user.name}</option>
          ))}
        </select>
        <button onClick={seed} disabled={!item || !userId} className="rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs px-3 py-1.5 disabled:opacity-50">
          Seed root
        </button>
        <button onClick={() => api(`${base}/ranks`).then((d) => setRanks(d.ranks)).catch(() => {})} className="text-violet-600 dark:text-violet-400 hover:underline text-xs">
          show trust ranks
        </button>
        {msg && <span className="text-xs text-slate-400">{msg}</span>}
      </div>

      {ov.roots.length > 0 && (
        <p className="text-xs text-slate-500">
          roots: {ov.roots.map((r) => `${r.name} → ${r.item}`).join(' · ')}
        </p>
      )}

      {ov.pending.length > 0 && (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          pending: {ov.pending.map((p) => `${p.learner} ← ${p.mentor} [${p.item}]`).join(' · ')}
        </p>
      )}

      {ov.edges.length === 0 ? (
        <p className="text-slate-400">No endorsements yet.</p>
      ) : (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="text-left px-3 py-1.5 font-medium">Mentor</th>
                <th className="text-left px-3 py-1.5 font-medium">Endorsed</th>
                <th className="text-left px-3 py-1.5 font-medium">Topic</th>
                <th className="text-right px-3 py-1.5 font-medium">SP</th>
              </tr>
            </thead>
            <tbody>
              {ov.edges.map((e, i) => {
                const name = (id) => ov.nodes.find((n) => n.userId === id)?.name ?? id;
                return (
                  <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-1.5">{name(e.from)}</td>
                    <td className="px-3 py-1.5">{name(e.to)}</td>
                    <td className="px-3 py-1.5 text-slate-500">{e.item}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums font-medium">{e.sp}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {ranks && (
        <div>
          <p className="text-xs text-slate-400 mb-1">Trust centrality (PageRank) — display only, awards no SP.</p>
          <ul className="text-xs text-slate-500 space-y-0.5">
            {ranks.map((r) => (
              <li key={r.userId}>
                {r.name} · {(r.score * 100).toFixed(1)}% · holds {r.holds} · gave {r.given}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
