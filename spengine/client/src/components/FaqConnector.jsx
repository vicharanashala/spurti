import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

// Teacher config + sync for the FAQ Contributions connector.
export default function FaqConnector({ courseId, onSynced }) {
  const [conn, setConn] = useState(null);
  const [portalUrl, setPortalUrl] = useState('https://samagama.in');
  const [batchId, setBatchId] = useState('');
  const [batchLabel, setBatchLabel] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [jsonText, setJsonText] = useState('');

  const load = useCallback(() => {
    api(`/courses/${courseId}/connectors/faq`)
      .then((d) => {
        setConn(d.connector);
        setPortalUrl(d.connector.config.portalUrl ?? 'https://samagama.in');
        setBatchId(d.connector.config.batchId ?? '');
        setBatchLabel(d.connector.config.batchLabel ?? '');
        setEnabled(d.connector.enabled);
      })
      .catch(() => setConn({ config: {} }));
  }, [courseId]);
  useEffect(load, [load]);

  const save = async () => {
    setMsg(null);
    try {
      await api(`/courses/${courseId}/connectors/faq`, {
        method: 'PUT',
        body: { enabled, config: { portalUrl, batchId, batchLabel, ...(apiToken ? { apiToken } : {}) } },
      });
      setApiToken('');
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
        body = { posts: Array.isArray(parsed) ? parsed : parsed.posts };
      }
      const r = await api(`/courses/${courseId}/connectors/faq/sync`, { method: 'POST', body });
      setMsg(`synced ${r.postsProcessed} post(s) · ${r.awarded} student(s) · ${r.totalSp} SP${r.unmatched?.length ? ` · ${r.unmatched.length} unmatched` : ''}`);
      load();
      onSynced?.();
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const hasToken = conn?.config?.hasApiToken;

  return (
    <div className="mt-6 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">FAQ Contributions <span className="text-xs muted">connector</span></h2>
        <label className="flex items-center gap-2 text-sm muted">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> enabled
        </label>
      </div>

      <div className="mt-3 grid sm:grid-cols-2 gap-2 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs muted">Portal URL</span>
          <input value={portalUrl} onChange={(e) => setPortalUrl(e.target.value)} className="rounded-lg border border-[var(--line)] bg-transparent px-2 py-1.5" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs muted">Batch ID</span>
          <input value={batchId} onChange={(e) => setBatchId(e.target.value)} placeholder="e.g. 6a442882bec7d41fab5da7f2" className="rounded-lg border border-[var(--line)] bg-transparent px-2 py-1.5" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs muted">Batch label (optional)</span>
          <input value={batchLabel} onChange={(e) => setBatchLabel(e.target.value)} placeholder="e.g. CS Batch 2026" className="rounded-lg border border-[var(--line)] bg-transparent px-2 py-1.5" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs muted">API token {hasToken && <em className="text-success">(set)</em>} — if portal requires auth</span>
          <input type="password" value={apiToken} onChange={(e) => setApiToken(e.target.value)} placeholder={hasToken ? '•••••• (unchanged)' : 'optional bearer token'} className="rounded-lg border border-[var(--line)] bg-transparent px-2 py-1.5" />
        </label>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button onClick={save} className="secondary btn-sm">Save</button>
        <button onClick={sync} disabled={busy} className="primary btn-sm">
          {busy ? 'Syncing…' : 'Sync now'}
        </button>
        <button onClick={() => setAdvanced((v) => !v)} className="text-xs muted hover:underline">{advanced ? 'hide' : 'paste JSON (offline)'}</button>
        {msg && <span className="text-xs muted">{msg}</span>}
      </div>

      {advanced && (
        <textarea
          rows={3}
          value={jsonText}
          onChange={(e) => setJsonText(e.target.value)}
          placeholder='Paste community posts JSON to sync offline: [{ author: { name }, comments: [{ author: { name }, verified }] }]'
          className="mt-2 w-full rounded-lg border border-[var(--line)] bg-transparent px-2 py-1.5 text-xs font-mono"
        />
      )}

      {conn?.lastSyncAt && <p className="mt-2 text-xs muted">last sync: {new Date(conn.lastSyncAt).toLocaleString()}</p>}
    </div>
  );
}
