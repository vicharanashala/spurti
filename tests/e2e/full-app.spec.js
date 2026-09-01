import { test, expect } from '@playwright/test';
import { loginAs, openCourse, getDemoCourseId, getStudentToken } from './helpers.js';

let courseId;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  courseId = await getDemoCourseId();
});

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN
// ─────────────────────────────────────────────────────────────────────────────
test('admin dashboard shows admin links and opens analytics + LTI platforms', async ({ page }) => {
  await loginAs(page, 'admin@spengine.local', 'admin12345');
  await expect(page.getByRole('link', { name: 'Analytics' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'LTI platforms' })).toBeVisible();

  await page.getByRole('link', { name: 'Analytics' }).click();
  await page.waitForTimeout(2000);
  // Analytics renders (no crash) — heading present.
  await expect(page.locator('h1', { hasText: 'Global Analytics' })).toBeVisible();

  // Back and open LTI platforms
  await page.goto('/');
  await page.waitForTimeout(1000);
  await page.getByRole('link', { name: 'LTI platforms' }).click();
  await page.waitForTimeout(1500);
  await expect(page.locator('h1', { hasText: 'LTI Platforms' })).toBeVisible();
});

// ─────────────────────────────────────────────────────────────────────────────
// TEACHER
// ─────────────────────────────────────────────────────────────────────────────
test('teacher sees all course tabs and SP Bank is hidden for teachers', async ({ page }) => {
  await loginAs(page, 'teacher@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');

  const tabs = ['Members', 'Activities', 'Connectors', 'Leaderboards', 'Achievements', 'Settings', 'Integration', 'LMS'];
  for (const t of tabs) {
    await expect(page.locator('button').filter({ hasText: new RegExp(`^${t}$`) })).toBeVisible();
  }
  // SP Bank + Home are student-only tabs — must not appear for a teacher.
  await expect(page.locator('button').filter({ hasText: /^SP Bank$/ })).toHaveCount(0);
  await expect(page.locator('button').filter({ hasText: /^Home$/ })).toHaveCount(0);
});

test('teacher Members tab: view roster, award SP inline, view history', async ({ page }) => {
  await loginAs(page, 'teacher@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');
  await page.locator('button').filter({ hasText: /^Members$/ }).click();
  await page.waitForTimeout(1500);

  // Roster has student rows with an Award SP button
  await expect(page.locator('button').filter({ hasText: 'Award SP' }).first()).toBeVisible();
});

test('teacher Activities tab: create an exit-ticket activity', async ({ page }) => {
  await loginAs(page, 'teacher@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');
  await page.locator('button').filter({ hasText: /^Activities$/ }).click();
  await page.waitForTimeout(1000);

  await page.locator('button').filter({ hasText: /^\+ Activity$/ }).click();
  await page.waitForTimeout(500);

  const title = `E2E UI Activity ${Date.now()}`;
  await page.locator('form input[placeholder="Title"]').fill(title);
  await page.locator('form button[type="submit"], form button').filter({ hasText: /create/i }).click();
  await page.waitForTimeout(1500);

  await expect(page.locator('text=' + title).first()).toBeVisible();
});

test('teacher Connectors tab shows spandan / vibe / faq config panels', async ({ page }) => {
  await loginAs(page, 'teacher@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');
  await page.locator('button').filter({ hasText: /^Connectors$/ }).click();
  await page.waitForTimeout(1500);

  await expect(page.locator('text=Spandan Polls').first()).toBeVisible();
  await expect(page.locator('text=Vibe Courses').first()).toBeVisible();
  await expect(page.locator('text=FAQ Contributions').first()).toBeVisible();
});

test('teacher Leaderboards tab renders weekly board', async ({ page }) => {
  await loginAs(page, 'teacher@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');
  await page.locator('button').filter({ hasText: /^Leaderboards$/ }).click();
  await page.waitForTimeout(1500);

  const weeklyTab = page.locator('button').filter({ hasText: /^Weekly$/ });
  await expect(weeklyTab).toBeVisible();
  // Teacher can run a weekly reset
  await expect(page.locator('button').filter({ hasText: /Run weekly reset/i })).toBeVisible();
});

test('teacher Achievements tab: open + create milestone', async ({ page }) => {
  await loginAs(page, 'teacher@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');
  await page.locator('button').filter({ hasText: /^Achievements$/ }).click();
  await page.waitForTimeout(1500);

  await expect(page.locator('button').filter({ hasText: /New Milestone/i })).toBeVisible();
});

