import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

const TRIGGER_LABEL = { sp: 'SP earned', activities: 'activities completed', goals: 'goals achieved', level: 'level reached', faqPosts: 'FAQ contributions', faqAccepted: 'accepted answers' };
const CATEGORY_LABELS = {
  level: '🏅 Levels',
  sp: '💰 Spurti Points',
  activities: '📋 Activities',
  goals: '⭐ Goals',
  faq: '❓ FAQ Contributions',
  faqAccepted: '✅ Accepted Answers',
  'champion:sp': '👑 SP Champions',
  'champion:attendance': '🗓️ Attendance Champions',
  'champion:poll': '📊 Poll Champions',
  'champion:faq': '❓ FAQ Champions',
};

function ProgressBar({ current, target }) {
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  return (
    <div className="ach-progress">
      <div className="ach-progress-bar" style={{ width: `${pct}%` }} />
      <span className="ach-progress-label">{current}/{target}</span>
    </div>
  );
}

function CategoryCard({ cat }) {
  const [open, setOpen] = useState(null);
  const earned = cat.items.filter((i) => i.earned);
  const locked = cat.items.filter((i) => !i.earned);
  const isChampion = cat.key.startsWith('champion:');
  const isStreak = cat.key === 'streak';

  return (
    <div className="ach-category">
      <button className="ach-cat-head" onClick={() => setOpen(open ? null : true)}>
        <span className="ach-cat-icon">{cat.icon}</span>
        <div className="ach-cat-info">
          <h3>{cat.label}</h3>
          <span className="muted text-xs">{earned.length}/{cat.items.length} earned</span>
        </div>
        {isChampion && <span className="ach-caret">{open ? '�-_' : '�-,'}</span>}
      </button>

      <div className="ach-grid">
        {earned.map((item) => (
          <div key={item.achId} className="ach-tile">
            <div className="ach-medal">{item.icon}</div>
            <div className="ach-body">
              <h4>{item.title}</h4>
              <span className="ach-when">{item.detail}</span>
              {item.earnedAt && <span className="text-xs muted block mt-0.5">{new Date(item.earnedAt).toLocaleDateString()}</span>}
            </div>
          </div>
        ))}
        {isStreak && earned.length > 0 && (
          <div className="ach-streak">
            <div className="ach-streak-label">Streak</div>
            <div className="ach-streak-value">{earned.length >= 7 ? '7-Day Streak earned!' : `${earned.length} days`}</div>
          </div>
        )}
      </div>
      {locked.length > 0 && (
        <details open={!!open}>
          <summary className="ach-locked-toggle muted text-xs">
            {locked.length} locked
          </summary>
          <div className="ach-grid">
            {locked.map((item) => (
              <div key={item.achId} className="ach-tile locked">
                <div className="ach-medal" style={{ opacity: 0.4 }}>{item.icon}</div>
                <div className="ach-body">
                  <h4>{item.title}</h4>
                  <span className="ach-when">{item.detail}</span>
                  {item.progress && <ProgressBar current={item.progress.current} target={item.progress.target} />}
                </div>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function StudentView({ courseId }) {
  const [ach, setAch] = useState(null);

  const load = useCallback(() => {
    api(`/courses/${courseId}/achievements/me`)
      .then(setAch)
      .catch(() => setAch({ categories: [], counts: { earned: 0, total: 0 } }));
  }, [courseId]);
  useEffect(load, [load]);

  if (!ach) return <div className="panel"><p className="muted">Loading achievements…</p></div>;

  return (
    <div className="space-y-4">
      <div className="panel">
        <div className="flex items-center justify-between mb-1">
          <h2 className="font-semibold">Achievements</h2>
          <span className="text-sm muted">{ach.counts.earned}/{ach.counts.total} earned</span>
        </div>
        <p className="text-xs muted mb-3">Achievements are awarded automatically as you reach milestones. No purchase needed.</p>
      </div>

      {ach.categories.map((cat) => (
        <CategoryCard key={cat.key} cat={cat} />
      ))}

      {ach.categories.length === 0 && (
        <div className="panel"><p className="muted">No achievements available yet.</p></div>
      )}
    </div>
  );
}

function TeacherView({ courseId }) {
  const [milestones, setMilestones] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', icon: '🏆', triggerType: 'sp', triggerValue: '' });
  const [err, setErr] = useState(null);
  const [config, setConfig] = useState(null);
  const [configSaving, setConfigSaving] = useState(false);

  const load = useCallback(() => {
    api(`/courses/${courseId}/milestones`).then((r) => setMilestones(r.items)).catch(() => setMilestones([]));
  }, [courseId]);

  const loadConfig = useCallback(() => {
    api(`/courses/${courseId}/achievements/config`)
      .then(setConfig)
      .catch(() => setConfig(null));
  }, [courseId]);

  useEffect(load, [load]);
  useEffect(loadConfig, [loadConfig]);

  const toggleCategory = async (key) => {
    if (!config) return;
    const updated = config.categories.map((c) =>
      c.key === key ? { ...c, enabled: !c.enabled } : c
    );
    setConfig({ categories: updated });
    setConfigSaving(true);
    try {
      const enabledKeys = updated.filter((c) => c.enabled).map((c) => c.key);
      await api(`/courses/${courseId}/achievements/config`, {
        method: 'PATCH',
        body: { enabledKeys },
      });
    } catch (e2) {
      setErr(e2.message);
      loadConfig();
    } finally {
      setConfigSaving(false);
    }
  };

  const create = async (e) => {
    e.preventDefault();
    setErr(null);
    try {
      await api(`/courses/${courseId}/milestones`, {
        method: 'POST',
        body: {
          title: form.title.trim(),
          description: form.description.trim(),
          icon: form.icon,
          triggerType: form.triggerType,
          triggerValue: Number(form.triggerValue),
        },
      });
      setForm({ title: '', description: '', icon: '🏆', triggerType: 'sp', triggerValue: '' });
      setCreating(false);
      load();
    } catch (e2) {
      setErr(e2.message);
    }
  };

  const toggle = async (m) => {
    await api(`/courses/${courseId}/milestones/${m._id}`, { method: 'PATCH', body: { active: !m.active } }).catch(() => {});
    load();
  };

  const remove = async (m) => {
    if (!confirm(`Delete milestone "${m.title}"?`)) return;
    await api(`/courses/${courseId}/milestones/${m._id}`, { method: 'DELETE' }).catch(() => {});
    load();
  };

  return (
    <div className="space-y-4">
      <div className="panel">
        <h2 className="font-semibold mb-1">Achievements</h2>
        <p className="text-xs muted mb-3">
          Built-in achievements (levels, SP, activities, goals, weekly champions) are always active.
          Add custom course milestones below — students earn cards automatically when they reach these thresholds.
        </p>
      </div>

      <div className="panel">
        <h3 className="font-semibold text-sm mb-1">Visible Categories</h3>
        <p className="text-xs muted mb-3">Choose which achievement categories students can see. Toggle off to hide a category.</p>
        {config ? (
          <ul className="space-y-2">
            {config.categories.map((cat) => (
              <li key={cat.key} className="flex items-center justify-between">
                <span className="text-sm">{CATEGORY_LABELS[cat.key] || cat.key}</span>
                <button
                  onClick={() => toggleCategory(cat.key)}
                  disabled={configSaving}
                  className={`btn-xs ${cat.enabled ? 'primary' : 'secondary'}`}
                >
                  {cat.enabled ? 'On' : 'Off'}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm muted">Loading config…</p>
        )}
      </div>

      <div className="panel">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-sm">Course Milestones</h3>
          <button onClick={() => setCreating((v) => !v)} className="secondary btn-sm">
            {creating ? 'Cancel' : '+ New Milestone'}
          </button>
        </div>
        <p className="text-xs muted mt-1 mb-3">Custom milestones for this course. Students see these alongside the built-in achievements.</p>

        {creating && (
          <form onSubmit={create} className="mt-3 mb-4 flex flex-wrap gap-2 items-end">
            <label className="text-sm muted flex flex-col gap-1">
              Title
              <input required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g. SP Champion" className="rounded-lg px-3 py-2 text-sm" />
            </label>
            <label className="text-sm muted flex flex-col gap-1">
              Icon
              <input value={form.icon} onChange={(e) => setForm((f) => ({ ...f, icon: e.target.value }))} className="w-14 text-center rounded-lg px-2 py-2 text-sm" />
            </label>
            <label className="text-sm muted flex flex-col gap-1">
              Trigger
              <select value={form.triggerType} onChange={(e) => setForm((f) => ({ ...f, triggerType: e.target.value }))} className="rounded-lg px-2 py-2 text-sm">
                <option value="sp">SP earned</option>
                <option value="activities">Activities completed</option>
                <option value="goals">Goals achieved</option>
                <option value="level">Level reached</option>
                <option value="faqPosts">FAQ contributions</option>
                <option value="faqAccepted">Accepted answers</option>
              </select>
            </label>
            <label className="text-sm muted flex flex-col gap-1">
              Threshold
              <input type="number" min="1" required value={form.triggerValue} onChange={(e) => setForm((f) => ({ ...f, triggerValue: e.target.value }))} className="w-20 rounded-lg px-2 py-2 text-sm" />
            </label>
            <label className="text-sm muted flex flex-col gap-1 flex-1 min-w-32">
              Description
              <input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Optional description" className="rounded-lg px-3 py-2 text-sm" />
            </label>
            <button className="primary btn-sm">Create</button>
          </form>
        )}
        {err && <p className="text-sm text-error mt-2">{err}</p>}

        {milestones === null && <p className="text-sm muted mt-3">Loading…</p>}
        {milestones && milestones.length === 0 && (
          <p className="text-sm muted mt-3">No custom milestones yet. The built-in achievements (levels, SP, activities, goals, champions) are always active for students.</p>
        )}
        {milestones && milestones.length > 0 && (
          <ul className="divide-y divide-[var(--line)] text-sm mt-2">
            {milestones.map((m) => (
              <li key={m._id} className="py-2.5 flex items-center justify-between gap-3">
                <span className={m.active ? '' : 'opacity-50'}>
                  {m.icon} <strong>{m.title}</strong>
                  <span className="text-xs muted ml-2">{TRIGGER_LABEL[m.triggerType]} ≥ {m.triggerValue}</span>
                  {m.description && <span className="text-xs muted ml-1">· {m.description}</span>}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button onClick={() => toggle(m)} className="secondary btn-xs">
                    {m.active ? 'Disable' : 'Enable'}
                  </button>
                  <button onClick={() => remove(m)} className="text-error btn-xs" style={{ background: 'none', border: 'none', cursor: 'pointer' }}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function Achievements({ courseId, role }) {
  return role === 'student' ? <StudentView courseId={courseId} /> : <TeacherView courseId={courseId} />;
}
