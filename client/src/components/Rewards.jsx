import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

const STATUS_STYLE = {
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  fulfilled: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  cancelled: 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400',
};

function StudentStore({ courseId }) {
  const [rewards, setRewards] = useState(null);
  const [mine, setMine] = useState([]);
  const [balance, setBalance] = useState(0);
  const [ach, setAch] = useState(null);
  const [err, setErr] = useState(null);

  const load = useCallback(() => {
    Promise.all([
      api(`/courses/${courseId}/rewards`),
      api(`/courses/${courseId}/redemptions/me`),
      api(`/courses/${courseId}/sp/me`),
      api(`/courses/${courseId}/achievements/me`),
    ])
      .then(([r, m, sp, a]) => {
        setRewards(r.items);
        setMine(m.items);
        setBalance(sp.balance);
        setAch(a);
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
    <div className="mt-6 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Rewards store</h2>
        <span className="text-sm muted">Balance: <strong className="text-[var(--amber)]">{balance} SP</strong></span>
      </div>
      {err && <p className="text-sm text-error mt-2">{err}</p>}

      {ach && ach.counts.earned > 0 && (
        <div className="mt-4 border-t border-[var(--line)] pt-3">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold">Achievements</h3>
            <span className="text-xs muted">{ach.counts.earned}/{ach.counts.total}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {ach.items.filter((a) => a.earned).map((a) => (
              <div key={a.achId} className="ach-tile rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 flex items-center gap-2 text-sm">
                <span className="text-lg ach-medal">{a.icon}</span>
                <div>
                  <div className="font-semibold text-xs">{a.title}</div>
                  <div className="text-xs muted">{a.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {ach && ach.counts.earned === 0 && (
        <div className="mt-4 border-t border-[var(--line)] pt-3">
          <h3 className="text-sm font-semibold mb-1">Achievements</h3>
          <p className="text-xs muted">Complete activities, earn SP, and set goals to unlock achievements.</p>
        </div>
      )}

      {!rewards && <p className="text-sm muted mt-3">Loading…</p>}
      <div className="mt-3 grid sm:grid-cols-2 gap-3">
        {rewards?.map((r) => {
          const out = r.stock === 0;
          const cant = balance < r.costSp || out;
          return (
            <div key={r.id ?? r._id} className="rounded-lg border border-[var(--line)] p-4 flex items-start justify-between gap-3 bg-[var(--bg)]">
              <div className="min-w-0">
                <div className="text-lg">{r.emoji} <span className="font-semibold text-base">{r.title}</span></div>
                {r.description && <p className="text-xs muted mt-0.5">{r.description}</p>}
                <p className="text-xs muted mt-1">
                  {r.costSp} SP{r.stock != null ? ` · ${r.stock} left` : ''}
                  {r.autoFulfill ? '' : ' · needs approval'}
                </p>
              </div>
              <button
                onClick={() => redeem(r.id ?? r._id)}
                disabled={cant}
                className={cant ? 'shrink-0 rounded-lg bg-[var(--line)] text-muted text-sm font-semibold px-4 py-2 cursor-not-allowed' : 'primary btn-sm shrink-0'}
              >
                {out ? 'Sold out' : 'Redeem'}
              </button>
            </div>
          );
        })}
        {rewards?.length === 0 && <p className="text-sm muted">No rewards available.</p>}
      </div>

      {mine.length > 0 && (
        <div className="mt-4 border-t border-[var(--line)] pt-3">
          <h3 className="text-sm font-semibold mb-2">My redemptions</h3>
          <ul className="divide-y divide-[var(--line)] text-sm">
            {mine.map((m) => (
              <li key={m.id ?? m._id} className="py-1.5 flex items-center justify-between">
                <span>{m.rewardTitle} <span className="text-xs muted">· {m.costSp} SP</span></span>
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${STATUS_STYLE[m.status]}`}>{m.status}</span>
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
    await api(`/courses/${courseId}/rewards/${r.id ?? r._id}`, { method: 'PATCH', body: { active: !r.active } }).catch(() => { });
    load();
  };
  const act = async (id, action) => {
    await api(`/courses/${courseId}/redemptions/${id}/${action}`, { method: 'POST' }).catch(() => { });
    load();
  };

  return (
    <div className="mt-6 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Rewards store</h2>
        <button onClick={() => setCreating((v) => !v)} className="secondary btn-sm font-semibold">
          {creating ? 'Cancel' : '+ New Reward'}
        </button>
      </div>

      {creating && (
        <form onSubmit={create} className="mt-3 flex flex-wrap gap-2 items-center">
          <input value={form.emoji} onChange={(e) => setForm((f) => ({ ...f, emoji: e.target.value }))} className="w-12 text-center rounded-lg px-2 py-2 text-sm" />
          <input required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Reward title" className="flex-1 min-w-40 rounded-lg px-3 py-2 text-sm" />
          <label className="text-sm muted flex items-center gap-1">cost<input type="number" min="1" value={form.costSp} onChange={(e) => setForm((f) => ({ ...f, costSp: e.target.value }))} className="w-20 rounded-lg px-2 py-2 text-sm" /></label>
          <label className="text-sm muted flex items-center gap-1">stock<input type="number" min="0" placeholder="∞" value={form.stock} onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))} className="w-16 rounded-lg px-2 py-2 text-sm" /></label>
          <label className="text-sm muted flex items-center gap-1"><input type="checkbox" checked={form.autoFulfill} onChange={(e) => setForm((f) => ({ ...f, autoFulfill: e.target.checked }))} />auto-fulfil</label>
          <button className="primary btn-sm">Create</button>
        </form>
      )}
      {err && <p className="text-sm text-error mt-2">{err}</p>}

      <ul className="mt-3 divide-y divide-[var(--line)] text-sm">
        {rewards?.map((r) => (
          <li key={r.id ?? r._id} className="py-2.5 flex items-center justify-between">
            <span className={r.active ? '' : 'opacity-50'}>
              {r.emoji} {r.title} <span className="text-xs muted">· {r.costSp} SP{r.stock != null ? ` · ${r.stock} left` : ''}</span>
            </span>
            <button onClick={() => toggleActive(r)} className="secondary btn-xs">
              {r.active ? 'Deactivate' : 'Activate'}
            </button>
          </li>
        ))}
      </ul>

      {reds?.length > 0 && (
        <div className="mt-4 border-t border-[var(--line)] pt-3">
          <h3 className="text-sm font-semibold mb-2">Redemptions</h3>
          <ul className="divide-y divide-[var(--line)] text-sm">
            {reds.map((m) => (
              <li key={m.id ?? m._id} className="py-2 flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  {m.u.name} <span className="muted">· {m.rewardTitle} · {m.costSp} SP</span>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${STATUS_STYLE[m.status]}`}>{m.status}</span>
                  {m.status === 'pending' && (
                    <button onClick={() => act(m.id ?? m._id, 'fulfill')} className="btn-ghost btn-xs text-success font-semibold">Fulfil</button>
                  )}
                  {m.status !== 'cancelled' && (
                    <button onClick={() => act(m.id ?? m._id, 'cancel')} className="btn-ghost btn-xs text-error font-semibold">Refund</button>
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
