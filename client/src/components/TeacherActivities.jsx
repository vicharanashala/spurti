import { useEffect, useState, useCallback } from 'react';
import { api, apiUpload } from '../lib/api.js';
import TeacherExitTicketPanel from './TeacherExitTicketPanel.jsx';
import TeacherGenericPanel from './TeacherGenericPanel.jsx';
import TeacherChecklistPanel from './TeacherChecklistPanel.jsx';
import TeacherEndorsementPanel from './TeacherEndorsementPanel.jsx';
import ConnectorResultsPanel from './ConnectorResultsPanel.jsx';

const STATUS_STYLE = {
  open: 'bg-emerald-100 text-success',
  draft: 'bg-slate-100 text-slate-600',
  closed: 'bg-slate-200 text-slate-600',
};

function AttendancePanel({ courseId, activity, students, onChange }) {
  const [summary, setSummary] = useState(null);
  const [results, setResults] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  const [present, setPresent] = useState(() => new Set(students.map((s) => s.userId)));
  const aid = activity.id ?? activity._id;

  const [commit, setCommit] = useState(() => ({
    enabled: activity.commitments?.enabled ?? false,
    bonusSp: activity.commitments?.bonusSp ?? 5,
    thresholdSp: activity.commitments?.thresholdSp ?? 1,
  }));
  const [commitMsg, setCommitMsg] = useState(null);

  const saveCommit = async () => {
    setCommitMsg(null);
    try {
      const r = await api(`/courses/${courseId}/activities/${aid}`, { method: 'PATCH', body: { commitments: commit } });
      setCommit({
        enabled: r.activity.commitments.enabled,
        bonusSp: r.activity.commitments.bonusSp,
        thresholdSp: r.activity.commitments.thresholdSp,
      });
      setCommitMsg('saved');
      onChange();
    } catch (e) {
      setCommitMsg(e.message);
    }
  };
  const closeCommit = async () => {
    const r = await api(`/courses/${courseId}/activities/${aid}/commitments/close`, { method: 'POST' });
    setCommitMsg(`closed · ${r.missed} missed`);
    onChange();
  };

  const importCsv = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await apiUpload(`/courses/${courseId}/activities/${activity.id ?? activity._id}/ingest`, fd);
      setSummary(r);
      onChange();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const submitManual = async () => {
    setErr(null);
    setBusy(true);
    try {
      const records = students.map((s) => ({ userId: s.userId, present: present.has(s.userId) }));
      const r = await api(`/courses/${courseId}/activities/${activity.id ?? activity._id}/ingest`, {
        method: 'POST',
        body: { mode: 'manual', records },
      });
      setSummary(r);
      setManual(false);
      onChange();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  const loadResults = async () => {
    const r = await api(`/courses/${courseId}/activities/${activity.id ?? activity._id}/results`);
    setResults(r.items);
  };

  return (
    <div className="mt-2 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm rounded-lg border border-[var(--line)] px-3 py-1.5 cursor-pointer hover:bg-[var(--bg)]">
          {busy ? 'Importing…' : 'Import Zoom CSV'}
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={importCsv} disabled={busy} />
        </label>
        <button onClick={() => setManual((v) => !v)} className="text-sm text-[var(--primary)] hover:underline">
          {manual ? 'cancel manual' : 'mark manually'}
        </button>
        <button onClick={loadResults} className="text-sm text-[var(--primary)] hover:underline">
          view results
        </button>
      </div>

      <div className="rounded-lg border border-[var(--line)] p-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={commit.enabled} onChange={(e) => setCommit((c) => ({ ...c, enabled: e.target.checked }))} />
            SP commitments
          </label>
          <label className="flex items-center gap-1 text-slate-500 muted">
            bonus
            <input
              type="number"
              min="0"
              value={commit.bonusSp}
              onChange={(e) => setCommit((c) => ({ ...c, bonusSp: Number(e.target.value) }))}
              className="w-16 rounded border border-[var(--line)] bg-[var(--panel)] text-slate-900 px-2 py-1"
            />
          </label>
          <label className="flex items-center gap-1 text-slate-500 muted">
            threshold SP
            <input
              type="number"
              min="0"
              value={commit.thresholdSp}
              onChange={(e) => setCommit((c) => ({ ...c, thresholdSp: Number(e.target.value) }))}
              className="w-16 rounded border border-[var(--line)] bg-[var(--panel)] text-slate-900 px-2 py-1"
            />
          </label>
          <button onClick={saveCommit} className="secondary px-3 py-1">
            Save
          </button>
          <button onClick={closeCommit} className="text-slate-500 muted hover:underline">
            close pledges
          </button>
          {commitMsg && <span className="text-xs text-slate-400 muted">{commitMsg}</span>}
        </div>
        <p className="text-xs text-slate-400 muted mt-1">
          Students pledge before the session; meeting {commit.thresholdSp}+ SP here pays {commit.bonusSp} bonus (miss = nothing).
        </p>
      </div>

      {manual && (
        <div className="rounded-lg border border-[var(--line)] p-3">
          <p className="text-xs text-slate-400 muted mb-2">Toggle present, then submit. SP is banded by attendance %.</p>
          <div className="grid sm:grid-cols-2 gap-1">
            {students.map((s) => (
              <label key={s.userId} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={present.has(s.userId)}
                  onChange={(e) =>
                    setPresent((prev) => {
                      const n = new Set(prev);
                      if (e.target.checked) n.add(s.userId);
                      else n.delete(s.userId);
                      return n;
                    })
                  }
                />
                {s.user.name}
              </label>
            ))}
          </div>
          <button
            onClick={submitManual}
            disabled={busy}
            className="mt-2 primary text-sm px-3 py-1.5 disabled:opacity-60"
          >
            Submit attendance
          </button>
        </div>
      )}

      {err && <p className="text-sm text-error">{err}</p>}
      {summary && (
        <p className="text-sm text-success">
          {summary.matched} matched · {summary.transactionsPosted} SP change{summary.transactionsPosted === 1 ? '' : 's'} ·{' '}
          {summary.totalSpForActivity} SP total
          {summary.unmatched?.length ? ` · unmatched: ${summary.unmatched.join(', ')}` : ''}
        </p>
      )}

      {results && (
        <div className="rounded-lg border border-[var(--line)] overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg)] text-slate-500 muted">
              <tr>
                <th className="text-left px-3 py-1.5 font-medium">Student</th>
                <th className="text-right px-3 py-1.5 font-medium">Minutes</th>
                <th className="text-right px-3 py-1.5 font-medium">%</th>
                <th className="text-right px-3 py-1.5 font-medium">SP</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.userId} className="border-t border-slate-100">
                  <td className="px-3 py-1.5">{r.u.name}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{r.minutes}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{r.percent}%</td>
                  <td className="px-3 py-1.5 text-right tabular-nums font-medium">{r.awardedSp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function TeacherActivities({ courseId, students, enabledModules }) {
  const [items, setItems] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [creating, setCreating] = useState(false);
  const [type, setType] = useState('attendance');
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState(60);
  const [spPerTicket, setSpPerTicket] = useState(5);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [maxResponses, setMaxResponses] = useState(5);
  const [questions, setQuestions] = useState([{ prompt: '', type: 'text' }]);
  const [genericItems, setGenericItems] = useState(['']);
  const [genericMin, setGenericMin] = useState(1);
  const [genericSp, setGenericSp] = useState(5);
  const [itemsText, setItemsText] = useState('');
  const [minRequired, setMinRequired] = useState(1);
  const [checklistSp, setChecklistSp] = useState(10);
  const [endorse, setEndorse] = useState({ sp: 5, cooldownMinutes: 60, perMentor: 5, mentorsPerItem: 3 });
  const [err, setErr] = useState(null);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(() => {
    api(`/courses/${courseId}/activities`).then((d) => setItems(d.items)).catch(() => setItems([]));
  }, [courseId]);
  useEffect(load, [load]);
  useEffect(() => {
    api('/plugins').then((d) => setCatalog(d.plugins)).catch(() => setCatalog([]));
  }, []);

  // Manually-created activity types (exclude connectors), gated by the course's enabled modules.
  const available = catalog.filter(
    (p) => p.kind !== 'connector' && (!enabledModules || enabledModules.includes(p.type))
  );
  useEffect(() => {
    if (available.length && !available.find((p) => p.type === type)) setType(available[0].type);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available.map((p) => p.type).join(','), type]);

  const create = async (e) => {
    e.preventDefault();
    setErr(null);
// Base config from the plugin's own defaults (safe for any registry type — never the
    // attendance-specific {durationMinutes} for an unrelated plugin).
    const plugin = catalog.find((p) => p.type === type);
    const fallback = plugin?.defaultConfig ?? {};
    const config =
      type === 'exitTicket'
        ? { ...fallback, spPerTicket: Number(spPerTicket), allowMultiple, maxResponses: Number(maxResponses), questions: questions.filter((q) => q.prompt.trim()).map((q) => ({ prompt: q.prompt.trim(), type: q.type })) }
        : type === 'generic'
          ? { ...fallback, items: genericItems.filter((i) => i.trim()), minimum: Number(genericMin), spOnCompletion: Number(genericSp) }
          : type === 'attendance'
            ? { ...fallback, durationMinutes: Number(duration) }
          : type === 'checklist'
            ? { ...fallback, minRequired: Number(minRequired), spPerItem: Number(checklistSp) }
            : { ...fallback };
    if (type === 'exitTicket' && config.questions.length === 0) {
      setErr('Add at least one question');
      return;
    }
    if (type === 'generic' && config.items.length === 0) {
      setErr('Add at least one item');
      return;
    }
    if (type === 'checklist' && config.minRequired <= 0) {
      setErr('Minimum items must be at least 1');
      return;
    }
=======
    let config = { durationMinutes: Number(duration) };
    if (type === 'exitTicket') {
      config = {
        spPerTicket: Number(spPerTicket),
        allowMultiple,
        maxResponses: Number(maxResponses),
        questions: questions
          .filter((q) => q.prompt.trim())
          .map((q) => ({ prompt: q.prompt.trim(), type: q.type })),
      };
      if (config.questions.length === 0) {
        setErr('Add at least one question');
        return;
      }
    } else if (type === 'generic') {
      config = {
        items: genericItems.filter((i) => i.trim()),
        minimum: Number(genericMin),
        spOnCompletion: Number(genericSp),
      };
      if (config.items.length === 0) {
        setErr('Add at least one item');
        return;
      }
    } else if (type === 'checklist') {
      config = {
        items: itemsText.split('\n').map((s) => s.trim()).filter(Boolean),
        minRequired: Number(minRequired),
        sp: Number(checklistSp),
      };
    } else if (type === 'peerEndorsement') {
      config = {
        items: itemsText.split('\n').map((s) => s.trim()).filter(Boolean),
        spPerValidEndorsement: Number(endorse.sp),
        cooldownMinutes: Number(endorse.cooldownMinutes),
        maxEndorsementsPerMentor: Number(endorse.perMentor),
        maxMentorsPerItem: Number(endorse.mentorsPerItem),
      };
>>>>>>> origin/main
    }
    try {
      const d = await api(`/courses/${courseId}/activities`, { method: 'POST', body: { type, title: title.trim(), config } });
      setTitle('');
      setQuestions([{ prompt: '', type: 'text' }]);
      setGenericItems(['']);
      setGenericMin(1);
      setGenericSp(5);
      setItemsText('');
      setCreating(false);
      setOpenId(d.activity.id ?? d.activity._id);
      load();
    } catch (e2) {
      const details = e2.details ? Object.values(e2.details).flat().join('; ') : '';
      setErr(details ? `${e2.message}: ${details}` : e2.message);
    }
  };

  const updateQuestion = (i, patch) => setQuestions((qs) => qs.map((q, idx) => (idx === i ? { ...q, ...patch } : q)));

  return (
    <div className="mt-6 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Activities {items && `(${items.length})`}</h2>
        <button onClick={() => setCreating((v) => !v)} className="secondary btn-sm">
          {creating ? 'cancel' : '+ Activity'}
        </button>
      </div>

      {creating && (
        <form onSubmit={create} className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-2 items-center">
            <select value={type} onChange={(e) => setType(e.target.value)} className="rounded-lg border border-[var(--line)] bg-[var(--panel)] text-slate-900 px-2 py-2 text-sm">
              {available.map((p) => (
                <option key={p.type} value={p.type}>{p.name}</option>
              ))}
            </select>
            <input
              autoFocus
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title"
              className="flex-1 min-w-40 rounded-lg border border-[var(--line)] bg-[var(--panel)] text-slate-900 px-3 py-2 text-sm"
            />
            {type === 'attendance' && (
              <label className="text-sm text-slate-500 muted flex items-center gap-1">
                duration
                <input type="number" min="1" value={duration} onChange={(e) => setDuration(e.target.value)} className="w-20 rounded-lg border border-[var(--line)] bg-[var(--panel)] text-slate-900 px-2 py-2 text-sm" />
                min
              </label>
            )}
            {type === 'exitTicket' && (
              <>
                <label className="text-sm text-slate-500 muted flex items-center gap-1">
                  SP/ticket
                  <input type="number" min="0" value={spPerTicket} onChange={(e) => setSpPerTicket(e.target.value)} className="w-20 rounded-lg border border-[var(--line)] bg-[var(--panel)] text-slate-900 px-2 py-2 text-sm" />
                </label>
                <label className="text-sm text-slate-500 muted flex items-center gap-1">
                  <input type="checkbox" checked={allowMultiple} onChange={(e) => setAllowMultiple(e.target.checked)} />
                  allow multiple
                </label>
                {allowMultiple && (
                  <label className="text-sm text-slate-500 muted flex items-center gap-1">
                    max
                    <input type="number" min="1" value={maxResponses} onChange={(e) => setMaxResponses(e.target.value)} className="w-16 rounded-lg border border-[var(--line)] bg-[var(--panel)] text-slate-900 px-2 py-2 text-sm" />
                  </label>
                )}
              </>
            )}
)}
            <button className="primary text-sm px-4 py-2">Create</button>
          ) : (
            <>
              {type === 'checklist' && (
                <>
                  <label className="text-sm text-slate-500 flex items-center gap-1">
                    min items
                    <input type="number" min="1" value={minRequired} onChange={(e) => setMinRequired(e.target.value)} className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 py-2 text-sm" />
                  </label>
                  <label className="text-sm text-slate-500 flex items-center gap-1">
                    SP
                    <input type="number" min="1" value={checklistSp} onChange={(e) => setChecklistSp(e.target.value)} className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 py-2 text-sm" />
                  </label>
                </>
              )}
              {type === 'peerEndorsement' &&
                [
                  ['SP each', 'sp', 0],
                  ['cooldown min', 'cooldownMinutes', 0],
                  ['max/mentor', 'perMentor', 1],
                  ['mentors/topic', 'mentorsPerItem', 1],
                ].map(([label, key, min]) => (
                  <label key={key} className="text-sm text-slate-500 flex items-center gap-1">
                    {label}
                    <input
                      type="number"
=======
            {type === 'checklist' && (
              <>
                <label className="text-sm text-slate-500 flex items-center gap-1">
                  min items
                  <input type="number" min="1" value={minRequired} onChange={(e) => setMinRequired(e.target.value)} className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 py-2 text-sm" />
                </label>
                <label className="text-sm text-slate-500 flex items-center gap-1">
                  SP
                  <input type="number" min="1" value={checklistSp} onChange={(e) => setChecklistSp(e.target.value)} className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 py-2 text-sm" />
                </label>
              </>
            )}
            {type === 'peerEndorsement' &&
              [
                ['SP each', 'sp', 0],
                ['cooldown min', 'cooldownMinutes', 0],
                ['max/mentor', 'perMentor', 1],
                ['mentors/topic', 'mentorsPerItem', 1],
              ].map(([label, key, min]) => (
                <label key={key} className="text-sm text-slate-500 flex items-center gap-1">
                  {label}
                  <input
                    type="number"
                    min={min}
                    value={endorse[key]}
                    onChange={(e) => setEndorse((c) => ({ ...c, [key]: e.target.value }))}
                    className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 py-2 text-sm"
                  />
                </label>
              ))}
              <button className="rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm px-4 py-2">Create</button>
>>>>>>> origin/main
          </div>
          {type === 'exitTicket' && (
            <div className="rounded-lg border border-[var(--line)] p-3 space-y-2">
              <p className="text-xs text-slate-400 muted">Questions students must answer to complete the ticket.</p>
              {questions.map((q, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <input
                    value={q.prompt}
                    onChange={(e) => updateQuestion(i, { prompt: e.target.value })}
                    placeholder={`Question ${i + 1}`}
                    className="flex-1 min-w-48 rounded-lg border border-[var(--line)] bg-[var(--panel)] text-slate-900 px-3 py-2 text-sm"
                  />
                  <select value={q.type} onChange={(e) => updateQuestion(i, { type: e.target.value })} className="rounded-lg border border-[var(--line)] bg-[var(--panel)] text-slate-900 px-2 py-2 text-sm">
                    <option value="text">Text</option>
                    <option value="rating">Rating (1–5)</option>
                  </select>
                  <button type="button" onClick={() => setQuestions((qs) => qs.filter((_, idx) => idx !== i))} className="text-xs text-error hover:underline">
                    remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setQuestions((qs) => [...qs, { prompt: '', type: 'text' }])}
                className="text-xs text-[var(--primary)] hover:underline"
              >
                + add question
              </button>
            </div>
          )}
          {type === 'generic' && (
            <div className="rounded-lg border border-[var(--line)] p-3 space-y-2">
              <p className="text-xs text-slate-400 muted">Items students check off. Reaching the minimum awards SP once.</p>
              {genericItems.map((it, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <input
                    value={it}
                    onChange={(e) => setGenericItems((xs) => xs.map((x, idx) => (idx === i ? e.target.value : x)))}
                    placeholder={`Item ${i + 1}`}
                    className="flex-1 min-w-48 rounded-lg border border-[var(--line)] bg-[var(--panel)] text-slate-900 px-3 py-2 text-sm"
                  />
                  <button type="button" onClick={() => setGenericItems((xs) => xs.filter((_, idx) => idx !== i))} className="text-xs text-error hover:underline">
                    remove
                  </button>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setGenericItems((xs) => [...xs, ''])}
                  className="text-xs text-[var(--primary)] hover:underline"
                >
                  + add item
                </button>
                <label className="text-sm text-slate-500 muted flex items-center gap-1">
                  minimum
                  <input type="number" min="1" value={genericMin} onChange={(e) => setGenericMin(e.target.value)} className="w-16 rounded-lg border border-[var(--line)] bg-[var(--panel)] text-slate-900 px-2 py-1 text-sm" />
                </label>
                <label className="text-sm text-slate-500 muted flex items-center gap-1">
                  SP on completion
                  <input type="number" min="0" value={genericSp} onChange={(e) => setGenericSp(e.target.value)} className="w-16 rounded-lg border border-[var(--line)] bg-[var(--panel)] text-slate-900 px-2 py-1 text-sm" />
                </label>
              </div>
            </div>
          )}
          {(type === 'checklist' || type === 'peerEndorsement') && (
            <textarea
              required
              rows={4}
              value={itemsText}
              onChange={(e) => setItemsText(e.target.value)}
              placeholder={type === 'checklist' ? 'One question / assignment per line' : 'One topic per line — students get endorsed into these'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm"
            />
          )}
        </form>
      )}
      {err && <p className="text-sm text-error mt-2">{err}</p>}

      {!items && <p className="text-sm text-slate-400 muted mt-3">Loading…</p>}
      {items?.length === 0 && <p className="text-sm text-slate-500 muted mt-3">No activities yet.</p>}

      <div className="mt-3 divide-y divide-slate-100">
        {items?.map((a) => {
          const id = a.id ?? a._id;
          const open = openId === id;
          return (
            <div key={id} className="py-3">
              <div className="flex items-center justify-between gap-3">
                <button onClick={() => setOpenId(open ? null : id)} className="flex items-center gap-2 text-left group">
                  <span className={`text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}>▸</span>
                  <span className="font-medium group-hover:text-[var(--primary)]">{a.title}</span>
                  <span className="text-xs text-slate-400 muted">{a.type}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_STYLE[a.status] ?? ''}`}>{a.status}</span>
                </button>
                <span className="text-xs text-slate-400 muted">
                  {a.stats?.awardedStudents
                    ? `${a.stats.awardedStudents} awarded · ${a.stats.totalSp} SP`
                    : open
                      ? ''
                      : 'click to import / mark'}
                </span>
              </div>
              {open && a.type === 'attendance' && (
                <AttendancePanel courseId={courseId} activity={a} students={students} onChange={load} />
              )}
              {open && a.type === 'exitTicket' && <TeacherExitTicketPanel courseId={courseId} activity={a} onChange={load} />}
              {open && a.type === 'generic' && <TeacherGenericPanel courseId={courseId} activity={a} onChange={load} />}
{open && a.type === 'checklist' && <TeacherChecklistPanel courseId={courseId} activity={a} />}
              {open && a.type === 'peerEndorsement' && (
                <TeacherEndorsementPanel courseId={courseId} activity={a} students={students} />
              ))}
              {open && (a.type === 'spandanPoll' || a.type === 'vibeCourse') && <ConnectorResultsPanel courseId={courseId} activity={a} />}
>>>>>>> origin/main
            </div>
          );
        })}
      </div>
    </div>
  );
}
