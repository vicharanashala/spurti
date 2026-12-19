# Dev Log: SPEngine build + GitHub push

**Date:** 2026-08-03
**Topic:** Built SPEngine (standalone Spurti-Points reward engine, MERN) from scratch through the core engine + most modules, reworked the UI into a module-bucket + tabbed layout, and pushed the code to GitHub.

## Context
- Lives at `~/sakshigit/SPEngine` (`server/` Express+Mongo API, `client/` React+Vite, `docs/PLAN.md`).
- Fully **local**: MongoDB `mongodb://127.0.0.1:27017/spengine`, API :4000, UI :5173.
- Standalone product (not tied to Samagama): any teacher signs up, enables modules from a bucket; orgs/LMS integrate later via a generic API / LTI.
- Architecture + full roadmap in `docs/PLAN.md`.

## What's built (all end-to-end tested, per-phase)
- **Phase 0** scaffold/infra — Zod-validated config, Mongoose, error/validation middleware, idempotent seed.
- **Phase 1** Auth + RBAC — JWT access+refresh, `requireAuth`/`requireRole`, admin route (12/12).
- **Phase 2** Courses + Membership — per-course roles, cohort week, bulk enroll (18/18).
- **Phase 3** SP ledger — append-only `SpTransaction`, atomic `postTransaction` (idempotent + compensating race handling), levels via `highestSpEver`; discretionary award (15/15). Fixed 2 real bugs (racing-dup level inflation; missing-field `$max` backfill).
- **Phase 4** Plugin framework + **Attendance** (Zoom CSV/manual, banded, idempotent reconcile via `awardMany`) (17/17).
- **Phase 5** **Goals** (student-set, auto-achieve bonus) + **Commitments** (teacher-enabled per activity, evaluated on ingest) (19/19).
- **Phase 6** **Leaderboards/Leagues/Seasons** — tz-aware weekly Monday reset, 30-cohort/5-tier ladder promote/relegate (SP never touched), opt-in hide, monthly seasons, `node-cron` scheduler (15/15).
- **Phase 7** **Rewards store** — reserve-stock-then-debit, refunds, level unaffected by spend (17/17).
- **Phase 8** **Peer Review** (workflow plugin) — blind circular assignment, median outlier rejection, author+reviewer SP, idempotent finalize (14/14).
- **Phase 9 (partial)** connectors: **Spandan Polls** (real `spandan.fun/research/sessions` shape, banded by correctness max/top basis) 12/12; **Vibe Courses** (leaderboard API, multi-course, token/offline fallback, banded completion) 11/11.
- **UI rework** — module **checklist on course creation** (`GET /api/modules` + `Course.enabledModules`), **tabbed course page** gated by enabled modules, **Settings** tab to toggle modules (6/6). Light theme default + dark toggle.

## Key design notes (must survive)
- **Plugin framework:** DataSource plugins (attendance) vs workflow (peerReview) vs connector (spandan/vibe), registered in `plugins/registry.js`. Add a module = implement contract + register.
- **Ledger is the single choke point** — every award/spend goes through `services/ledger.js` (`postTransaction` / `awardMany`); idempotency by key; balances are a cache, rebuildable via `recomputeBalance`.
- **Connectors** store secrets in the DB per course (masked in API), accept a pasted API-shaped payload for **offline** sync (Vibe public API is 401-gated).
- **Positive-only SP**; league demotion changes tier only, never SP; redemption never lowers level.

## GitHub
- Pushed to **https://github.com/vicharanashala/SpEngine** — commit `8f16952` on `main` (on top of the repo's `e476b77` initial commit).
- 124 source files; **no secrets** (`server/.env` + `node_modules` git-ignored & verified excluded).
- Full **README.md**: what it is, modules table, setup/run, **login (demo accounts)**, config, structure, API overview, roadmap.
- Push used the stored `sakshivk` HTTPS token (has write to the org repo). `gh` CLI not installed; SSH key not authorized for GitHub — used HTTPS credential store.

## Run / login (recap)
```
cd server && npm install && cp .env.example .env && npm run seed && npm run dev   # :4000
cd client && npm install && npm run dev                                            # :5173 → open it
```
Demo logins: admin@spengine.local / admin12345 · teacher@spengine.local / demo12345 · student1@spengine.local / demo12345.

## Next step (resume here)
- Phase 9 remainder: **Exit tickets** (Google-Form import *or* platform/API), **generic SPA-style activity** (min assignments to finish).
- Then the **Integration API** (per-course API keys + push ingest → the doorway for Samagama-style org feeds AND Tier-1 LMS adapters), and later **LTI 1.3** (SSO + roster + gradebook passback) as its own module.
- This dev log is local (not committed). Commit/push incrementally to the repo as modules land.
