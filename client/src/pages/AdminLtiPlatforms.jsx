import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import AppHeader from '../components/AppHeader.jsx';

const EMPTY = { name: '', issuer: '', clientId: '', authEndpoint: '', tokenEndpoint: '', jwksUrl: '', deploymentIds: '' };

// Admin management for registered LTI platforms (the LMSes SPEngine can be launched from)
// and the tool's own signing key (rotation).
export default function AdminLtiPlatforms() {
  const [platforms, setPlatforms] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);
  const [jwks, setJwks] = useState(null);

  const load = useCallback(() => {
    api('/admin/lti/platforms')
      .then((d) => setPlatforms(d.items ?? []))
      .catch((e) => setErr(e.message));
    fetch('/api/lti/.well-known/jwks')
      .then((r) => r.json())
      .then((d) => setJwks(d.keys ?? []))
      .catch(() => setJwks([]));
  }, []);
  useEffect(load, [load]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const create = async (e) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const body = { ...form, deploymentIds: form.deploymentIds.split(/[\s,]+/).filter(Boolean) };
      await api('/admin/lti/platforms', { method: 'POST', body });
      setForm(EMPTY);
      setMsg('Platform registered.');
      load();
    } catch (e2) {
      setErr(e2.message);
    }
  };

  const remove = async (id) => {
    setErr(null);
    setMsg(null);
    try {
      await api(`/admin/lti/platforms/${id}`, { method: 'DELETE' });
      setMsg('Platform deactivated.');
      load();
    } catch (e2) {
      setErr(e2.message);
    }
  };

  const rotate = async () => {
    setErr(null);
    setMsg(null);
    try {
      const r = await api('/admin/lti/key/rotate', { method: 'POST' });
      setMsg(`Key rotated — new kid ${r.kid} (${r.keys} keys published). Re-point the LMS at the JWKS URL.`);
      load();
    } catch (e2) {
      setErr(e2.message);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <AppHeader />
      <section className="max-w-4xl mx-auto px-6 py-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold">LTI platforms</h1>
            <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm">
              The LMSes SPEngine can be launched from, plus the tool signing key.
            </p>
          </div>
          <Link to="/admin/analytics" className="text-sm text-violet-600 dark:text-violet-400 hover:underline">← Analytics</Link>
        </div>

        {err && <p className="text-sm text-rose-500">{err}</p>}
        {msg && <p className="text-sm text-emerald-600 dark:text-emerald-400">{msg}</p>}

        {/* Tool key */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-medium">Tool signing key</h2>
              <p className="text-xs text-slate-400 mt-1 max-w-xl">
                Published at <code className="text-xs">/api/lti/.well-known/jwks</code> for LMSes to verify the tool's
                client_assertions. Rotating generates a fresh key; the old one stays published for a 7-day grace window.
              </p>
            </div>
            <button onClick={rotate} className="rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm px-4 py-2">
              Rotate key
            </button>
          </div>
          {jwks && (
            <p className="text-xs text-slate-400">
              {jwks.length} key(s): {jwks.map((k) => `…${String(k.kid).slice(-8)}`).join(', ')}
            </p>
          )}
        </div>

        {/* Register a platform */}
        <form onSubmit={create} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="font-medium">Register an LMS</h2>
          <p className="text-xs text-slate-400">
            Paste the LMS's LTI Developer Key settings (issuer, client id, and the auth / token / JWKS URLs from its tool config).
          </p>
          <div className="grid sm:grid-cols-2 gap-3">
            <input required value={form.name} onChange={set('name')} placeholder="Name (e.g. Canvas dev)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-500" />
            <input required value={form.issuer} onChange={set('issuer')} placeholder="Issuer (https://…)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-500" />
            <input required value={form.clientId} onChange={set('clientId')} placeholder="Client ID" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-500" />
            <input required value={form.authEndpoint} onChange={set('authEndpoint')} placeholder="Auth endpoint (https://…/api/lti/authorize_redirect)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-500" />
            <input required value={form.tokenEndpoint} onChange={set('tokenEndpoint')} placeholder="Token endpoint (https://…/login/oauth2/token)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-500" />
            <input required value={form.jwksUrl} onChange={set('jwksUrl')} placeholder="JWKS URL (https://…/.well-known/jwks)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-500" />
            <input value={form.deploymentIds} onChange={set('deploymentIds')} placeholder="Deployment IDs (comma/space separated)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-500 sm:col-span-2" />
          </div>
          <button className="rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2">Register</button>
        </form>

        {/* List */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
          <h2 className="font-medium">Registered ({platforms?.length ?? '…'})</h2>
          {platforms?.length === 0 && <p className="text-sm text-slate-400">None yet — register the mock LMS or a real one above.</p>}
          {platforms?.map((p) => (
            <div key={p._id} className="py-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{p.name}</p>
                  <p className="text-xs text-slate-400 break-all">{p.issuer} · {p.clientId}</p>
                  <p className="text-xs text-slate-400 break-all">auth: {p.authEndpoint}</p>
                  <p className="text-xs text-slate-400 break-all">token: {p.tokenEndpoint} · jwks: {p.jwksUrl}</p>
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  <button onClick={() => remove(p._id)} className="text-xs text-rose-500 hover:underline">deactivate</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
