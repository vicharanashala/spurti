# SPEngine — Task Board

Small, self-contained chunks of work. Each chunk = one PR, sized ½–2 days.

**How to use:** pick the topmost unclaimed chunk you can do, put your name on the
`Status:` line, branch as `feature/<chunk-slug>`, open a PR against `main`, and
mark the chunk `DONE (PR #N)` when it merges. If a chunk turns out bigger than
2 days, stop and split it — add the remainder as a new chunk below it.

Status values: `OPEN` · `CLAIMED — <name>` · `DONE (PR #N)`

---

## 0. Bug fixes from the 2026-08-25 code review

Status: OPEN (chunk list lands once the review report is finalised)

Placeholder — the whole-repo review is running; each confirmed finding becomes
its own checkbox here with file:line references.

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
