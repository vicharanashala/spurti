import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import AppHeader from '../components/AppHeader.jsx';

const EMPTY = { name: '', issuer: '', clientId: '', authEndpoint: '', tokenEndpoint: '', jwksUrl: '', deploymentIds: '' };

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
    <div className="bg-[var(--bg)]">
      <AppHeader />
      <div className="page">
        <div className="topbar">
          <div>
            <h1>LTI Platforms</h1>
            <p className="eyebrow">LMS connections and tool signing key management</p>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <Link to="/" className="secondary btn-xs">← Dashboard</Link>
            <Link to="/admin/analytics" className="btn-ghost btn-sm">Analytics →</Link>
          </div>
        </div>

        {err && <p className="error">{err}</p>}
        {msg && <p style={{ color: 'var(--green)', fontWeight: 700, fontSize: 14 }}>{msg}</p>}

        {/* Tool signing key */}
        <div className="panel">
          <div className="topbar" style={{ marginBottom: 0 }}>
            <div>
              <h3>Tool signing key</h3>
              <p className="info" style={{ marginTop: 8, padding: 0, border: 'none', background: 'transparent' }}>
                Published at <code style={{ background: 'var(--bg)', padding: '2px 6px', borderRadius: 4, fontSize: 12 }}>/api/lti/.well-known/jwks</code> for LMSes to verify the tool's
                client_assertions. Rotating generates a fresh key; the old one stays for a 7-day grace window.
              </p>
            </div>
            <button onClick={rotate} className="primary">Rotate key</button>
          </div>
          {jwks && (
            <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>
              {jwks.length} key(s): {jwks.map((k) => `…${String(k.kid).slice(-8)}`).join(', ')}
            </p>
          )}
        </div>

        {/* Register a platform */}
        <form onSubmit={create} className="panel admin-box">
          <div>
            <h3>Register an LMS</h3>
            <p className="info" style={{ marginTop: 8, padding: 0, border: 'none', background: 'transparent' }}>
              Paste the LMS's LTI Developer Key settings (issuer, client id, and the auth / token / JWKS URLs).
            </p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
            <input required value={form.name} onChange={set('name')} placeholder="Name (e.g. Canvas dev)" />
            <input required value={form.issuer} onChange={set('issuer')} placeholder="Issuer (https://…)" />
            <input required value={form.clientId} onChange={set('clientId')} placeholder="Client ID" />
            <input required value={form.authEndpoint} onChange={set('authEndpoint')} placeholder="Auth endpoint (https://…/api/lti/authorize_redirect)" />
            <input required value={form.tokenEndpoint} onChange={set('tokenEndpoint')} placeholder="Token endpoint (https://…/login/oauth2/token)" />
            <input required value={form.jwksUrl} onChange={set('jwksUrl')} placeholder="JWKS URL (https://…/.well-known/jwks)" />
            <input value={form.deploymentIds} onChange={set('deploymentIds')} placeholder="Deployment IDs (comma/space separated)" style={{ gridColumn: '1 / -1' }} />
          </div>
          <button className="primary" style={{ justifySelf: 'start' }}>Register</button>
        </form>

        {/* Registered list */}
        <div className="panel">
          <h3 style={{ marginBottom: 12 }}>Registered ({platforms?.length ?? '…'})</h3>
          {platforms?.length === 0 && <p className="muted">None yet — register the mock LMS or a real one above.</p>}
          {platforms?.map((p) => (
            <div key={p._id} style={{ padding: '12px 0', borderBottom: '1px solid var(--line)' }} className="last:border-0">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontWeight: 700, fontSize: 14, margin: 0 }}>{p.name}</p>
                  <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 0', wordBreak: 'break-all' }}>{p.issuer} · {p.clientId}</p>
                  <p style={{ fontSize: 12, color: 'var(--muted)', margin: '2px 0 0', wordBreak: 'break-all' }}>auth: {p.authEndpoint}</p>
                  <p style={{ fontSize: 12, color: 'var(--muted)', margin: '2px 0 0', wordBreak: 'break-all' }}>token: {p.tokenEndpoint} · jwks: {p.jwksUrl}</p>
                </div>
                <button onClick={() => remove(p._id)} className="btn-ghost btn-xs" style={{ color: 'var(--red)', alignSelf: 'flex-start' }}>deactivate</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
