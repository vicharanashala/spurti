import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

const DEMO = [
  { label: 'Admin', email: 'admin@spengine.local', password: 'admin12345' },
  { label: 'Teacher', email: 'teacher@spengine.local', password: 'demo12345' },
  { label: 'Student', email: 'student1@spengine.local', password: 'demo12345' },
];

export default function Login() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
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
      navigate('/');
    } catch (err) {
      setError(err.details ? Object.values(err.details).flat().join(', ') : err.message);
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = (d) => setForm((f) => ({ ...f, email: d.email, password: d.password }));

  return (
    <main className="relative min-h-screen bg-[var(--bg)] flex items-center justify-center p-6">
      <div style={{ position: 'absolute', top: 16, right: 16 }}>
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md rounded-lg border border-[var(--line)] bg-[var(--panel)] p-8" style={{ boxShadow: '0 18px 60px rgba(23, 32, 51, 0.12)' }}>
        <div className="flex items-center gap-3 mb-6">
          <div className="h-10 w-10 rounded-lg bg-[#176b87] grid place-items-center text-white font-bold">
            SP
          </div>
          <div>
            <h1 className="text-xl font-bold leading-tight">SPEngine</h1>
            <p className="text-sm muted">{mode === 'login' ? 'Sign in' : 'Create account'}</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === 'register' && (
            <input
              className="w-full focus-ring"
              placeholder="Full name"
              value={form.name}
              onChange={set('name')}
              required
            />
          )}
          <input
            className="w-full focus-ring"
            placeholder="Email"
            type="email"
            value={form.email}
            onChange={set('email')}
            required
          />
          <input
            className="w-full focus-ring"
            placeholder="Password"
            type="password"
            value={form.password}
            onChange={set('password')}
            required
          />
          {mode === 'register' && (
            <select
              className="w-full focus-ring"
              value={form.role}
              onChange={set('role')}
            >
              <option value="student">Student</option>
              <option value="teacher">Teacher</option>
            </select>
          )}

          {error && <p className="text-sm text-error font-bold">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="primary w-full"
          >
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <button
          className="secondary w-full mt-3"
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login');
            setError(null);
          }}
        >
          {mode === 'login' ? "No account? Register" : 'Have an account? Sign in'}
        </button>

        {mode === 'login' && (
          <div className="mt-6 border-t border-[var(--line)] pt-4">
            <p className="text-xs muted font-bold mb-2 text-center">Demo accounts (click to fill):</p>
            <div className="flex gap-2">
              {DEMO.map((d) => (
                <button
                  key={d.label}
                  onClick={() => fillDemo(d)}
                  className="secondary flex-1 btn-sm"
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
