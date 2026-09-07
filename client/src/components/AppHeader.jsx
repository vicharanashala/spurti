import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import ThemeToggle from './ThemeToggle.jsx';

const ROLE_STYLE = {
  admin: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  teacher: 'bg-[#e9f2f5] text-[#0f4d62] dark:bg-[#2196b5]/20 dark:text-[#2196b5]',
  student: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
};

export default function AppHeader() {
  const { user, logout } = useAuth();
  return (
    <header style={{ borderBottom: '1px solid var(--line)', background: 'var(--panel)' }} className="sticky top-0 z-10">
      <div className="page" style={{ padding: '0', minHeight: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 56 }}>
        <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none' }}>
          <div style={{ width: 36, height: 36, borderRadius: 8, background: 'var(--primary)', display: 'grid', placeItems: 'center', color: '#fff', fontWeight: 800, fontSize: 14 }}>SP</div>
          <span style={{ fontWeight: 700, color: 'var(--text)', fontSize: 16 }}>SPEngine</span>
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ color: 'var(--muted)', fontSize: 14 }} className="hidden sm:inline">{user.email}</span>
          <span className={`text-xs font-bold px-2.5 py-1 rounded-full uppercase tracking-wide ${ROLE_STYLE[user.role]}`}>{user.role}</span>
          <ThemeToggle />
          <button onClick={logout} className="secondary btn-sm">Sign out</button>
        </div>
      </div>
    </header>
  );
}

export { ROLE_STYLE };
