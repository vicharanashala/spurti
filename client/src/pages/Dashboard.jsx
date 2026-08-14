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
      className="block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:shadow-md hover:border-violet-300 dark:hover:border-violet-700 transition"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-medium">{course.title}</h3>
        {course.myRole && (
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${ROLE_STYLE[course.myRole] ?? ''}`}>
            {course.myRole}
          </span>
        )}
      </div>
      {course.description && <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{course.description}</p>}
      <p className="text-xs text-slate-400 mt-3">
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
  const [modules, setModules] = useState(['attendance', 'leaderboards', 'goals', 'rewards']);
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
    <div className="min-h-screen bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <AppHeader />
      <section className="max-w-4xl mx-auto px-6 py-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Welcome, {user.name.split(' ')[0]} 👋</h1>
            <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm">Your courses</p>
          </div>
          <div className="flex items-center gap-3">
            {isAdmin && (
              <Link to="/admin/analytics" className="text-sm rounded-lg border border-violet-300 dark:border-violet-600 text-violet-600 dark:text-violet-400 px-3 py-2 hover:bg-violet-50 dark:hover:bg-violet-500/10">
                Analytics
              </Link>
            )}
            {isAdmin && (
              <Link to="/admin/lti" className="text-sm rounded-lg border border-violet-300 dark:border-violet-600 text-violet-600 dark:text-violet-400 px-3 py-2 hover:bg-violet-50 dark:hover:bg-violet-500/10">
                LTI platforms
              </Link>
            )}
            {canCreate && (
            <button
              onClick={() => setCreating((v) => !v)}
              className="rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2 transition"
            >
              {creating ? 'Cancel' : '+ New course'}
            </button>
          )}
          </div>
        </div>

        {creating && (
          <form onSubmit={create} className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <input
              autoFocus
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-500"
              placeholder="Course title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
            <div>
              <p className="text-sm font-medium mb-2">Modules for this course</p>
              <p className="text-xs text-slate-400 mb-3">SP points &amp; the student dashboard are always on. Pick what else to enable — you can change this later in Settings.</p>
              <ModuleChecklist value={modules} onChange={setModules} />
            </div>
            {err && <p className="text-sm text-rose-500">{err}</p>}
            <button className="rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2">Create course</button>
          </form>
        )}

        <div className="mt-6 grid sm:grid-cols-2 gap-4">
          {courses === null && <p className="text-sm text-slate-400">Loading…</p>}
          {courses?.length === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {canCreate ? 'No courses yet — create your first one.' : 'You are not enrolled in any courses yet.'}
            </p>
          )}
          {courses?.map((c) => (
            <CourseCard key={c.id ?? c._id} course={c} />
          ))}
        </div>
      </section>
    </div>
  );
}
