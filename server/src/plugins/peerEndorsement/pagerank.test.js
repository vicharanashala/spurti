import assert from 'node:assert/strict';
import { pageRank } from './pagerank.js';

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const close = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// A 3-node cycle is perfectly symmetric — every node must land on exactly 1/3.
const cycle = pageRank(['a', 'b', 'c'], [['a', 'b'], ['b', 'c'], ['c', 'a']]);
assert.ok(close(sum(cycle), 1), `cycle ranks must sum to 1, got ${sum(cycle)}`);
for (const id of ['a', 'b', 'c']) {
  assert.ok(close(cycle[id], 1 / 3), `cycle ${id} should be 1/3, got ${cycle[id]}`);
}

// A seeded chain: root R endorsed A and B; A then endorsed C.
// C (endorsed off a 2-hop chain) > A = B (endorsed by the root) > R (endorsed by nobody).
const chain = pageRank(['R', 'A', 'B', 'C'], [['R', 'A'], ['R', 'B'], ['A', 'C']]);
assert.ok(close(sum(chain), 1), `chain ranks must sum to 1, got ${sum(chain)}`);
assert.ok(close(chain.A, chain.B), `A and B are symmetric, got ${chain.A} vs ${chain.B}`);
assert.ok(chain.C > chain.A, `C should outrank A, got ${chain.C} vs ${chain.A}`);
assert.ok(chain.A > chain.R, `A should outrank the un-endorsed root, got ${chain.A} vs ${chain.R}`);

// Isolated nodes are all dangling — uniform, and still a probability vector.
const alone = pageRank(['x', 'y'], []);
assert.ok(close(alone.x, 0.5) && close(alone.y, 0.5), 'isolated nodes should be uniform');

console.log('pagerank ok', { cycle, chain });
