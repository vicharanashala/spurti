import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import ThemeToggle from './ThemeToggle.jsx';

const ROLE_STYLE = {
  admin: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  teacher: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  student: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
};

export default function AppHeader() {
  const { user, logout } = useAuth();
  return (
    <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-10">
      <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 grid place-items-center text-white font-bold text-sm">
            SP
          </div>
          <span className="font-semibold">SPEngine</span>
        </Link>
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline text-sm text-slate-500 dark:text-slate-400">{user.email}</span>
          <span className={`text-xs font-medium px-2 py-1 rounded-full ${ROLE_STYLE[user.role]}`}>{user.role}</span>
          <ThemeToggle />
          <button
            onClick={logout}
            className="text-sm rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}

export { ROLE_STYLE };
