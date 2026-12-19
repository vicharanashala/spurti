# SPEngine — Build Plan

A programmable, **per-course** Spurti-Points (SP) reward engine. Teachers configure
activities (as plug-in modules) that award SP; students earn SP, set goals, make
commitments, climb leaderboards, and redeem rewards. Admin controls everything.

## Locked decisions
- **SP economy is per-course** (each course its own ledger; a global aggregate view for students).
- **Per-course membership roles** (a user can teach one course and be a student in another) + one global admin.
- **Greenfield** MERN, fully local; reuse proven Spurti patterns (append-only ledger, banded positive-only SP).
- **Leaderboards:** cohort size **30**, **5 tiers**, **opt-in hide** (ranked privately), **monthly seasons**. League demotion changes rank/tier only — **never subtracts SP**.
- **Positive-only SP** (SDT): missing a commitment = no bonus, never a penalty.

## Stack
- Backend: Node + Express, MongoDB + Mongoose, JWT (access+refresh), Zod (requests + plugin config schemas), Multer (CSV/upload), node-cron (resets/syncs).
- Frontend: React + Vite, React Router, TanStack Query, Tailwind + shadcn/ui, Recharts, Framer Motion.
- Real-time: Socket.io — deferred to Phase 10.

## Performance & code-quality principles (binding every phase)
- All rollups (balances, weekly SP, leaderboards) via **MongoDB aggregation pipelines** — never fetch-all-then-loop-in-JS.
- **Bulk** DB ops (`insertMany`/`bulkWrite`) for multi-student awards; no per-item `await` loops (no N+1).
- Indexes defined up front; **idempotency via unique compound indexes + upserts**.
- `$lookup`/batched reads to avoid N+1; `.lean()` + projection + pagination on lists.
- Denormalized, atomically-updated counters (cached SP balance, member counts) so reads never re-sum.

## Three-layer architecture
1. **Core engine** (activity-agnostic): identity/roles, courses, **SP ledger**, goals, levels/badges, leaderboards, analytics.
2. **Plugin layer**: activity modules producing SP via one contract.
   - **DataSource plugins** (A ingest-and-award: attendance/poll/connector; B submit-and-award: exit tickets/reflections/generic activity; C workflow: project phases) — declare `configSchema`, `ingest`, `score`, idempotent award; workflow ones own a phase state machine.
   - **MetaRule plugins** (D): watch the ledger/activities — goals, commitments, streaks, leaderboard rewards, redemption.
   - Registry on both sides; adding a plugin = implement contract + register; core untouched.
3. **Presentation**: role-specific interactive dashboards (admin / teacher / student).

## Data model (collections)
Core: `User` (global role) · `Course` · `Membership` (user×course, role, cohortWeek, cachedSpBalance) · `SpTransaction` (append-only ledger).
Activities: `Activity` (+ per-plugin data: `AttendanceRecord`, `PollResult`, `ExitTicketResponse`, `GenericCompletion`, …).
Meta: `Goal` · `Commitment` · `Reward` + `Redemption` · `Season` · `LeaderboardPeriod` · `LeagueMembership`.
Support: `Notification` · `AuditLog`.

## Leaderboards
Boards: Weekly (Mon reset) · League ladder (30-cohort, 5 tiers, weekly promote/relegate) · Cohort (by onboarding week) · Most-Improved (SP delta) · Season (monthly, end rewards → redemption). Opt-in hide. Computed from the ledger by window; Monday cron snapshots → archives → promotes → awards.

