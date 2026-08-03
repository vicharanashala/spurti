import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

// Teacher config + sync for the Vibe course-completion connector (multiple courses).
export default function VibeConnector({ courseId, onSynced }) {
  const [conn, setConn] = useState(null);
  const [apiBase, setApiBase] = useState('https://vibe-backend-production-239934307367.asia-south1.run.app');
  const [token, setToken] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [courses, setCourses] = useState([{ courseId: '', versionId: '', label: '' }]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [jsonText, setJsonText] = useState('');

  const load = useCallback(() => {
    api(`/courses/${courseId}/connectors/vibe`)
      .then((d) => {
        setConn(d.connector);
        setApiBase(d.connector.config.apiBase ?? apiBase);
        setEnabled(d.connector.enabled);
        if (d.connector.config.courses?.length) setCourses(d.connector.config.courses);
      })
      .catch(() => setConn({ config: {} }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);
  useEffect(load, [load]);

  const setCourse = (i, k, v) => setCourses((cs) => cs.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  const addCourse = () => setCourses((cs) => [...cs, { courseId: '', versionId: '', label: '' }]);
  const rmCourse = (i) => setCourses((cs) => cs.filter((_, j) => j !== i));

  const save = async () => {
    setMsg(null);
    try {
      const clean = courses.filter((c) => c.courseId && c.versionId);
      await api(`/courses/${courseId}/connectors/vibe`, {
        method: 'PUT',
        body: { enabled, config: { apiBase, courses: clean, ...(token ? { token } : {}) } },
      });
      setToken('');
      setMsg('saved');
      load();
    } catch (e) {
      setMsg(e.message);
    }
  };

  const sync = async () => {
    setBusy(true);
    setMsg(null);
    try {
      let body = {};
      if (advanced && jsonText.trim()) {
        const parsed = JSON.parse(jsonText);
        body = { courses: Array.isArray(parsed) ? parsed : parsed.courses };
      }
      const r = await api(`/courses/${courseId}/connectors/vibe/sync`, { method: 'POST', body });
      setMsg(`synced ${r.coursesProcessed} course(s) · ${r.totalSp} SP${r.unmatched?.length ? ` · ${r.unmatched.length} unmatched` : ''}`);
      load();
      onSynced?.();
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const hasToken = conn?.config?.hasToken;

  return (
    <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Vibe Courses <span className="text-xs text-slate-400">connector</span></h2>
        <label className="flex items-center gap-2 text-sm text-slate-500">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> enabled
        </label>
      </div>

      <div className="mt-3 grid sm:grid-cols-2 gap-2 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-400">API base</span>
          <input value={apiBase} onChange={(e) => setApiBase(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-400">Auth token {hasToken && <em className="text-emerald-500">(set)</em>} — public API is gated</span>
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={hasToken ? '•••••• (unchanged)' : 'optional bearer token'} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5" />
        </label>
      </div>

      <div className="mt-3">
        <p className="text-xs text-slate-400 mb-1">Courses (courseId / versionId / label)</p>
        {courses.map((c, i) => (
          <div key={i} className="flex gap-2 mb-1">
            <input value={c.courseId} onChange={(e) => setCourse(i, 'courseId', e.target.value)} placeholder="courseId" className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 text-sm" />
            <input value={c.versionId} onChange={(e) => setCourse(i, 'versionId', e.target.value)} placeholder="versionId" className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 text-sm" />
            <input value={c.label} onChange={(e) => setCourse(i, 'label', e.target.value)} placeholder="label" className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 text-sm" />
            <button onClick={() => rmCourse(i)} className="text-xs text-rose-500 px-1">✕</button>
          </div>
        ))}
        <button onClick={addCourse} className="text-xs text-violet-600 dark:text-violet-400 hover:underline">+ course</button>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button onClick={save} className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-800">Save</button>
        <button onClick={sync} disabled={busy} className="rounded-lg bg-violet-600 hover:bg-violet-700 text-white px-3 py-1.5 text-sm disabled:opacity-60">
          {busy ? 'Syncing…' : 'Sync now'}
        </button>
        <button onClick={() => setAdvanced((v) => !v)} className="text-xs text-slate-400 hover:underline">{advanced ? 'hide' : 'paste JSON (offline)'}</button>
        {msg && <span className="text-xs text-slate-400">{msg}</span>}
      </div>

      {advanced && (
        <textarea
          rows={3}
          value={jsonText}
          onChange={(e) => setJsonText(e.target.value)}
          placeholder='Paste { "courses": [{ courseId, versionId, label, learners: [{ email, completionPercentage }] }] } to sync offline'
          className="mt-2 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 text-xs font-mono"
        />
      )}

      {conn?.lastSyncAt && <p className="mt-2 text-xs text-slate-400">last sync: {new Date(conn.lastSyncAt).toLocaleString()}</p>}
    </div>
  );
}
