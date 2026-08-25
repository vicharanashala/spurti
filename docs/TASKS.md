# SPEngine — Task Board

Small, self-contained chunks of work. Each chunk = one PR, sized ½–2 days.

**How to use:** pick the topmost unclaimed chunk you can do, put your name on the
`Status:` line, branch as `feature/<chunk-slug>`, open a PR against `main`, and
mark the chunk `DONE (PR #N)` when it merges. If a chunk turns out bigger than
2 days, stop and split it — add the remainder as a new chunk below it.

Status values: `OPEN` · `CLAIMED — <name>` · `DONE (PR #N)`

---

> Chunks 0a–0e come from the 2026-08-25 whole-repo review. Full failure
> scenarios + verification status per bug: [CODE_REVIEW_2026-08-25.md](CODE_REVIEW_2026-08-25.md)
> — read the scenario before fixing so your regression test covers it.

## 0a. Exit-ticket correctness fixes

Status: OPEN — highest priority (SP is being lost / farmable)

- [ ] `plugins/exitTicket/index.js:94` — CSV ingest iterates `result.upserted`,
      which doesn't exist on mongoose-8 BulkWriteResult (`upsertedIds`/`upsertedCount`
      only). Every CSV import throws AFTER rows are written → SP never awarded,
      and retries see 0 new rows so the SP is permanently lost. Fix + add a test
      that runs a real import end to end.
- [ ] `controllers/exitTicket.controller.js:35` — maxResponses cap is
      count-then-create with a fresh UUID submissionKey; concurrent submits
      blow past the cap and farm SP (allowMultiple=true path). Enforce
      atomically (e.g. deterministic submissionKey per slot, or conditional
      insert on count).
- [ ] `plugins/exitTicket/index.js:99` — CSV path awards per content-hash row
      with no per-student response check: same student paid repeatedly even
      with allowMultiple=false; cap only holds within one import. Check
      existing responses per student before awarding.
- [ ] `controllers/exitTicket.controller.js:25` — answers validated as
      `z.record(z.any())`: rating accepts any value, text unbounded, rendered
      raw in TeacherExitTicketPanel. Add bounds (rating int 1–5, text length
      cap) — the deleted peer.schema.js had these; replicate.

## 0b. Analytics `days` param ignored

Status: OPEN — one-line fix

- [ ] `controllers/admin.controller.js:37` —
      `const { days = 30 } = req.validatedQuery.days ?? 30;` destructures a
      property out of a Number → days is ALWAYS 30; the 7/90-day views show
      30-day data. Fix: `const { days = 30 } = req.validatedQuery;`

## 0c. Realtime layer fixes

Status: OPEN

- [ ] `client/src/pages/CourseDetail.jsx:34` — sp:changed handler filters by
      courseId only; any classmate's award overwrites the viewer's displayed
      balance/level. Filter on payload.userId === me (the unused hook in
      realtime/useSocket.js has exactly this check).
- [ ] `client/src/main.jsx:23` — connectSocket() runs once at module load
      (null without token): in-SPA login gets no realtime all session;
      logout never calls disconnectSocket() so the old user's socket
      survives. Connect on login, disconnect on logout (AuthContext).
- [ ] `services/ledger.js:158` — awardMany's fan-out computes level from
      balanceAfter (highestSpEver never selected at :123), violating the
      level-never-drops invariant → students watch themselves demoted live
      after redemptions. Emit level from highestSpEver like postTransaction.
- [ ] `client/src/realtime/useSocket.js:2` — imports './socket.js' which
      doesn't exist (module is at ../lib/socket.js); first importer breaks
      the build. Fix the path (and USE the hook for the 0c fix) or delete.

## 0d. peerReview removal left orphans

Status: OPEN

- [ ] `plugins/registry.js:25` — no migration for existing Activity docs of
      type 'peerReview' (seed.js:56 only $pulls the module key, only on
      re-seed). Orphaned activities list fine but 400 on ingest/results/
      config/integration. Write a proper migration: mark orphaned activities
      closed/archived (or convert), and $pull the module key on startup, not
      seed.

## 0e. Post-merge cleanup (from review, below the severity cap)

Status: OPEN — pairs naturally with chunk 1

