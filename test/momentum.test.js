import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import SPTransaction from '../server/models/SPTransaction.js';
import {
  currentWeekKey,
  daysSinceLastPositiveSp,
  buildRecoveryActions,
  computeMomentum,
  validateReflectionInput
} from '../server/services/momentum.js';

describe('SPTransaction category enum sync', () => {
  test('includes project and quiz alongside existing categories', () => {
    const allowed = SPTransaction.schema.path('category').enumValues;
    for (const cat of ['initial', 'attendance', 'poll', 'spa', 'query', 'project', 'quiz', 'manual', 'peer_faq']) {
      assert.ok(allowed.includes(cat), `missing category ${cat}`);
    }
  });
});

describe('currentWeekKey', () => {
  test('uses IST Monday boundary rather than UTC', () => {
    // 2026-08-09T19:00:00Z is Monday 2026-08-10 00:30 IST
    assert.equal(currentWeekKey(new Date('2026-08-09T19:00:00Z')), '2026-08-10');
    // 2026-08-09T18:00:00Z is Sunday 2026-08-09 23:30 IST (belongs to week of Aug 3)
    assert.equal(currentWeekKey(new Date('2026-08-09T18:00:00Z')), '2026-08-03');
  });
});

describe('daysSinceLastPositiveSp', () => {
  const now = new Date('2026-09-20T12:00:00Z');

  test('ignores negative txns and uses earned activity over initial grant', () => {
    const txns = [
      { category: 'initial', appliedDelta: 100, dateTime: '2026-09-01T09:00:00Z' },
      { category: 'quiz', appliedDelta: 10, dateTime: '2026-09-15T09:00:00Z' },
      { category: 'quiz', appliedDelta: -7, dateTime: '2026-09-19T09:00:00Z' }
    ];
    assert.equal(daysSinceLastPositiveSp(txns, now), 5);
  });

  test('falls back to initial grant when no other positive txns exist', () => {
    const txns = [{ category: 'initial', appliedDelta: 100, dateTime: '2026-09-18T12:00:00Z' }];
    assert.equal(daysSinceLastPositiveSp(txns, now), 2);
  });

  test('returns null when there are no positive transactions', () => {
    assert.equal(daysSinceLastPositiveSp([], now), null);
  });
});

describe('computeMomentum', () => {
  const now = new Date('2026-09-20T12:00:00Z');

  test('new joiners under 3 working days stay active without false recovery alerts', () => {
    const res = computeMomentum({
      startDate: '2026-09-19T00:00:00Z',
      transactions: [],
      now
    });
    assert.equal(res.band, 'active');
    assert.deepEqual(res.actions, []);
  });

  test('all four tracks complete (with waived standups) -> excellent', () => {
    const res = computeMomentum({
      startDate: '2026-07-16T00:00:00Z',
      standups: { zoomMinutes: 1200, waived: true },
      vibe: { clearedCount: 3, totalCourses: 3 },
      spa: { solved: 53 },
      projects: { prsRaised: 1 },
      transactions: [{ category: 'project', appliedDelta: 500, dateTime: '2026-09-10T09:00:00Z' }],
      now
    });
    assert.equal(res.band, 'excellent');
    assert.equal(res.paceRatio, 100);
    assert.deepEqual(res.actions, []);
  });

  test('8-13 days since last positive SP triggers slowing_down with recovery actions', () => {
    const res = computeMomentum({
      startDate: '2026-08-01T00:00:00Z',
      standups: { zoomMinutes: 2000, waived: true, streak: { current: 0 } },
      vibe: { clearedCount: 1, totalCourses: 3, current: { name: 'Fundamentals of AI' } },
      spa: { solved: 20 },
      projects: { prsRaised: 0 },
      transactions: [{ category: 'quiz', appliedDelta: 5, dateTime: '2026-09-10T10:00:00Z' }],
      now
    });
    assert.equal(res.band, 'slowing_down');
    assert.equal(res.daysSinceLastSp, 10);
    assert.ok(res.actions.length >= 1 && res.actions.length <= 2);
    // Waived standups must not trigger a standup attendance action.
    assert.ok(res.actions.every(a => !a.toLowerCase().includes('standup')));
  });

  test('14+ days inactive triggers recovery even when endDate/goalDate are missing', () => {
    const res = computeMomentum({
      startDate: '2026-08-01T00:00:00Z',
      endDate: null,
      standups: { zoomMinutes: 500, waived: true },
      vibe: { clearedCount: 0, totalCourses: 3, current: { name: 'Onboarding' } },
      spa: { solved: 5 },
      projects: { prsRaised: 0 },
      transactions: [{ category: 'poll', appliedDelta: 10, dateTime: '2026-09-01T10:00:00Z' }],
      now
    });
    assert.equal(res.band, 'recovery');
    assert.equal(res.label, 'Needs Recovery');
    assert.equal(res.paceRatio, null);
    assert.ok(res.actions.length > 0);
  });

  test('buildRecoveryActions falls back to daily quiz when all listed tracks are full', () => {
    const actions = buildRecoveryActions({
      standups: { zoomMinutes: 3600, waived: false, streak: { current: 2 } },
      vibe: { clearedCount: 3, totalCourses: 3 },
      spa: { solved: 53 },
      projects: { prsRaised: 1 }
    });
    assert.equal(actions.length, 1);
    assert.ok(actions[0].includes('Daily Quiz'));
  });
});

describe('validateReflectionInput', () => {
  test('requires at least blocker or nextStep and enforces confidence 1..5', () => {
    assert.ok(validateReflectionInput({ blocker: '', nextStep: '', confidence: 3 }).error);
    assert.ok(validateReflectionInput({ blocker: 'busy', confidence: 6 }).error);
    assert.ok(validateReflectionInput({ blocker: 'x'.repeat(301), confidence: 3 }).error);

    const ok = validateReflectionInput({ blocker: ' Missed Monday ', nextStep: ' Solve 2 SPA ', confidence: 4 });
    assert.deepEqual(ok, { blocker: 'Missed Monday', nextStep: 'Solve 2 SPA', confidence: 4 });
  });
});
