import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  momentumConfig,
  daysSinceLastPositiveSp,
  buildNextSteps,
  computeMomentum,
  studentNextStep
} from '../server/services/momentum.js';

describe('momentumConfig', () => {
  test('is off by default with 7 and 14 day thresholds', () => {
    assert.deepEqual(momentumConfig({}), { enabled: false, slowDays: 7, recoveryDays: 14 });
  });

  test('reads feature flag and custom thresholds from env, clamping invalid values', () => {
    assert.deepEqual(
      momentumConfig({ MOMENTUM_ENABLED: '1', MOMENTUM_SLOW_DAYS: '5', MOMENTUM_RECOVERY_DAYS: '10' }),
      { enabled: true, slowDays: 5, recoveryDays: 10 }
    );
    assert.deepEqual(
      momentumConfig({ MOMENTUM_ENABLED: '0', MOMENTUM_SLOW_DAYS: '10', MOMENTUM_RECOVERY_DAYS: '4' }),
      { enabled: false, slowDays: 10, recoveryDays: 10 }
    );
    assert.deepEqual(
      momentumConfig({ MOMENTUM_SLOW_DAYS: '-2', MOMENTUM_RECOVERY_DAYS: 'abc' }),
      { enabled: false, slowDays: 7, recoveryDays: 14 }
    );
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

describe('computeMomentum and studentNextStep', () => {
  const now = new Date('2026-09-20T12:00:00Z');

  test('new joiners under 3 working days stay active without nudges', () => {
    const res = computeMomentum({
      startDate: '2026-09-19T00:00:00Z',
      transactions: [],
      now
    });
    assert.equal(res.band, 'active');
    assert.equal(studentNextStep(res), null);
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
    assert.equal(studentNextStep(res), null);
  });

  test('respects configurable slowDays and recoveryDays thresholds', () => {
    const base = {
      startDate: '2026-08-01T00:00:00Z',
      standups: { zoomMinutes: 2000, waived: true, streak: { current: 0 } },
      vibe: { clearedCount: 1, totalCourses: 3, current: { name: 'Fundamentals of AI' } },
      spa: { solved: 20 },
      projects: { prsRaised: 0 },
      transactions: [{ category: 'quiz', appliedDelta: 5, dateTime: '2026-09-10T10:00:00Z' }],
      now
    };
    const defaultBand = computeMomentum(base);
    assert.equal(defaultBand.band, 'slowing_down');

    const stricter = computeMomentum({ ...base, slowDays: 5, recoveryDays: 10 });
    assert.equal(stricter.band, 'recovery');

    const relaxed = computeMomentum({ ...base, slowDays: 12, recoveryDays: 20 });
    assert.equal(relaxed.band, 'active');
  });

  test('studentNextStep hides band labels like Recovery and Slowing Down', () => {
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
    const studentView = studentNextStep(res);
    assert.ok(studentView);
    assert.equal('band' in studentView, false);
    assert.equal('label' in studentView, false);
    assert.ok(studentView.actions.length >= 1 && studentView.actions.length <= 2);
    for (const act of studentView.actions) {
      assert.equal(/recovery|slowing down/i.test(act), false);
    }
    // Waived standups must not trigger a standup nudge.
    assert.ok(studentView.actions.every(a => !a.toLowerCase().includes('standup')));
  });

  test('buildNextSteps falls back to daily quiz when listed tracks are complete', () => {
    const actions = buildNextSteps({
      standups: { zoomMinutes: 3600, waived: false, streak: { current: 2 } },
      vibe: { clearedCount: 3, totalCourses: 3 },
      spa: { solved: 53 },
      projects: { prsRaised: 1 }
    });
    assert.equal(actions.length, 1);
    assert.ok(actions[0].includes('Daily Quiz'));
  });
});
