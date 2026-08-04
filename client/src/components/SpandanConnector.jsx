import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

// Teacher config + sync for the Spandan Polls connector.
export default function SpandanConnector({ courseId, onSynced }) {
  const [conn, setConn] = useState(null);
  const [apiBase, setApiBase] = useState('https://spandan.fun/spandan/api');
  const [researchKey, setResearchKey] = useState('');
  const [basis, setBasis] = useState('max');
  const [enabled, setEnabled] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [jsonText, setJsonText] = useState('');

  const load = useCallback(() => {
    api(`/courses/${courseId}/connectors/spandan`)
      .then((d) => {
        setConn(d.connector);
        setApiBase(d.connector.config.apiBase ?? 'https://spandan.fun/spandan/api');
        setBasis(d.connector.config.basis ?? 'max');
        setEnabled(d.connector.enabled);
      })
      .catch(() => setConn({ config: {} }));
  }, [courseId]);
  useEffect(load, [load]);

  const save = async () => {
    setMsg(null);
    try {
      await api(`/courses/${courseId}/connectors/spandan`, {
        method: 'PUT',
        body: { enabled, config: { apiBase, basis, ...(researchKey ? { researchKey } : {}) } },
      });
      setResearchKey('');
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
        body = { sessions: Array.isArray(parsed) ? parsed : parsed.sessions };
      }
      const r = await api(`/courses/${courseId}/connectors/spandan/sync`, { method: 'POST', body });
      setMsg(`synced ${r.sessionsProcessed} session(s) · ${r.totalSp} SP${r.unmatched?.length ? ` · ${r.unmatched.length} unmatched` : ''}`);
      load();
      onSynced?.();
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const hasKey = conn?.config?.hasResearchKey;

  return (
    <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Spandan Polls <span className="text-xs text-slate-400">connector</span></h2>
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
          <span className="text-xs text-slate-400">X-Research-Key {hasKey && <em className="text-emerald-500">(set)</em>}</span>
          <input type="password" value={researchKey} onChange={(e) => setResearchKey(e.target.value)} placeholder={hasKey ? '•••••• (unchanged)' : 'paste key'} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5" />
        </label>
        <label className="flex items-center gap-2">
          <span className="text-xs text-slate-400">correctness basis</span>
          <select value={basis} onChange={(e) => setBasis(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 py-1.5">
            <option value="max">points ÷ max</option>
            <option value="top">points ÷ day top</option>
          </select>
        </label>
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
          placeholder='Paste a Spandan API response or its "sessions" array to sync offline'
          className="mt-2 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 text-xs font-mono"
        />
      )}

      {conn?.lastSyncAt && (
        <p className="mt-2 text-xs text-slate-400">last sync: {new Date(conn.lastSyncAt).toLocaleString()}</p>
      )}
    </div>
  );
}
