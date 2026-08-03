import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

const STATUS_STYLE = {
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  fulfilled: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  cancelled: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
};

function StudentStore({ courseId }) {
  const [rewards, setRewards] = useState(null);
  const [mine, setMine] = useState([]);
  const [balance, setBalance] = useState(0);
  const [err, setErr] = useState(null);

  const load = useCallback(() => {
    Promise.all([
      api(`/courses/${courseId}/rewards`),
      api(`/courses/${courseId}/redemptions/me`),
      api(`/courses/${courseId}/sp/me`),
    ])
      .then(([r, m, sp]) => {
        setRewards(r.items);
        setMine(m.items);
        setBalance(sp.balance);
      })
      .catch(() => setRewards([]));
  }, [courseId]);
  useEffect(load, [load]);

  const redeem = async (id) => {
    setErr(null);
    try {
      await api(`/courses/${courseId}/rewards/${id}/redeem`, { method: 'POST', body: {} });
      load();
    } catch (e) {
      setErr(e.message);
    }
  };

  return (
    <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Rewards store</h2>
        <span className="text-sm text-slate-500">Balance: <strong>{balance} SP</strong></span>
      </div>
      {err && <p className="text-sm text-rose-500 mt-2">{err}</p>}

      {!rewards && <p className="text-sm text-slate-400 mt-3">Loading…</p>}
      <div className="mt-3 grid sm:grid-cols-2 gap-3">
        {rewards?.map((r) => {
          const out = r.stock === 0;
          const cant = balance < r.costSp || out;
          return (
            <div key={r.id ?? r._id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-lg">{r.emoji} <span className="font-medium text-base">{r.title}</span></div>
                {r.description && <p className="text-xs text-slate-400">{r.description}</p>}
                <p className="text-xs text-slate-400 mt-1">
                  {r.costSp} SP{r.stock != null ? ` · ${r.stock} left` : ''}
                  {r.autoFulfill ? '' : ' · needs approval'}
                </p>
              </div>
              <button
                onClick={() => redeem(r.id ?? r._id)}
                disabled={cant}
                className="shrink-0 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs px-3 py-1.5 disabled:opacity-40"
              >
                {out ? 'Out' : 'Redeem'}
              </button>
            </div>
          );
        })}
        {rewards?.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">No rewards available.</p>}
      </div>

      {mine.length > 0 && (
        <div className="mt-4 border-t border-slate-100 dark:border-slate-800 pt-3">
          <h3 className="text-sm font-medium mb-2">My redemptions</h3>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            {mine.map((m) => (
              <li key={m.id ?? m._id} className="py-1.5 flex items-center justify-between">
                <span>{m.rewardTitle} <span className="text-xs text-slate-400">· {m.costSp} SP</span></span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_STYLE[m.status]}`}>{m.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function TeacherStore({ courseId }) {
  const [rewards, setRewards] = useState(null);
  const [reds, setReds] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: '', emoji: '🎁', costSp: 50, stock: '', autoFulfill: true });
  const [err, setErr] = useState(null);

  const load = useCallback(() => {
    Promise.all([api(`/courses/${courseId}/rewards`), api(`/courses/${courseId}/redemptions?limit=100`)])
      .then(([r, d]) => {
        setRewards(r.items);
        setReds(d.items);
      })
      .catch(() => setRewards([]));
  }, [courseId]);
  useEffect(load, [load]);

  const create = async (e) => {
    e.preventDefault();
    setErr(null);
    try {
      const body = {
        title: form.title.trim(),
        emoji: form.emoji,
        costSp: Number(form.costSp),
        autoFulfill: form.autoFulfill,
        ...(form.stock !== '' ? { stock: Number(form.stock) } : {}),
      };
      await api(`/courses/${courseId}/rewards`, { method: 'POST', body });
      setForm({ title: '', emoji: '🎁', costSp: 50, stock: '', autoFulfill: true });
      setCreating(false);
      load();
    } catch (e2) {
      setErr(e2.message);
    }
  };

  const toggleActive = async (r) => {
    await api(`/courses/${courseId}/rewards/${r.id ?? r._id}`, { method: 'PATCH', body: { active: !r.active } }).catch(() => {});
    load();
  };
  const act = async (id, action) => {
    await api(`/courses/${courseId}/redemptions/${id}/${action}`, { method: 'POST' }).catch(() => {});
    load();
  };

  return (
    <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Rewards store</h2>
        <button onClick={() => setCreating((v) => !v)} className="text-sm text-violet-600 dark:text-violet-400 hover:underline">
          {creating ? 'cancel' : '+ reward'}
        </button>
      </div>

      {creating && (
        <form onSubmit={create} className="mt-3 flex flex-wrap gap-2 items-center">
          <input value={form.emoji} onChange={(e) => setForm((f) => ({ ...f, emoji: e.target.value }))} className="w-12 text-center rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-2 text-sm" />
          <input required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Reward title" className="flex-1 min-w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
          <label className="text-sm text-slate-500 flex items-center gap-1">cost<input type="number" min="1" value={form.costSp} onChange={(e) => setForm((f) => ({ ...f, costSp: e.target.value }))} className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-2 text-sm" /></label>
          <label className="text-sm text-slate-500 flex items-center gap-1">stock<input type="number" min="0" placeholder="∞" value={form.stock} onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))} className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-2 text-sm" /></label>
          <label className="text-sm text-slate-500 flex items-center gap-1"><input type="checkbox" checked={form.autoFulfill} onChange={(e) => setForm((f) => ({ ...f, autoFulfill: e.target.checked }))} />auto-fulfil</label>
          <button className="rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm px-4 py-2">Create</button>
        </form>
      )}
      {err && <p className="text-sm text-rose-500 mt-2">{err}</p>}

      <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 text-sm">
        {rewards?.map((r) => (
          <li key={r.id ?? r._id} className="py-2 flex items-center justify-between">
            <span className={r.active ? '' : 'opacity-50'}>
              {r.emoji} {r.title} <span className="text-xs text-slate-400">· {r.costSp} SP{r.stock != null ? ` · ${r.stock} left` : ''}</span>
            </span>
            <button onClick={() => toggleActive(r)} className="text-xs text-slate-500 hover:underline">
              {r.active ? 'deactivate' : 'activate'}
            </button>
          </li>
        ))}
      </ul>

      {reds?.length > 0 && (
        <div className="mt-4 border-t border-slate-100 dark:border-slate-800 pt-3">
          <h3 className="text-sm font-medium mb-2">Redemptions</h3>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            {reds.map((m) => (
              <li key={m.id ?? m._id} className="py-1.5 flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  {m.u.name} <span className="text-slate-400">· {m.rewardTitle} · {m.costSp} SP</span>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_STYLE[m.status]}`}>{m.status}</span>
                  {m.status === 'pending' && (
                    <button onClick={() => act(m.id ?? m._id, 'fulfill')} className="text-xs text-emerald-600 hover:underline">fulfil</button>
                  )}
                  {m.status !== 'cancelled' && (
                    <button onClick={() => act(m.id ?? m._id, 'cancel')} className="text-xs text-rose-500 hover:underline">refund</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function Rewards({ courseId, role }) {
  return role === 'student' ? <StudentStore courseId={courseId} /> : <TeacherStore courseId={courseId} />;
}
