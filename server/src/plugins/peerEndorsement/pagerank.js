/**
 * PageRank by plain power iteration — a read-only "who is central in the trust graph"
 * score for the teacher's display. It NEVER feeds SP; nothing here writes anything.
 *
 * Dangling nodes (students who hold an item but have endorsed nobody) would leak rank, so
 * their mass is redistributed uniformly each round — that keeps the vector summing to 1.
 *
 * @param nodes string ids
 * @param edges Array<[from, to]> — mentor → learner. Repeats are allowed and weight the link.
 */
export function pageRank(nodes, edges, { damping = 0.85, iterations = 100, tolerance = 1e-10 } = {}) {
  const n = nodes.length;
  if (!n) return {};

  const idx = new Map(nodes.map((id, i) => [id, i]));
  const out = nodes.map(() => []);
  for (const [from, to] of edges) {
    const f = idx.get(from);
    const t = idx.get(to);
    if (f !== undefined && t !== undefined) out[f].push(t);
  }

  let rank = new Array(n).fill(1 / n);
  for (let step = 0; step < iterations; step++) {
    const next = new Array(n).fill(0);
    let dangling = 0;
    for (let i = 0; i < n; i++) {
      if (!out[i].length) {
        dangling += rank[i];
        continue;
      }
      const share = rank[i] / out[i].length;
      for (const t of out[i]) next[t] += share;
    }
    const base = (1 - damping) / n + (damping * dangling) / n;
    let delta = 0;
    for (let i = 0; i < n; i++) {
      const v = base + damping * next[i];
      delta += Math.abs(v - rank[i]);
      next[i] = v;
    }
    rank = next;
    if (delta < tolerance) break;
  }

  return Object.fromEntries(nodes.map((id, i) => [id, rank[i]]));
}
