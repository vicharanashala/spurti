import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSpChanged } from '../realtime/useSocket.js';
import AppHeader, { ROLE_STYLE } from '../components/AppHeader.jsx';
import TeacherActivities from '../components/TeacherActivities.jsx';
import StudentActivities from '../components/StudentActivities.jsx';
import StudentGoals from '../components/StudentGoals.jsx';
import Leaderboards from '../components/Leaderboards.jsx';
import Achievements from '../components/Achievements.jsx';
import SpBank from '../components/SpBank.jsx';
import JourneyStudent from '../components/JourneyStudent.jsx';
import TeacherMilestones from '../components/TeacherMilestones.jsx';
import TeacherAnnouncements from '../components/TeacherAnnouncements.jsx';
import StudentAnnouncements from '../components/StudentAnnouncements.jsx';
import SpandanConnector from '../components/SpandanConnector.jsx';
import VibeConnector from '../components/VibeConnector.jsx';
import FaqConnector from '../components/FaqConnector.jsx';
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

  // Real-time SP updates — only own balance changes (uses are filtered by course + user).
  // Prepend a keyed synthetic row instead of replacing the whole history, so the student's
  // real transaction list is preserved after a realtime event.
  useSpChanged(courseId, user?.id, (payload) => {
    setSp((prev) => ({
      ...prev,
      balance: payload.balance,
      level: payload.level,
      transactions: [
        {
          _id: `rt-${Date.now()}`,
          type: 'realtime',
          reason: 'Balance updated',
          amount: payload.balance - (prev?.balance ?? 0),
          createdAt: new Date().toISOString(),
        },
        ...(prev?.transactions ?? []),
      ],
    }));
  });

  if (!sp) return <p className="text-sm muted">Loading SP…</p>;
  if (sp.error) return <p className="text-sm text-error">Failed to load SP</p>;

  const span = sp.nextLevelAt - sp.level * 100;
  const into = sp.highestSpEver - sp.level * 100;
  const pct = Math.max(0, Math.min(100, span ? (into / span) * 100 : 0));
  return (
    <div className="grid sm:grid-cols-3 gap-4">
      <div className="sm:col-span-1 rounded-lg bg-gradient-to-br from-[#176b87] to-[#0f4d62] text-white p-5" style={{ boxShadow: '0 18px 60px rgba(23, 32, 51, 0.12)' }}>
        <p className="text-sm/none opacity-80">Your Spurti Points</p>
        <p className="text-4xl font-bold mt-2">{sp.balance}</p>
        <div className="mt-4">
          <div className="flex justify-between text-xs opacity-90">
            <span>Level {sp.level}</span>
            <span>{sp.nextLevelAt} SP → L{sp.level + 1}</span>
          </div>
          <div className="mt-1 h-2.5 rounded-full bg-white/25 overflow-hidden">
            <div className="h-full bg-white rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>
      <div className="sm:col-span-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-5" style={{ boxShadow: '0 18px 60px rgba(23, 32, 51, 0.12)' }}>
        <h2 className="font-bold mb-2">Recent activity</h2>
        {sp.transactions.length === 0 && <p className="text-sm muted">No SP yet.</p>}
        <ul className="divide-y divide-[var(--line)] text-sm">
          {sp.transactions.map((t) => (
            <li key={t._id} className="py-2 flex items-center justify-between gap-3">
              <div className="min-w-0"><span className="capitalize">{t.type}</span>{t.reason && <span className="muted"> · {t.reason}</span>}</div>
              <div className="flex items-center gap-3 shrink-0">
                <span className={t.amount >= 0 ? 'text-success font-bold' : 'text-error font-bold'}>{t.amount >= 0 ? '+' : ''}{t.amount}</span>
                <span className="text-xs muted w-12 text-right">{fmtDate(t.createdAt)}</span>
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
  const [history, setHistory] = useState(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const award = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api(`/courses/${courseId}/sp/award`, { method: 'POST', body: { userId: m.userId, amount: Number(amount), reason: reason.trim() } });
      setOpen(false); setAmount(''); setReason(''); onChange();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  const toggleHistory = async () => {
    if (history) { setHistory(null); return; }
    const d = await api(`/courses/${courseId}/sp/members/${m.userId}`);
    setHistory(d.transactions);
  };

  return (
    <li className="py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><span className="font-bold">{m.user.name}</span><span className="muted"> · {m.user.email}</span></div>
        <div className="flex items-center gap-2 shrink-0">
          <button onClick={toggleHistory} className="text-sm tabular-nums font-bold text-primary hover:underline cursor-pointer bg-transparent border-0 p-0">{m.cachedSpBalance} SP</button>
          <span className="text-xs px-1.5 py-0.5 rounded bg-[var(--line)] font-bold">L{m.level}</span>
          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${ROLE_STYLE[m.role]}`}>{m.role}</span>
          {m.role === 'student' && <button onClick={() => setOpen((v) => !v)} className="secondary btn-xs">{open ? 'Cancel' : 'Award SP'}</button>}
          {m.userId !== ownerId && <button onClick={() => onChange('remove', m.userId)} className="btn-danger btn-xs">Remove</button>}
        </div>
      </div>
      {history && (
        <div className="mt-2 ml-4 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3 text-sm">
          {history.length === 0 && <p className="muted">No transactions yet.</p>}
          <ul className="divide-y divide-[var(--line)]">
            {history.map((t) => (
              <li key={t._id} className="py-1.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="capitalize">{t.type}</span>
                  {t.reason && <span className="muted"> · {t.reason}</span>}
                </div>
                <span className={t.amount >= 0 ? 'text-success font-bold' : 'text-error font-bold'}>{t.amount >= 0 ? '+' : ''}{t.amount}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {open && (
        <form onSubmit={award} className="mt-2 flex flex-wrap items-center gap-2 pl-1">
          <input type="number" min="1" required autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="SP" className="w-20 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-1.5 text-sm" />
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" required className="flex-1 min-w-40 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-1.5 text-sm" />
          <button disabled={busy} className="btn-primary btn-sm">{busy ? '…' : 'Award'}</button>
          {err && <span className="text-xs text-error">{err}</span>}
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
      <div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-5" style={{ boxShadow: 'var(--shadow)' }}>
        <h2 className="font-bold mb-3">Enroll members</h2>
        <form onSubmit={enroll} className="space-y-2">
          <textarea className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus-ring" rows={2} placeholder="Emails, separated by comma/space/newline (must be registered users)" value={emails} onChange={(e) => setEmails(e.target.value)} />
          <div className="flex gap-2">
            <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-sm">
              <option value="student">Student</option><option value="teacher">Teacher</option>
            </select>
            <button className="btn-primary btn-sm">Enroll</button>
          </div>
        </form>
        {msg && <p className="text-sm text-success mt-2">{msg}</p>}
        {err && <p className="text-sm text-error mt-2">{err}</p>}
      </div>
      <div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-5" style={{ boxShadow: 'var(--shadow)' }}>
        <h2 className="font-bold mb-1">Members {members && `(${members.length})`}</h2>
        <p className="text-xs muted mb-2">Award SP to students inline.</p>
        {!members && <p className="text-sm muted">Loading…</p>}
        <ul className="divide-y divide-[var(--line)] text-sm">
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
  const [modules, setModules] = useState([]);
  const [tab, setTab] = useState(null);
  const [err, setErr] = useState(null);

  const loadCourse = useCallback(() => {
    api(`/courses/${courseId}`).then(setData).catch((e) => setErr(e.message));
  }, [courseId]);
  const loadMembers = useCallback(() => {
    api(`/courses/${courseId}/members?limit=200`).then((d) => setMembers(d.items)).catch(() => setMembers([]));
  }, [courseId]);
  // Module catalog (category metadata) — drives tab gating so we never re-hard-code keys
  // that live in the registry/catalog (see 1ca303e: plugin keys must come from MODULE_CATALOG).
  useEffect(() => {
    api('/modules').then((d) => setModules(d.modules ?? [])).catch(() => {});
  }, []);
  // Reset per-course state when navigating between courses (same component stays mounted),
  // so stale data from the previous course never flashes or leaks into the new view.
  useEffect(() => {
    setData(null); setMembers(null); setTab(null); setErr(null);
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
  const hasModule = (key) => enabled.includes(key);
  // A module key → its catalog category (or null if not in the catalog).
  const categoryOf = (key) => modules.find((m) => m.key === key)?.category ?? null;
  // All enabled module keys that belong to a given catalog category.
  const enabledByCategory = (cat) => enabled.filter((k) => categoryOf(k) === cat && modules.some((m) => m.key === k && m.status === 'available'));
  const students = (members ?? []).filter((m) => m.role === 'student');

  // Build the tab set for this role, gated by enabled modules (driven from MODULE_CATALOG
  // categories, not hard-coded plugin keys).
  const tabs = [];
  if (data) {
    const activityModules = enabledByCategory('activity');
    const connectorModules = enabledByCategory('connector');
    if (isTeacher) {
      tabs.push({ key: 'members', label: 'Members' });
      if (activityModules.length) tabs.push({ key: 'activities', label: 'Activities' });
      if (connectorModules.length) tabs.push({ key: 'connectors', label: 'Connectors' });
      if (hasModule('leaderboards')) tabs.push({ key: 'leaderboards', label: 'Leaderboards' });
      if (hasModule('achievements')) tabs.push({ key: 'achievements', label: 'Achievements' });
      if (hasModule('journey')) tabs.push({ key: 'journey', label: 'Journey' });
      if (hasModule('goals')) tabs.push({ key: 'milestones', label: 'Milestones' });
      if (hasModule('announcements')) tabs.push({ key: 'announcements', label: 'Announcements' });
      tabs.push({ key: 'settings', label: 'Settings' });
      tabs.push({ key: 'integration', label: 'Integration' });
      tabs.push({ key: 'lti', label: 'LMS' });
    } else {
      tabs.push({ key: 'home', label: 'Home' });
      // Students see activity + connector activities in one Activities tab.
      if (activityModules.length || connectorModules.length) tabs.push({ key: 'activities', label: 'Activities' });
      if (hasModule('leaderboards')) tabs.push({ key: 'leaderboards', label: 'Leaderboards' });
      if (hasModule('achievements')) tabs.push({ key: 'achievements', label: 'Achievements' });
      if (hasModule('journey')) tabs.push({ key: 'journey', label: 'Journey' });
      if (hasModule('spBank')) tabs.push({ key: 'spBank', label: 'SP Bank' });
      if (hasModule('announcements')) tabs.push({ key: 'announcements', label: 'Announcements' });
    }
  }
  useEffect(() => {
    if (tabs.length && !tabs.find((t) => t.key === tab)) setTab(tabs[0].key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs.map((t) => t.key).join(','), tab]);

  return (
    <div className="bg-[var(--bg)]">
      <AppHeader />
      <div className="page">
        <Link to="/" className="secondary btn-xs" style={{ marginBottom: 12 }}>← Dashboard</Link>

        {!data && !err && <p className="muted">Loading…</p>}
        {err && !data && <p className="error">{err}</p>}

        {data && (
          <>
            <div className="mt-3 flex items-start justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold">{data.course.title}</h1>
                {data.course.description && <p className="muted mt-1">{data.course.description}</p>}
                <p className="text-sm muted mt-1">{data.memberCount.total} members · {data.memberCount.student} student(s)</p>
              </div>
              <span className={`text-xs font-medium px-2 py-1 rounded-full ${ROLE_STYLE[data.myRole] ?? ''}`}>{data.myRole}</span>
            </div>

            {/* Announcements banner — visible immediately on course open */}
            {hasModule('announcements') && !isTeacher && <div className="mt-4"><StudentAnnouncements courseId={courseId} compact /></div>}
            {hasModule('announcements') && isTeacher && <div className="mt-4"><TeacherAnnouncements courseId={courseId} compact /></div>}

            {/* Tab bar */}
            <div className="mt-5 border-b border-[var(--line)] flex gap-1 overflow-x-auto">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={`px-4 py-2 text-sm whitespace-nowrap border-b-2 -mb-px transition font-bold ${
                    tab === t.key
                      ? 'border-[var(--primary)] text-primary'
                      : 'border-transparent muted hover:text-primary'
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
                  {hasModule('spandan') && <SpandanConnector courseId={courseId} />}
                  {hasModule('vibe') && <VibeConnector courseId={courseId} />}
                  {hasModule('faq') && <FaqConnector courseId={courseId} />}
                </>
              )}
              {tab === 'settings' && isTeacher && <ModuleSettings courseId={courseId} course={data.course} onSaved={loadCourse} />}
              {tab === 'integration' && isTeacher && <CourseIntegration courseId={courseId} />}
              {tab === 'lti' && isTeacher && <CourseLti courseId={courseId} />}
              {tab === 'milestones' && isTeacher && <TeacherMilestones courseId={courseId} />}
              {tab === 'announcements' && isTeacher && <TeacherAnnouncements courseId={courseId} />}
              {tab === 'announcements' && !isTeacher && <StudentAnnouncements courseId={courseId} />}

              {tab === 'home' && !isTeacher && (
                <div className="space-y-6">
                  <StudentSp courseId={courseId} />
                  {hasModule('goals') && <StudentGoals courseId={courseId} />}
                </div>
              )}
              {tab === 'activities' && !isTeacher && <StudentActivities courseId={courseId} />}

              {tab === 'leaderboards' && <Leaderboards courseId={courseId} role={data.myRole} />}
              {tab === 'achievements' && <Achievements courseId={courseId} role={data.myRole} />}
              {tab === 'spBank' && !isTeacher && <SpBank courseId={courseId} />}
              {tab === 'journey' && <JourneyStudent courseId={courseId} />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
