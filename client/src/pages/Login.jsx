import { useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

const DEMO = [
  { label: 'Admin', email: 'admin@spengine.local', password: 'admin12345' },
  { label: 'Teacher', email: 'teacher@spengine.local', password: 'demo12345' },
  { label: 'Student', email: 'student1@spengine.local', password: 'demo12345' },
];

export default function Login() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'student' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') await login(form.email, form.password);
      else await register({ name: form.name, email: form.email, password: form.password, role: form.role });
    } catch (err) {
      setError(err.details ? `${err.message}` : err.message);
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = (d) => setForm((f) => ({ ...f, email: d.email, password: d.password }));

  return (
    <main className="relative min-h-screen bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100 flex items-center justify-center p-6">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 grid place-items-center text-white font-bold">
            SP
          </div>
          <div>
            <h1 className="text-xl font-semibold leading-tight">SPEngine</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">{mode === 'login' ? 'Sign in' : 'Create account'}</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === 'register' && (
            <input
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-500"
              placeholder="Full name"
              value={form.name}
              onChange={set('name')}
              required
            />
          )}
          <input
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-500"
            placeholder="Email"
            type="email"
            value={form.email}
            onChange={set('email')}
            required
          />
          <input
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-500"
            placeholder="Password"
            type="password"
            value={form.password}
            onChange={set('password')}
            required
          />
          {mode === 'register' && (
            <select
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-500"
              value={form.role}
              onChange={set('role')}
            >
              <option value="student">Student</option>
              <option value="teacher">Teacher</option>
            </select>
          )}

          {error && <p className="text-sm text-rose-500">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-sm font-medium py-2.5 transition"
          >
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <button
          className="mt-4 text-sm text-violet-600 dark:text-violet-400 hover:underline"
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login');
            setError(null);
          }}
        >
          {mode === 'login' ? "No account? Register" : 'Have an account? Sign in'}
        </button>

        {mode === 'login' && (
          <div className="mt-6 border-t border-slate-200 dark:border-slate-800 pt-4">
            <p className="text-xs text-slate-400 mb-2">Demo accounts (click to fill):</p>
            <div className="flex gap-2">
              {DEMO.map((d) => (
                <button
                  key={d.label}
                  onClick={() => fillDemo(d)}
                  className="flex-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
