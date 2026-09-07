const API = 'http://localhost:4000';

// ─── UI helpers ──────────────────────────────────────────────────────────────

// Login via the UI and wait for the dashboard.
export async function loginAs(page, email, password) {
  await page.goto('/');
  await page.waitForSelector('input[type="email"], input[placeholder*="email" i]', { timeout: 10000 });
  const emailInput = page.locator('input[type="email"], input[placeholder*="email" i]').first();
  const passInput = page.locator('input[type="password"]').first();
  await emailInput.fill(email);
  await passInput.fill(password);
  await page.locator('button[type="submit"], button').filter({ hasText: /sign in|log in|login/i }).first().click();
  await page.waitForURL('**/', { timeout: 10000 });
}

// Navigate into a course by title and wait for the tab bar.
export async function openCourse(page, title = 'Demo Course') {
  await page.locator('a, button').filter({ hasText: new RegExp(title, 'i') }).first().click();
  await page.waitForSelector('button', { timeout: 10000 });
}

// ─── API helpers ─────────────────────────────────────────────────────────────

async function api(method, path, token, body) {
  const opts = {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${API}${path}`, opts);
  if (!res.ok) throw new Error(`API ${method} ${path} failed: ${res.status}`);
  return res.json();
}

// Auth
export const getTeacherToken = () => api('POST', '/api/auth/login', null, { email: 'teacher@spengine.local', password: 'demo12345' }).then((d) => d.accessToken);
export const getStudentToken = () => api('POST', '/api/auth/login', null, { email: 'student1@spengine.local', password: 'demo12345' }).then((d) => d.accessToken);
export const getStudent2Token = () => api('POST', '/api/auth/login', null, { email: 'student2@spengine.local', password: 'demo12345' }).then((d) => d.accessToken);
export const getMe = (token) => api('GET', '/api/auth/me', token).then((d) => d.user);

// Courses
export const getTeacherCourses = (token) => api('GET', '/api/courses', token).then((d) => d.items);
export const getStudentCourses = (token) => api('GET', '/api/courses', token).then((d) => d.items);

// Find the Demo Course ID (teacher-owned, with students enrolled).
export async function getDemoCourseId() {
  const token = await getTeacherToken();
  const courses = await getTeacherCourses(token);
  const demo = courses.find((c) => c.title === 'Demo Course');
  return demo?._id;
}

// Achievements
export const getAchievements = (courseId, token) => api('GET', `/api/courses/${courseId}/achievements/me`, token);

// Milestones
export const listMilestones = (courseId, token) => api('GET', `/api/courses/${courseId}/milestones`, token);
export const createMilestone = (courseId, milestone, token) => api('POST', `/api/courses/${courseId}/milestones`, token, milestone);
export const patchMilestone = (courseId, milestoneId, body, token) => api('PATCH', `/api/courses/${courseId}/milestones/${milestoneId}`, token, body);
export const deleteMilestone = (courseId, milestoneId, token) => api('DELETE', `/api/courses/${courseId}/milestones/${milestoneId}`, token);

export async function deleteAllMilestones(courseId, token) {
  const { items } = await listMilestones(courseId, token);
  for (const m of items || []) {
    await deleteMilestone(courseId, m._id, token);
  }
}

// SP award
export const awardSp = (courseId, userId, amount, token) =>
  api('POST', `/api/courses/${courseId}/sp/award`, token, { userId, amount, reason: 'E2E test award' });

// Reset demo students' SP + achievements to the seed baseline so the achievements spec
// is idempotent across runs (see server/tests/reset-student-state.mjs). Must run from server/.
export function resetStudentState() {
  const { execFileSync } = require('node:child_process');
  const path = require('node:path');
  const serverDir = path.resolve(__dirname, '../../server');
  execFileSync(process.execPath, ['tests/reset-student-state.mjs'], { cwd: serverDir, stdio: 'inherit' });
}
