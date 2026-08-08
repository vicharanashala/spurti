import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';

// LTI 1.3 launch entry. The server redirects here with ?token=&courseId= after a successful
// OIDC launch; we bootstrap the AuthContext and send the user to the course detail (or
// dashboard if courseId is missing).
export default function LtiRedirect() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { acceptLaunchToken } = useAuth();
  const [err, setErr] = useState(null);

  useEffect(() => {
    const token = params.get('token');
    const courseId = params.get('courseId');
    if (!token) {
      setErr('No launch token in URL');
      return;
    }
    acceptLaunchToken(token)
      .then(() => nav(courseId ? `/courses/${courseId}` : '/', { replace: true }))
      .catch((e) => setErr(e.message || 'Failed to start LTI session'));
  }, []);

  if (err) {
    return (
      <div className="min-h-screen grid place-items-center bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100">
        <div className="text-center space-y-2">
          <p className="text-sm text-rose-500">LTI launch failed: {err}</p>
          <button onClick={() => nav('/')} className="text-sm text-violet-600 hover:underline">
            Continue to login
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="min-h-screen grid place-items-center bg-slate-50 dark:bg-slate-950 text-slate-400">
      <p className="text-sm">Finishing your LMS launch…</p>
    </div>
  );
}
