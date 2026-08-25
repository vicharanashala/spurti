# Code Review — 2026-08-25 (post-merge of PRs #1–#4)

Whole-repo review run after merging `feature/exit-tickets-charts` (+socket-realtime)
and `feature/peer-endorsement-chain` (+checklist) into `main` (`9d6b1c2`).
Each finding was either **CONFIRMED** by a dedicated adversarial verifier or is
marked **PLAUSIBLE** (verifier didn't return, but 3 independent finders quoted the
same lines). One candidate — a suspected checklist double-award race — was
**refuted** (the `$max` pre-image guard is atomic) and is not listed.

Fix chunks live in [TASKS.md](TASKS.md) §0a–0e. This file is the detail behind them:
read the failure scenario before fixing so the regression test covers it.

Ranked most severe first.

---

## 1. Exit-ticket CSV import loses SP permanently — PLAUSIBLE (3 finders)

`server/src/plugins/exitTicket/index.js:94`

CSV ingest iterates `result.upserted`, which does not exist on the mongoose 8 /
mongodb 6 `BulkWriteResult` (only `upsertedCount` / `upsertedIds`).

**Failure:** teacher imports a Google Form CSV (or an org pushes via
`/api/integration/:courseId/ingest`): `bulkWrite` persists the
`ExitTicketResponse` rows, then `for (const u of result.upserted)` throws
TypeError → 500; `awardMany` never runs. A retry finds all rows already
upserted (0 new), so the students' `spPerTicket` SP is **permanently lost**
while their responses sit recorded-but-unpaid.

## 2. Exit-ticket maxResponses cap is raceable (SP farming) — CONFIRMED

`server/src/controllers/exitTicket.controller.js:35`

The cap is countDocuments-then-create with a fresh `randomUUID()`
submissionKey, and the ledger idempotency key embeds that UUID.

**Failure:** `allowMultiple=true`, `maxResponses=5`, student has 4 responses:
N parallel POSTs each pass `count >= maxResponses` before any insert lands;
each gets a distinct submissionKey (the unique index never collides) and a
distinct idempotencyKey → N × spPerTicket awarded past the cap.
(`allowMultiple=false` is safe: fixed key `'primary'` + E11000 handler.)

## 3. Exit-ticket CSV path pays per row, not per student — PLAUSIBLE

`server/src/plugins/exitTicket/index.js:99`

Awards are triggered per new content-hash row with no per-student response
check; `maxResponses` is only capped within a single import.

**Failure:** `allowMultiple=false`: a student submits the Form twice (edited
answer → different row hash), or appears in two overlapping exports; each row
upserts under a distinct `csv:<hash>` submissionKey and each triggers an award.
Repeated imports + in-app submissions exceed `maxResponses` without bound.

## 4. Admin analytics `days` param is always ignored — PLAUSIBLE (3 finders)

`server/src/controllers/admin.controller.js:37`

```js
const { days = 30 } = req.validatedQuery.days ?? 30;   // destructures a Number
```

**Failure:** admin picks "Last 7 days" / "Last 90 days": `validatedQuery.days`
is 7, but destructuring property `days` from the number 7 yields undefined →
default 30. Every chart, SP-flow total, and even the reported `period.days`
use a 30-day window; the 7/90-day views show identical wrong data.
**Fix:** `const { days = 30 } = req.validatedQuery;`

## 5. sp:changed applies classmates' awards to the viewer — CONFIRMED

`client/src/pages/CourseDetail.jsx:34`

StudentSp's `sp:changed` handler filters only by courseId; the server
broadcasts every member's event to the whole `course:<id>` room.

**Failure:** students A and B both have the Home tab open; B earns 5 SP →
A's `setSp()` replaces A's balance/level with **B's** values, and A's
transaction list becomes one synthetic "Balance updated" row with a garbage
delta until refresh. The unused hook in `realtime/useSocket.js` contains
exactly the missing `userId` check.

## 6. Socket never connects on in-SPA login, never disconnects on logout — CONFIRMED

`client/src/main.jsx:23`

`connectSocket()` runs once at module load and returns null when there's no
stored token; `disconnectSocket()` has zero callers.

**Failure:** fresh browser → boot with socket=null → user logs in via
AuthContext (no reload) → realtime is silently dead all session (no balance
updates, notifications, leaderboard refreshes) until a hard refresh.
Conversely logout only clears tokens — the previous user's authenticated
socket stays connected under their identity.

## 7. awardMany fan-out demotes levels live — CONFIRMED

`server/src/services/ledger.js:158` (and :123 — `highestSpEver` never selected)

The realtime fan-out computes the emitted level from `balanceAfter`,
violating the level-never-drops invariant that `postTransaction` (line 87)
and `/sp/me` honor.

**Failure:** student with highestSpEver 250 (Level 2) but balance 40 after
redemptions receives +10 via a CSV import → `sp:changed` carries a demoted
level and `CourseDetail.jsx:38` writes it straight into the SP card — the
student watches themselves drop levels live until refresh.

## 8. peerReview removal orphaned existing activities — CONFIRMED

`server/src/plugins/registry.js:25` (see `seed.js:56`)

The plugin was removed with no migration for existing `Activity` docs of type
`peerReview`; the seed only `$pull`s the module key, and only when re-run.

**Failure:** any deployment with a peerReview activity: it still renders in
the list (`listActivities` never calls `getPlugin`), but ingest, results,
config PATCH, and integration push all 400 ("Unknown activity type") — an
inert, unfixable row; students who submitted before finalize lose the
promised SP.

## 9. Exit-ticket answers accepted unvalidated — CONFIRMED

`server/src/controllers/exitTicket.controller.js:25`

Answers are `z.record(z.any())` with only presence/choice-membership checks:
`rating` accepts any value, `text` is unbounded; stored verbatim in a Mixed
field and rendered raw via `Object.entries` in `TeacherExitTicketPanel.jsx:116`.

**Failure:** rating = 999999 or a string; or a multi-hundred-KB text answer —
corrupts the teacher's results view and bloats the collection. The deleted
`peer.schema.js` had the right bounds (int 1–5, length caps); replicate them.

## 10. useSocket.js has a broken import — CONFIRMED

`client/src/realtime/useSocket.js:2`

Imports `./socket.js`; the module is at `client/src/lib/socket.js`. Currently
zero importers, so builds pass — the first component to import
`useSpChanged` (e.g. to fix #5, which is the hook's stated purpose) breaks
dev server and production build. Fix the path to `'../lib/socket.js'`
(and actually use the hook), or delete the file.

---

## Cleanup notes (confirmed, below the severity cap)

- **checklist ≈ generic duplication** — the new `checklist` plugin is a
  near-line-for-line duplicate vertical of the new `generic` plugin (plugin,
  model, controller, routes, both panels; near-identical catalog
  descriptions; already-divergent award semantics). → TASKS.md chunk 1.
- **`CourseDetail.jsx:213/221`** — the Activities-tab gate re-hard-codes
  plugin keys (the exact thing commit `1ca303e` had to patch). Drive it from
  `MODULE_CATALOG.category`, already served at `GET /modules`. → chunk 0e.
- **`TeacherActivities.jsx:259`** — the config-builder fallthrough posts
  attendance's `{durationMinutes}` for any plugin type not in its hard-coded
  chain, though the type dropdown is registry-driven. → chunk 0e.
