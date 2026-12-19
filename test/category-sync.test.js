import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import SPTransaction from '../server/models/SPTransaction.js';
import { BOARD_META } from '../server/services/achievements.js';
import { CATS } from '../server/services/leaderboards.js';

describe('SP category and board sync', () => {
  test('SPTransaction category enum includes all live rubric categories', () => {
    const allowed = SPTransaction.schema.path('category').enumValues;
    for (const cat of ['initial', 'attendance', 'poll', 'spa', 'query', 'project', 'quiz', 'manual', 'peer_faq']) {
      assert.ok(allowed.includes(cat), `missing SPTransaction category: ${cat}`);
    }
  });

  test('achievements BOARD_META covers every leaderboard category including quiz', () => {
    for (const cat of CATS) {
      assert.ok(BOARD_META[cat]?.label, `missing BOARD_META entry for ${cat}`);
    }
  });
});
