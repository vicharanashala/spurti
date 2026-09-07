import { test, expect } from '@playwright/test';
import {
  loginAs, openCourse, getDemoCourseId, getTeacherToken, getStudentToken,
  getStudent2Token, getMe, getAchievements, createMilestone,
  deleteAllMilestones, listMilestones, awardSp, resetStudentState,
} from './helpers.js';

let courseId;
let teacherToken;
let studentToken;
let student2Token;
let studentId;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  courseId = await getDemoCourseId();
  teacherToken = await getTeacherToken();
  studentToken = await getStudentToken();
  student2Token = await getStudent2Token();
  const me = await getMe(studentToken);
  studentId = me.id;
  // Clean up any custom milestones from prior runs.
  await deleteAllMilestones(courseId, teacherToken);
  // Reset demo students' SP + achievement state so the spec is idempotent across runs.
  resetStudentState();
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. Old rewards store is completely gone
// ─────────────────────────────────────────────────────────────────────────────
test('old rewards store is completely removed — teacher view', async ({ page }) => {
  await loginAs(page, 'teacher@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');

  // No "Rewards" tab inside the course
  const rewardsTab = page.locator('button').filter({ hasText: /^Rewards$/i });
  await expect(rewardsTab).toHaveCount(0);

  // "Achievements" tab is present
  const achTab = page.locator('button').filter({ hasText: /^Achievements$/i });
  await expect(achTab).toHaveCount(1);
});

