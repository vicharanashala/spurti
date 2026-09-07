import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { api } from '../lib/api.js';
import AppHeader, { ROLE_STYLE } from '../components/AppHeader.jsx';
import ModuleChecklist from '../components/ModuleChecklist.jsx';

function CourseCard({ course }) {
  const mc = course.memberCount ?? { total: 0, student: 0, teacher: 0 };
  return (
    <Link
      to={`/courses/${course.id ?? course._id}`}
      className="panel"
      style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <h3 style={{ fontWeight: 700, margin: 0 }}>{course.title}</h3>
        {course.myRole && (
          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${ROLE_STYLE[course.myRole] ?? ''}`}>
            {course.myRole}
          </span>
        )}
      </div>
      {course.description && <p className="muted" style={{ marginTop: 4, fontSize: 14, lineHeight: 1.5 }}>{course.description}</p>}
      <p className="muted" style={{ marginTop: 12, fontSize: 12 }}>
        {mc.total} member{mc.total === 1 ? '' : 's'} · {mc.student} student{mc.student === 1 ? '' : 's'}
      </p>
    </Link>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [courses, setCourses] = useState(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [modules, setModules] = useState(['attendance', 'leaderboards', 'goals', 'achievements']);
  const [err, setErr] = useState(null);
  const canCreate = user.role === 'teacher' || user.role === 'admin';
  const isAdmin = user.role === 'admin';

  const load = useCallback(() => {
    api('/courses')
      .then((d) => setCourses(d.items))
      .catch(() => setCourses([]));
  }, []);
  useEffect(load, [load]);

  const create = async (e) => {
    e.preventDefault();
    setErr(null);
    try {
      await api('/courses', { method: 'POST', body: { title: title.trim(), enabledModules: modules } });
      setTitle('');
      setCreating(false);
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
            <h1>Welcome, {user.name.split(' ')[0]} 👋</h1>
            <p className="eyebrow">Your courses</p>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {isAdmin && (
              <Link to="/admin/analytics" className="secondary">Analytics</Link>
            )}
            {isAdmin && (
              <Link to="/admin/lti" className="secondary">LTI platforms</Link>
            )}
            {canCreate && (
              <button onClick={() => setCreating((v) => !v)} className="primary">
                {creating ? 'Cancel' : '+ New course'}
              </button>
            )}
          </div>
        </div>

        {creating && (
          <form onSubmit={create} className="panel admin-box">
            <input
              autoFocus
              placeholder="Course title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              style={{ width: '100%' }}
            />
            <div>
              <p style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>Modules for this course</p>
              <p className="muted" style={{ fontSize: 12, marginBottom: 12 }}>SP points &amp; the student dashboard are always on. Pick what else to enable — you can change this later in Settings.</p>
              <ModuleChecklist value={modules} onChange={setModules} />
            </div>
            {err && <p className="error">{err}</p>}
            <button className="primary" style={{ justifySelf: 'start' }}>Create course</button>
          </form>
        )}

        {!creating && (
          <div className="info-grid" style={{ marginTop: 24 }}>
            {courses === null && <p className="muted">Loading…</p>}
            {courses?.length === 0 && (
              <p className="muted">
                {canCreate ? 'No courses yet — create your first one.' : 'You are not enrolled in any courses yet.'}
              </p>
            )}
            {courses?.map((c) => (
              <CourseCard key={c.id ?? c._id} course={c} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
