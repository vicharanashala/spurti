import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import CourseDetail from './pages/CourseDetail.jsx';
import AdminAnalytics from './pages/AdminAnalytics.jsx';
import AdminLtiPlatforms from './pages/AdminLtiPlatforms.jsx';
import LtiRedirect from './pages/LtiRedirect.jsx';

// Top-level gate: unauthenticated users see Login; authenticated users get the routed app.
// The /lti/redirect route lives BEFORE the gate so the LTI server-redirect can bootstrap
// a session (the user is "unauthenticated" until the token from the URL is consumed).
function App() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center bg-slate-50 dark:bg-slate-950 text-slate-400">Loading…</div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/lti/redirect" element={<LtiRedirect />} />
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/lti/redirect" element={<LtiRedirect />} />
      <Route path="/" element={<Dashboard />} />
      <Route path="/courses/:courseId" element={<CourseDetail />} />
      <Route path="/admin/analytics" element={<AdminAnalytics />} />
      <Route path="/admin/lti" element={<AdminLtiPlatforms />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
