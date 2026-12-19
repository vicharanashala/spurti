import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Teacher view of the per-course push-Integration API: generate/rotate/revoke the key and
// copy a ready-to-use curl example. The plaintext key is shown exactly once.
export default function CourseIntegration({ courseId }) {
  const [status, setStatus] = useState(null);
  const [freshKey, setFreshKey] = useState(null);
  const [err, setErr] = useState(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    api(`/courses/${courseId}/integration`)
      .then(setStatus)
      .catch(() => setStatus({ enabled: false, keyHint: null }));
  }, [courseId]);
  useEffect(load, [load]);

  const rotate = async () => {
    setErr(null);
    setCopied(false);
    try {
      const r = await api(`/courses/${courseId}/integration/key`, { method: 'POST' });
      setFreshKey(r.key);
      setStatus({ enabled: true, keyHint: r.keyHint, createdAt: r.createdAt });
    } catch (e) {
      setErr(e.message);
    }
  };

  const revoke = async () => {
    setErr(null);
    setFreshKey(null);
    try {
      await api(`/courses/${courseId}/integration/key`, { method: 'DELETE' });
      setStatus({ enabled: false, keyHint: null });
    } catch (e) {
      setErr(e.message);
    }
  };

  const copy = () => {
    navigator.clipboard?.writeText(freshKey ?? '');
    setCopied(true);
  };

  const curl = freshKey
    ? `curl -X POST ${window.location.origin}/api/integration/${courseId}/ingest \\\n  -H "x-integration-key: ${freshKey}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"activityId":"<activityId>","records":[{"email":"student@example.com","present":true}]}'`
    : '';

  return (
    <div className="mt-6 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-medium">Push Integration API</h2>
          <p className="text-xs muted mt-1 max-w-xl">
            External systems (e.g. Samagama) can feed data into this course's activities with a per-course API key.
            Pushed records flow through the same plugin ingest as manual/CSV imports, so awards stay idempotent.
          </p>
        </div>
        {status?.enabled ? (
          <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--green)]/20 text-success">
            enabled · key …{status.keyHint}
          </span>
        ) : (
          <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--panel)] muted">
            disabled
          </span>
        )}
      </div>

      {err && <p className="text-sm text-error">{err}</p>}

      <div className="flex flex-wrap gap-3">
        <button onClick={rotate} className="rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-dark)] text-white text-sm px-4 py-2">
          {status?.enabled ? 'Rotate key' : 'Generate API key'}
        </button>
        {status?.enabled && (
          <button onClick={revoke} className="rounded-lg border border-[var(--line)] text-sm px-4 py-2 hover:bg-[var(--panel)]">
            Revoke
          </button>
        )}
      </div>

      {freshKey && (
        <div className="rounded-lg border border-[var(--amber)] p-3 space-y-2">
          <p className="text-xs text-[var(--amber)] font-medium">
            Copy this key now — it is shown only once. Anyone with it can push into this course.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="text-sm bg-[var(--panel)] px-2 py-1 rounded break-all">{freshKey}</code>
            <button onClick={copy} className="text-xs rounded-md border border-[var(--line)] px-2 py-1 hover:bg-[var(--panel)]">
              {copied ? 'copied' : 'copy'}
            </button>
          </div>
          <pre className="text-xs bg-[var(--panel)] p-3 rounded overflow-x-auto whitespace-pre-wrap">{curl}</pre>
        </div>
      )}
    </div>
  );
}