- [ ] `CourseDetail.jsx:213/221` — Activities-tab gate re-hard-codes plugin
      keys (the exact thing commit 1ca303e had to patch). Drive it from
      MODULE_CATALOG's `category` field (already served at GET /modules).
- [ ] `TeacherActivities.jsx:259` — config-builder fallthrough posts
      attendance's `{durationMinutes}` for any type not in the hard-coded
      chain, though the dropdown is registry-driven. Make the default safe
      (empty config or per-plugin default from the registry).

---

## 1. Retire `checklist` in favour of `generic` activity

Status: OPEN

The two modules are near line-for-line duplicates (confirmed by review:
plugin, model, controller, routes, and both panels). Keep **generic** (newer,
richer config), remove the checklist vertical.

- [ ] Migration: convert existing `checklist` activities + `ChecklistRecord`
      rows to `generic` (`items`→`items`, `minRequired`→`minimum`,
      `sp`→`spOnCompletion`), then drop the checklist collection.
- [ ] Remove `plugins/checklist/`, `checklist.controller.js`,
      `checklist.schema.js`, checklist routes, both Checklist panels,
      catalog entry, and the `enabledModules` value (add a `$pull`+`$addToSet`
      migration like the peerReview one in `seed.js`).
- [ ] Keep the "Checklist" *name* if preferred: rename generic's catalog label
      is allowed, key stays `generic`.

## 2. SP Bank — student-facing ledger view

Status: OPEN

New `feature` module `spBank`. The append-only ledger already exists
(`services/ledger.js`); this is a read-only student view.

- [ ] Server: `GET /courses/:id/sp-bank/mine` — paginated transactions
      (source, amount, note, date) + running balance; student role.
- [ ] Client: student tab "SP Bank" — balance header, transaction list,
      per-source subtotal chips (attendance / polls / activities / …).
- [ ] Catalog entry (`category: 'feature'`) + tab gating in `CourseDetail.jsx`.

## 3. Goals v2 — two-sided goal setting (teacher + student)

Status: OPEN — **spec first; Sakshi writes the spec** (research instrument, A1)

One module, two panels. Teacher panel: course milestones ("3600 minutes",
"finish Vibe course A"). Student panel: self-set goals with self-chosen
target + deadline, progress auto-tracked from the ledger where possible.
Do not start this chunk before the spec lands in `docs/specs/goals-v2.md`.

## 4. My Journey — trajectory view

Status: OPEN

New `feature` module `journey`. Student sees their weekly SP/participation
curve, not just the total (rising / steady / declining), with milestones
(level-ups, goals met) pinned on the timeline.

- [ ] Server: `GET /courses/:id/journey/mine` — weekly buckets from the
      ledger (earned per ISO week, cumulative, level events).
- [ ] Client: student tab with the curve (lightweight chart, no heavy dep),
      milestone markers, current streak.
- [ ] Catalog entry + gating.

## 5. Achievements — badges + earned list

Status: OPEN (port pattern from production Spurti achievements)

New `feature` module `achievements`. Server-side award rules evaluated on
ledger events (socket layer can push "badge earned" toasts). Start with a
small rule set: first SP, 7-day streak, level milestones, top-3 weekly.
Sharing/share-cards is a **separate later chunk** — do not include here.

## 6. Vibe connector — teacher-configurable milestones

Status: OPEN

Replace the fixed completion-% bands with per-course config the teacher edits
in the connector settings: list of `{pct, sp}` milestones (default = current
bands). Idempotent re-award logic must respect already-awarded milestones.

## 7. Announcements — teacher → cohort notices

Status: OPEN

New `feature` module `announcements`, built on the existing socket layer.
Teacher posts a notice; students see it on the course home + realtime toast;
read-tracking ("Got it") optional second chunk.

## 8. SDT tags in the module catalog

Status: OPEN — do last, after chunks 2–7 exist

- [ ] Add `sdt: ['autonomy'|'competence'|'relatedness']` tags to every
      `MODULE_CATALOG` entry (internal rubric first).
- [ ] Course-creation UI: show per-need coverage summary of the ticked
      modules ("competence ✓✓✓ · relatedness —").

---

## Done

(move finished chunks here with their PR number)