## Phases (each ends with a full end-to-end test, reported before proceeding)
0. **Scaffold + infra** — monorepo, DB connect, config, error/validation middleware, seed. E2E: server boots + `/api/health` ok; client renders; seed idempotent.
1. **Auth + RBAC** (3 roles). E2E: register/login each role; protected route rejects wrong role.
2. **Courses + Membership**. E2E: teacher creates course, enrolls students; role scoping enforced.
3. **SP ledger + discretionary award + balances/levels**. E2E: award → balance/level updates; re-post idempotent.
4. **Plugin framework + Attendance** (manual + Zoom CSV). E2E: activity → CSV import → banded SP; re-import awards nothing new.
5. **Goals + Commitments**. E2E: set goal + pledge; evaluator awards bonus on meeting; miss = no penalty.
6. **Leaderboards + Leagues + Seasons**. E2E: weekly ranks from ledger; Monday reset promotes/relegates; opt-in hide.
7. **Redemption store**. E2E: catalog; redeem → ledger debit; balance can't go negative.
8. ~~Peer review~~ workflow plugin — **removed by product decision 2026-08-05** (was: submit→blind-assign→grade→aggregate→outlier flag→SP).
9. **More plugins**: ~~exit tickets~~ ✓ (2026-08-05, in-app + Google Form CSV), ~~Spandan connector~~ ✓, ~~Vibe connector~~ ✓ (token/CSV fallback — public API is now 401-gated), ~~generic activity template~~ ✓ (2026-08-05), project phases (pending). E2E each.
10. **Polish**: Socket.io (live leaderboard/notifications), teacher analytics + week-1 at-risk flag.

## Deferred / planned enhancements
- **Course Modules bucket + activation** (user request 2026-08-01): when designing a course, the teacher picks modules from a catalog (Attendance, Vibe, Spandan, Exit Tickets, Generic Activity, Project Phases…) and enables the ones they want; connector modules (Vibe/Spandan) capture their config at activation; only enabled modules render as course sections. Registry carries per-module metadata (name, icon, category, status: available | coming-soon, needs-connector). **Done 2026-08-05**: catalog metadata + "coming soon" rendering (Project Phases, LTI 1.3) live in `config/modules.js` + `ModuleChecklist.jsx`.

## Phase 9 modules (standalone product; teachers enable from the bucket) — spec 2026-08-01
Integration model: **pull connectors** (Spurti fetches from a configurable API endpoint + token, or CSV) for teacher-facing platforms; **push Integration API** (per-course API key) for orgs (e.g. Samagama) to feed data. Both funnel into the same plugin `ingest`. LMS: Tier-1 via adapter over the Integration API; Tier-2 **LTI 1.3** as its own later module (SSO + roster/NRPS + gradebook/AGS = the one outbound direction). Everything except LTI is normal feature work.
- **Spandan (polls + attendance)** — per session: student poll scores → SP, and attendance from **room join/leave** times → SP (lab is moving Zoom → YouTube Live, so attendance comes from join/leave, not Zoom CSV). Pull from a Spandan-shaped API or CSV.
- **Vibe (course completion)** — teacher enables Vibe, adds course API(s); Spurti fetches each student's **completion %** → banded SP. A student may have **multiple video courses**; each course is a source.
- **Exit ticket** — **built 2026-08-05**: in-app submissions + Google-Form CSV import (rows matched by email, content-hash idempotent, per-student cap). The platform/API-based ingest variant remains open.
- **Generic activity template (SPA-like)** — **built 2026-08-05**: teacher defines a list of questions/assignments (items) and the **minimum count a student must finish**; completing ≥ minimum → SP (awarded once).
- **Peer endorsement chain (teach-to-learn)** — **built 2026-08-04** — workflow plugin. The teacher seeds the first
  holder of each topic; a holder can endorse a peer into that topic after checking them
  (short viva), and that peer can then endorse others — a directed trust graph rooted at the
  teacher. Collusion resistance, all enforced server-side against the DB: endorser must
  already hold the item; no self-endorsement; **no mutual endorsement** (if A ever endorsed B,
  B may never endorse A — course-wide, permanent); per-mentor cooldown; caps on endorsements
  per mentor and mentors per item; pending requests expire.
  **SP:** a **flat, capped** award to the mentor per valid endorsement, idempotent per
  endorsement. Deliberately *not* the staked variant seen elsewhere — no deposits and no
  penalty for a bad endorsement (positive-only SP), and no percentage-of-balance math
  (it compounds inequality: the same action would pay a rich student more than a poor one).
  A read-only PageRank over the graph is a display only and never feeds SP.
(We build + enhance these one at a time.)

## Testing
"Complete end-to-end" = drive the real flow (seed → hit actual API → drive UI), not only unit tests. Report output each phase; proceed on approval.
