import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { getSocket } from '../lib/socket.js';
import AppHeader, { ROLE_STYLE } from '../components/AppHeader.jsx';
import TeacherActivities from '../components/TeacherActivities.jsx';
import StudentActivities from '../components/StudentActivities.jsx';
import StudentGoals from '../components/StudentGoals.jsx';
import Leaderboards from '../components/Leaderboards.jsx';
import Rewards from '../components/Rewards.jsx';
import SpandanConnector from '../components/SpandanConnector.jsx';
import VibeConnector from '../components/VibeConnector.jsx';
import ModuleSettings from '../components/ModuleSettings.jsx';
import CourseIntegration from '../components/CourseIntegration.jsx';
import CourseLti from '../components/CourseLti.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

function fmtDate(s) {
  return new Date(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function StudentSp({ courseId }) {
  const { user } = useAuth();
  const [sp, setSp] = useState(null);
  useEffect(() => {
    api(`/courses/${courseId}/sp/me`).then(setSp).catch(() => setSp({ error: true }));
  }, [courseId]);

  // Real-time SP updates
  useEffect(() => {
    const socket = getSocket();
    if (!socket || !user?.id) return;

    const handler = (payload) => {
      if (payload.courseId === courseId) {
        setSp((prev) => ({
          ...prev,
          balance: payload.balance,
          level: payload.level,
          transactions: [{ type: 'realtime', reason: 'Balance updated', amount: payload.balance - (prev?.balance ?? 0), createdAt: new Date().toISOString(), ...payload }],
        }));
      }
    };
    socket.on('sp:changed', handler);
    return () => socket.off('sp:changed', handler);
  }, [courseId, user?.id]);

  if (!sp) return <p className="text-sm text-slate-400">Loading SP…</p>;
  if (sp.error) return <p className="text-sm text-rose-500">Failed to load SP</p>;

  const span = sp.nextLevelAt - sp.level * 100;
  const into = sp.highestSpEver - sp.level * 100;
  const pct = Math.max(0, Math.min(100, span ? (into / span) * 100 : 0));
  return (
    <div className="grid sm:grid-cols-3 gap-4">
      <div className="sm:col-span-1 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white p-5">
        <p className="text-sm/none opacity-80">Your Spurti Points</p>
        <p className="text-4xl font-bold mt-2">{sp.balance}</p>
        <div className="mt-4">
          <div className="flex justify-between text-xs opacity-90">
            <span>Level {sp.level}</span>
            <span>{sp.nextLevelAt} SP → L{sp.level + 1}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-white/25 overflow-hidden">
            <div className="h-full bg-white rounded-full" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>
      <div className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="font-medium mb-2">Recent activity</h2>
        {sp.transactions.length === 0 && <p className="text-sm text-slate-400">No SP yet.</p>}
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
          {sp.transactions.map((t) => (
            <li key={t._id} className="py-2 flex items-center justify-between gap-3">
              <div className="min-w-0"><span className="capitalize">{t.type}</span>{t.reason && <span className="text-slate-400"> · {t.reason}</span>}</div>
              <div className="flex items-center gap-3 shrink-0">
                <span className={t.amount >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>{t.amount >= 0 ? '+' : ''}{t.amount}</span>
                <span className="text-xs text-slate-400 w-12 text-right">{fmtDate(t.createdAt)}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function MemberRow({ courseId, m, ownerId, onChange }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const award = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api(`/courses/${courseId}/sp/award`, { method: 'POST', body: { userId: m.userId, amount: Number(amount), reason: reason.trim() || undefined } });
      setOpen(false); setAmount(''); setReason(''); onChange();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  return (
    <li className="py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><span className="font-medium">{m.user.name}</span><span className="text-slate-400"> · {m.user.email}</span></div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-sm tabular-nums font-medium">{m.cachedSpBalance} SP</span>
          <span className="text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">L{m.level}</span>
          <span className={`text-xs px-2 py-0.5 rounded-full ${ROLE_STYLE[m.role]}`}>{m.role}</span>
          {m.role === 'student' && <button onClick={() => setOpen((v) => !v)} className="text-xs text-violet-600 dark:text-violet-400 hover:underline">{open ? 'cancel' : 'award'}</button>}
          {m.userId !== ownerId && <button onClick={() => onChange('remove', m.userId)} className="text-xs text-rose-500 hover:underline">remove</button>}
        </div>
      </div>
      {open && (
        <form onSubmit={award} className="mt-2 flex flex-wrap items-center gap-2 pl-1">
          <input type="number" min="1" required autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="SP" className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 text-sm" />
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" className="flex-1 min-w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 text-sm" />
          <button disabled={busy} className="rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-sm px-3 py-1.5">{busy ? '…' : 'Award'}</button>
          {err && <span className="text-xs text-rose-500">{err}</span>}
        </form>
      )}
    </li>
  );
}

function TeacherMembers({ courseId, members, ownerId, refresh }) {
  const [emails, setEmails] = useState('');
  const [role, setRole] = useState('student');
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);

  const enroll = async (e) => {
    e.preventDefault();
    setErr(null); setMsg(null);
    const list = emails.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
    if (!list.length) return;
    try {
      const r = await api(`/courses/${courseId}/members`, { method: 'POST', body: { emails: list, role } });
      const parts = [];
      if (r.enrolled.length) parts.push(`${r.enrolled.length} enrolled`);
      if (r.reactivated.length) parts.push(`${r.reactivated.length} reactivated`);
      if (r.alreadyMember.length) parts.push(`${r.alreadyMember.length} already members`);
      if (r.notFound.length) parts.push(`${r.notFound.length} not found (${r.notFound.join(', ')})`);
      setMsg(parts.join(' · ') || 'No changes');
      setEmails(''); refresh();
    } catch (e2) { setErr(e2.message); }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="font-medium mb-3">Enroll members</h2>
        <form onSubmit={enroll} className="space-y-2">
          <textarea className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-500" rows={2} placeholder="Emails, separated by comma/space/newline (must be registered users)" value={emails} onChange={(e) => setEmails(e.target.value)} />
          <div className="flex gap-2">
            <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm">
              <option value="student">Student</option><option value="teacher">Teacher</option>
            </select>
            <button className="rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2">Enroll</button>
          </div>
        </form>
        {msg && <p className="text-sm text-emerald-600 dark:text-emerald-400 mt-2">{msg}</p>}
        {err && <p className="text-sm text-rose-500 mt-2">{err}</p>}
      </div>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="font-medium mb-1">Members {members && `(${members.length})`}</h2>
        <p className="text-xs text-slate-400 mb-2">Award SP to students inline.</p>
        {!members && <p className="text-sm text-slate-400">Loading…</p>}
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
          {members?.map((m) => <MemberRow key={m._id} courseId={courseId} m={m} ownerId={ownerId} onChange={refresh} />)}
        </ul>
      </div>
    </div>
  );
}

export default function CourseDetail() {
  const { courseId } = useParams();
  const [data, setData] = useState(null);
  const [members, setMembers] = useState(null);
  const [tab, setTab] = useState(null);
  const [err, setErr] = useState(null);

  const loadCourse = useCallback(() => {
    api(`/courses/${courseId}`).then(setData).catch((e) => setErr(e.message));
  }, [courseId]);
  const loadMembers = useCallback(() => {
    api(`/courses/${courseId}/members?limit=200`).then((d) => setMembers(d.items)).catch(() => setMembers([]));
  }, [courseId]);
  useEffect(loadCourse, [loadCourse]);

  const isTeacher = data && (data.myRole === 'teacher' || data.myRole === 'admin');
  useEffect(() => {
    if (isTeacher) loadMembers();
  }, [isTeacher, loadMembers]);

  const refresh = useCallback(async (action, userId) => {
    if (action === 'remove') await api(`/courses/${courseId}/members/${userId}`, { method: 'DELETE' }).catch(() => {});
    loadMembers(); loadCourse();
  }, [courseId, loadMembers, loadCourse]);

  const enabled = data?.course?.enabledModules ?? [];
  const has = (k) => enabled.includes(k);
  const students = (members ?? []).filter((m) => m.role === 'student');

  // Build the tab set for this role, gated by enabled modules.
  const tabs = [];
  if (data) {
    if (isTeacher) {
      tabs.push({ key: 'members', label: 'Members' });
      if (has('attendance') || has('exitTicket') || has('generic')) tabs.push({ key: 'activities', label: 'Activities' });
      if (has('spandan') || has('vibe')) tabs.push({ key: 'connectors', label: 'Connectors' });
      if (has('leaderboards')) tabs.push({ key: 'leaderboards', label: 'Leaderboards' });
      if (has('rewards')) tabs.push({ key: 'rewards', label: 'Rewards' });
      tabs.push({ key: 'settings', label: 'Settings' });
      tabs.push({ key: 'integration', label: 'Integration' });
      tabs.push({ key: 'lti', label: 'LMS' });
    } else {
      tabs.push({ key: 'home', label: 'Home' });
      if (has('attendance') || has('exitTicket') || has('generic') || has('spandan') || has('vibe')) tabs.push({ key: 'activities', label: 'Activities' });
      if (has('leaderboards')) tabs.push({ key: 'leaderboards', label: 'Leaderboards' });
      if (has('rewards')) tabs.push({ key: 'rewards', label: 'Rewards' });
    }
  }
  useEffect(() => {
    if (tabs.length && !tabs.find((t) => t.key === tab)) setTab(tabs[0].key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs.map((t) => t.key).join(','), tab]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <AppHeader />
      <section className="max-w-4xl mx-auto px-6 py-6">
        <Link to="/" className="text-sm text-violet-600 dark:text-violet-400 hover:underline">← All courses</Link>

        {!data && !err && <p className="mt-4 text-sm text-slate-400">Loading…</p>}
        {err && !data && <p className="mt-4 text-sm text-rose-500">{err}</p>}

        {data && (
          <>
            <div className="mt-3 flex items-start justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold">{data.course.title}</h1>
                {data.course.description && <p className="text-slate-500 dark:text-slate-400 mt-1">{data.course.description}</p>}
                <p className="text-sm text-slate-400 mt-1">{data.memberCount.total} members · {data.memberCount.student} student(s)</p>
              </div>
              <span className={`text-xs font-medium px-2 py-1 rounded-full ${ROLE_STYLE[data.myRole] ?? ''}`}>{data.myRole}</span>
            </div>

            {/* Tab bar */}
            <div className="mt-5 border-b border-slate-200 dark:border-slate-800 flex gap-1 overflow-x-auto">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={`px-4 py-2 text-sm whitespace-nowrap border-b-2 -mb-px transition ${
                    tab === t.key
                      ? 'border-violet-600 text-violet-600 dark:text-violet-400 font-medium'
                      : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="mt-5">
              {tab === 'members' && <TeacherMembers courseId={courseId} members={members} ownerId={data.course.ownerId} refresh={refresh} />}
              {tab === 'activities' && isTeacher && <TeacherActivities courseId={courseId} students={students} enabledModules={enabled} />}
              {tab === 'connectors' && isTeacher && (
                <>
                  {has('spandan') && <SpandanConnector courseId={courseId} />}
                  {has('vibe') && <VibeConnector courseId={courseId} />}
                </>
              )}
              {tab === 'settings' && isTeacher && <ModuleSettings courseId={courseId} course={data.course} onSaved={loadCourse} />}
              {tab === 'integration' && isTeacher && <CourseIntegration courseId={courseId} />}
              {tab === 'lti' && isTeacher && <CourseLti courseId={courseId} />}

              {tab === 'home' && !isTeacher && (
                <div className="space-y-6">
                  <StudentSp courseId={courseId} />
                  {has('goals') && <StudentGoals courseId={courseId} />}
                </div>
              )}
              {tab === 'activities' && !isTeacher && <StudentActivities courseId={courseId} />}

              {tab === 'leaderboards' && <Leaderboards courseId={courseId} role={data.myRole} />}
              {tab === 'rewards' && <Rewards courseId={courseId} role={data.myRole} />}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