test('old rewards store is completely removed — student view', async ({ page }) => {
  await loginAs(page, 'student1@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');

  const rewardsTab = page.locator('button').filter({ hasText: /^Rewards$/i });
  await expect(rewardsTab).toHaveCount(0);

  const achTab = page.locator('button').filter({ hasText: /^Achievements$/i });
  await expect(achTab).toHaveCount(1);
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Student sees built-in achievement categories
// ─────────────────────────────────────────────────────────────────────────────
test('student sees built-in achievement categories', async ({ page }) => {
  await loginAs(page, 'student1@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');

  // Click the Achievements tab
  const achTab = page.locator('button').filter({ hasText: /^Achievements$/i });
  await achTab.click();
  await page.waitForTimeout(2000);

  // Should see the heading and earned count
  await expect(page.locator('h2:has-text("Achievements")')).toBeVisible();
  await expect(page.locator('.text-sm.muted:has-text("earned")').first()).toBeVisible();

  // Built-in categories
  await expect(page.locator('h3:has-text("Levels")')).toBeVisible();
  await expect(page.locator('h3:has-text("Spurti Points")')).toBeVisible();
  await expect(page.locator('h3:has-text("Activities")')).toBeVisible();
  await expect(page.locator('h3:has-text("Goals")')).toBeVisible();

  // Champion categories
  await expect(page.locator('h3:has-text("SP Champions")')).toBeVisible();
  await expect(page.locator('h3:has-text("Attendance Champions")')).toBeVisible();
  await expect(page.locator('h3:has-text("Poll Champions")')).toBeVisible();

  // SRL philosophy text
  await expect(page.locator('text=No purchase needed')).toBeVisible();
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Teacher creates a custom milestone via UI
// ─────────────────────────────────────────────────────────────────────────────
test('teacher can create a custom milestone via UI', async ({ page }) => {
  await loginAs(page, 'teacher@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');

  const achTab = page.locator('button').filter({ hasText: /^Achievements$/i });
  await achTab.click();
  await page.waitForTimeout(1000);

  await expect(page.getByRole('heading', { name: 'Course Milestones' })).toBeVisible();
  await page.locator('button').filter({ hasText: '+ New Milestone' }).click();

  // Fill in the form — title is first input in the form
  const form = page.locator('form');
  await form.locator('input').first().fill('Star Performer');
  // Trigger type dropdown
  await form.locator('select').selectOption('sp');
  // Threshold number input
  await form.locator('input[type="number"]').fill('200');
  // Description
  await form.locator('input').last().fill('Earn 200 SP to become a star performer');

  // Click Create
  await form.locator('button').filter({ hasText: /^Create$/ }).click();
  await page.waitForTimeout(1500);

  // The milestone should appear in the list
  await expect(page.getByText('Star Performer', { exact: true })).toBeVisible();
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Student sees teacher-created milestone
// ─────────────────────────────────────────────────────────────────────────────
test('student sees teacher-created milestone in achievements', async ({ page }) => {
  await loginAs(page, 'student1@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');

  const achTab = page.locator('button').filter({ hasText: /^Achievements$/i });
  await achTab.click();
  await page.waitForTimeout(2000);

  // Should see "Course Milestones" category (the milestone is locked/hidden inside collapsed details)
  await expect(page.getByRole('heading', { name: 'Course Milestones' })).toBeVisible();
  // Verify the milestone element exists in DOM (even if hidden in collapsed section)
  await expect(page.getByText('Star Performer', { exact: true })).toHaveCount(1);
});
// ─────────────────────────────────────────────────────────────────────────────
// 5. Achievements auto-award via API when SP threshold is crossed
// ─────────────────────────────────────────────────────────────────────────────
test('achievements auto-award when SP threshold is crossed', async () => {
  const data = await getAchievements(courseId, studentToken);

  expect(data.categories).toBeDefined();
  expect(data.categories.length).toBeGreaterThan(0);

  // Spurti Points category
  const spCategory = data.categories.find((c) => c.key === 'sp');
  expect(spCategory).toBeDefined();

  // "SP Starter" (100 SP) should be earned (student1 has >= 100 SP)
  const spStarter = spCategory.items.find((i) => i.achId === 'sp:100');
  expect(spStarter).toBeDefined();
  expect(spStarter.earned).toBe(true);
  expect(spStarter.earnedAt).toBeTruthy();

  // "SP Hunter" (500 SP) should NOT be earned yet
  const spHunter = spCategory.items.find((i) => i.achId === 'sp:500');
  expect(spHunter).toBeDefined();
  expect(spHunter.earned).toBe(false);
  expect(spHunter.progress).toBeDefined();
  expect(spHunter.progress.current).toBeLessThan(500);
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. New achievement appears after SP award crosses threshold
// ─────────────────────────────────────────────────────────────────────────────
test('new achievement appears after SP award crosses threshold', async () => {
  // The API trims each category to the top 1–2 milestones ("next goal" reveal), so pick
  // whichever SP milestone is currently locked rather than hard-coding sp:500 (which only
  // shows once the preceding goal is within reach). This keeps the test idempotent.
  const before = await getAchievements(courseId, student2Token);
  const spCategory = before.categories.find((c) => c.key === 'sp');
  const locked = spCategory.items.find((i) => !i.earned);
  expect(locked).toBeDefined();
  expect(locked.earned).toBe(false);
  expect(locked.progress).toBeDefined();

  const s2 = await getMe(student2Token);
  // Award enough SP to push past the locked milestone's target.
  const needed = locked.progress.target - locked.progress.current + 10;
  const awardRes = await awardSp(courseId, s2.id, needed, teacherToken);
  expect(awardRes.ok || awardRes.applied).toBeTruthy();

  // Re-check: the previously-locked milestone is now earned.
  const after = await getAchievements(courseId, student2Token);
  const spAfter = after.categories.find((c) => c.key === 'sp');
  const previouslyLocked = spAfter.items.find((i) => i.achId === locked.achId);
  expect(previouslyLocked.earned).toBe(true);
  expect(previouslyLocked.earnedAt).toBeTruthy();

  // A higher SP milestone should now be revealed as the next goal.
  const nextGoal = spAfter.items.filter((i) => !i.earned);
  expect(nextGoal.length).toBeGreaterThan(0);
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Progress tracking for locked milestones
// ─────────────────────────────────────────────────────────────────────────────
test('locked milestones show correct progress', async () => {
  const data = await getAchievements(courseId, studentToken);

  // SP Hunter (500 SP) should be locked for student1
  const spCategory = data.categories.find((c) => c.key === 'sp');
  const spHunter = spCategory.items.find((i) => i.achId === 'sp:500');
  expect(spHunter.earned).toBe(false);
  expect(spHunter.progress.target).toBe(500);
  expect(spHunter.progress.current).toBeGreaterThan(0);
  expect(spHunter.progress.current).toBeLessThan(500);

  // Level 5 should be locked
  const levelCategory = data.categories.find((c) => c.key === 'level');
  const level5 = levelCategory.items.find((i) => i.achId === 'level:5');
  expect(level5.earned).toBe(false);
  expect(level5.progress.current).toBeLessThan(level5.progress.target);
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. Teacher can toggle and delete milestones via UI
// ─────────────────────────────────────────────────────────────────────────────
test('teacher can disable, enable, and delete milestones', async ({ page }) => {
  await loginAs(page, 'teacher@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');

  const achTab = page.locator('button').filter({ hasText: /^Achievements$/i });
  await achTab.click();
  await page.waitForTimeout(1000);

  // The "Star Performer" milestone should exist (created in test 3)
  await expect(page.getByText('Star Performer', { exact: true })).toBeVisible();

  // Click Disable on the milestone row
  const row = page.locator('li').filter({ hasText: 'Star Performer' });
  await row.locator('button').filter({ hasText: 'Disable' }).click();
  await page.waitForTimeout(1000);

  // Button should now say "Enable"
  await expect(row.locator('button').filter({ hasText: 'Enable' })).toBeVisible();

  // Re-enable
  await row.locator('button').filter({ hasText: 'Enable' }).click();
  await page.waitForTimeout(1000);

  // Accept the confirm dialog
  page.on('dialog', (d) => d.accept());

  // Delete
  await row.locator('button').filter({ hasText: 'Delete' }).click();
  await page.waitForTimeout(1500);

  // Should be gone
  await expect(page.locator('text=Star Performer')).toHaveCount(0);
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. Achievement counts are accurate
// ─────────────────────────────────────────────────────────────────────────────
test('achievement counts match manual count', async () => {
  const data = await getAchievements(courseId, studentToken);

  // counts.total/counts.earned reflect ALL milestones (untrimmed), while each
  // category's items are trimmed to the top 1–2 for the UI. So the valid invariants are:
  //   - earned total is a positive subset of total
  //   - the visible earned cards are a subset of earnedCount
  expect(data.counts.total).toBeGreaterThan(0);
  expect(data.counts.earned).toBeGreaterThan(0);
  expect(data.counts.earned).toBeLessThanOrEqual(data.counts.total);

  let visibleEarned = 0;
  for (const cat of data.categories) {
    for (const item of cat.items) {
      expect(typeof item.earned).toBe('boolean');
      if (item.earned) visibleEarned++;
    }
  }
  // Every visible earned card must be counted in the earned total.
  expect(visibleEarned).toBeLessThanOrEqual(data.counts.earned);
});

// ─────────────────────────────────────────────────────────────────────────────
// 10. Achievements persist across page reloads
// ─────────────────────────────────────────────────────────────────────────────
test('earned achievements persist across page reloads', async ({ page }) => {
  await loginAs(page, 'student1@spengine.local', 'demo12345');
  await openCourse(page, 'Demo Course');

  const achTab = page.locator('button').filter({ hasText: /^Achievements$/i });
  await achTab.click();
  await page.waitForTimeout(2000);

  const countText1 = await page.locator('.text-sm.muted:has-text("earned")').first().textContent();

  // Reload
  await page.reload();
  await page.waitForTimeout(2000);

  // Re-click Achievements tab
  await page.locator('button').filter({ hasText: /^Achievements$/i }).click();
  await page.waitForTimeout(2000);

  const countText2 = await page.locator('.text-sm.muted:has-text("earned")').first().textContent();
  expect(countText2).toBe(countText1);
});