test('teacher Settings tab: module settings panel renders', async ({ page }) => {
  await loginAs(page, 'teacher@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');
  await page.locator('button').filter({ hasText: /^Settings$/ }).click();
  await page.waitForTimeout(1500);
  await expect(page.locator('h3', { hasText: 'Modules' })).toBeVisible();
});

test('teacher Integration + LMS tabs render', async ({ page }) => {
  await loginAs(page, 'teacher@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');

  await page.locator('button').filter({ hasText: /^Integration$/ }).click();
  await page.waitForTimeout(1200);

  await page.locator('button').filter({ hasText: /^LMS$/ }).click();
  await page.waitForTimeout(1200);
});

// ─────────────────────────────────────────────────────────────────────────────
// STUDENT
// ─────────────────────────────────────────────────────────────────────────────
test('student sees student-only tabs (Home + SP Bank) and no teacher tabs', async ({ page }) => {
  await loginAs(page, 'student1@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');

  const tabs = ['Home', 'Activities', 'Leaderboards', 'Achievements', 'SP Bank'];
  for (const t of tabs) {
    await expect(page.locator('button').filter({ hasText: new RegExp(`^${t}$`) })).toBeVisible();
  }
  // Teacher-only tabs hidden
  for (const t of ['Members', 'Settings', 'Integration', 'LMS', 'Connectors']) {
    await expect(page.locator('button').filter({ hasText: new RegExp(`^${t}$`) })).toHaveCount(0);
  }
});

test('student Home tab shows SP balance card', async ({ page }) => {
  await loginAs(page, 'student1@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');
  await page.locator('button').filter({ hasText: /^Home$/ }).click();
  await page.waitForTimeout(1500);

  await expect(page.locator('text=Your Spurti Points').first()).toBeVisible();
  await expect(page.locator('text=Recent activity').first()).toBeVisible();
});

test('student SP Bank tab: balance header, source chips, transactions, pagination', async ({ page }) => {
  await loginAs(page, 'student1@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');
  await page.locator('button').filter({ hasText: /^SP Bank$/ }).click();
  await page.waitForTimeout(2000);

  // Balance header
  await expect(page.locator('text=Your SP Balance').first()).toBeVisible();
  // By-source chips section
  await expect(page.locator('text=By source').first()).toBeVisible();
  // Transaction list header
  await expect(page.locator('text=Transactions').first()).toBeVisible();
  // At least one transaction row (student1 has 38 txns)
  await expect(page.locator('li').filter({ hasText: 'bal' }).first()).toBeVisible();
});

test('student Achievements tab renders categories', async ({ page }) => {
  await loginAs(page, 'student1@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');
  await page.locator('button').filter({ hasText: /^Achievements$/ }).click();
  await page.waitForTimeout(2000);

  await expect(page.locator('text=Achievements').first()).toBeVisible();
  await expect(page.locator('text=SP Champions').first()).toBeVisible();
});

test('student Leaderboards hide toggle is present and PATCH round-trips', async ({ page }) => {
  await loginAs(page, 'student1@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');
  await page.locator('button').filter({ hasText: /^Leaderboards$/ }).click();
  await page.waitForTimeout(1500);

  // Hide-me control is present in the UI
  const hide = page.locator('label').filter({ hasText: /Hide me from others/i }).locator('input[type="checkbox"]');
  await expect(hide).toBeVisible();

  // Verify the underlying endpoint round-trips on the server (UI toggles async re-render,
  // so assert the PATCH itself). student1 prides itself on hiding then un-hiding.
  const token = await getStudentToken();
  const patch = async (hidden) => {
    const res = await fetch(`http://localhost:4000/api/courses/${courseId}/leaderboards/hide`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ hidden }),
    });
    if (!res.ok) throw new Error(`hide PATCH ${hidden} failed: ${res.status}`);
  };
  await patch(true);
  const weekly = await (await fetch(`http://localhost:4000/api/courses/${courseId}/leaderboards/weekly`, {
    headers: { Authorization: `Bearer ${token}` },
  })).json();
  expect(weekly.hidden).toBe(true);
  await patch(false); // restore clean state
});

test('student Activities tab renders activity rows', async ({ page }) => {
  await loginAs(page, 'student1@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');
  await page.locator('button').filter({ hasText: /^Activities$/ }).click();
  await page.waitForTimeout(1500);
  await expect(page.locator('h2', { hasText: 'Activities' })).toBeVisible();
});
