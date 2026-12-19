# Goals v2 — Spec (research instrument A1)

> **Status: spec first — Sakshi writes the spec. Do NOT start this chunk before this file lands.**

One module, two panels.
- **Teacher panel:** course milestones ("3600 minutes", "finish Vibe course A").
- **Student panel:** self-set goals with self-chosen target + deadline, progress auto-tracked from the ledger where possible.

## Journey (new feature module)

Student sees their weekly SP/participation curve, not just the total (rising / steady / declining), with milestones (level-ups, goals met) pinned on the timeline.

- **Server:** `GET /courses/:id/journey/mine` — weekly buckets from the ledger (earned per ISO week, cumulative, level events).
- **Client:** student tab with the curve (lightweight chart, no heavy dep), milestone markers, current streak.
- **Catalog entry + gating.**

## Achievements (new feature module)

Port pattern from production Spurti achievements. Server-side award rules evaluated on ledger events (socket layer can push "badge earned" toasts). Start with a small rule set:

- first SP
- 7-day streak
- level milestones
- top-3 weekly

> Sharing/share-cards is a separate later chunk — do NOT include here.
