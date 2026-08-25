# SPEngine — Spurti Points Engine

A programmable, **per-course reward engine** built on **Spurti Points (SP)**. SPEngine is a
standalone MERN application: a teacher spins up a course, **enables the modules they want**
from a bucket (attendance, exit tickets, generic activities, Spandan polls, Vibe courses, leaderboards, rewards,
goals…), and awards SP through those modules. Students earn SP, set goals, make commitments,
climb weekly/league leaderboards, and redeem rewards. An admin oversees everything.

Full architecture and the phase-by-phase build plan live in [`docs/PLAN.md`](docs/PLAN.md).

---

## Highlights

- **Roles:** Admin (global) · Teacher · Student — with **per-course** membership roles (a user can teach one course and learn in another).
- **SP ledger:** append-only, **idempotent**, atomic balances, permanent levels (spending never lowers your level).
- **Module bucket per course** — enable only what you need:
  | Module | What it does |
  |---|---|
  | 🗓️ **Attendance** | Zoom-CSV import or manual marking → banded SP by attendance % |
  | 🎟️ **Exit Tickets** | In-app ticket or Google-Form CSV import → fixed SP per completed ticket |
  | 📋 **Generic Activities** | A checklist of questions/assignments; finishing the minimum earns SP once |
  | ✅ **Checklist** | Teacher lists questions/assignments + a minimum count; students tick items off → flat SP once the minimum is reached |
  | 🤝 **Peer Endorsement Chain** | Teach-to-learn: the teacher seeds the first holder of a topic; a holder endorses a peer after checking them, and that peer can endorse others → flat SP per valid endorsement (no staking, nothing deducted) |
  | 📊 **Spandan Polls** | Sync poll sessions from the Spandan Research API → banded SP by correctness |
  | 🎬 **Vibe Courses** | Sync video-course completion from Vibe (multi-course) → banded SP by completion % |
  | 🏆 **Leaderboards & Leagues** | Weekly reset boards, a 5-tier league ladder (promote/relegate), monthly seasons, opt-in hide |
  | 🎁 **Rewards Store** | Students spend SP on rewards you configure (stock, limits, fulfilment) |
  | 🎯 **Goals & Commitments** | Student-set goals (with bonus) + teacher-enabled per-activity commitments |
- **Extensible:** a small **plugin framework** (activity + connector plugins) — adding a new SP source is "implement the contract + register."

## Tech stack

- **Backend:** Node + Express, MongoDB (Mongoose), JWT auth (access + refresh), Zod validation, `node-cron` (weekly/season resets), Multer + csv-parse (CSV import).
- **Frontend:** React + Vite, React Router, Tailwind CSS.

---

## Prerequisites

- **Node.js 18+** (developed on Node 26)
- **MongoDB** running locally at `mongodb://127.0.0.1:27017` (or set `MONGO_URI`)

## Setup & run (local)

```bash
git clone https://github.com/vicharanashala/SpEngine.git
cd SpEngine

# 1) Backend
cd server
npm install
cp .env.example .env          # tweak if needed (works as-is for local dev)
npm run seed                  # idempotent demo data (users, a demo course, rewards)
npm run dev                   # API on http://localhost:4000

# 2) Frontend (in a second terminal)
cd ../client
npm install
npm run dev                   # UI on http://localhost:5173
```

Then open **http://localhost:5173**. Health check: **http://localhost:4000/api/health**.

---

## How to log in

`npm run seed` creates these demo accounts:

| Role | Email | Password |
|---|---|---|
| **Admin** | `admin@spengine.local` | `admin12345` |
| **Teacher** | `teacher@spengine.local` | `demo12345` |
| **Student** | `student1@spengine.local` | `demo12345` |
| **Student** | `student2@spengine.local` | `demo12345` |

On the login screen the **demo buttons** fill these in for you. You can also **Register** a new
Teacher or Student account (admin accounts are created only by seeding). A seeded **"Demo Course"**
(owned by the teacher, with the two students, some SP, and a few rewards) is ready to explore.

### Quick tour
- **Teacher:** *New course* → tick the **modules** you want → open the course → work through the
  **tabs**: *Members* (enroll by email, award SP), *Activities* (create attendance / exit tickets / generic activities),
  *Connectors* (Spandan / Vibe), *Leaderboards*, *Rewards*, *Settings* (toggle modules anytime).
- **Student:** open a course → *Home* (SP card, level, goals), *Activities* (submit / commit),
  *Leaderboards*, *Rewards* (spend SP).

---

## Configuration (`server/.env`)

| Var | Purpose |
|---|---|
| `PORT` | API port (default 4000) |
| `MONGO_URI` | MongoDB connection string |
| `CLIENT_ORIGIN` | Allowed CORS origin (default `http://localhost:5173`) |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | JWT signing secrets — **change for any real deployment** |
| `JWT_ACCESS_TTL` / `JWT_REFRESH_TTL` | Token lifetimes |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Seed admin credentials |

> Connector secrets (Spandan `X-Research-Key`, Vibe auth token) are **not** in `.env` — a teacher
> sets them per course in the UI; they're stored in the DB and **masked** in API responses.
> The Vibe/Spandan connectors also accept a **pasted API-shaped payload** so they work offline
> (e.g. when an external API is auth-gated).

`server/.env` is **git-ignored** — never commit real secrets.

---

## Project structure

```
SpEngine/
  server/
    src/
      config/        env, db, scheduler, module catalog
      models/        User, Course, Membership, SpTransaction, Activity, Reward, ...
      services/      ledger, goals, commitments, leaderboard, redemption, spandan, vibe, peerReview
      plugins/       attendance, peerReview, spandanPoll, vibeCourse (+ registry)
      controllers/   route handlers
      routes/        API routes
      middleware/    auth, course access, validation, error handling, upload
      seed/          idempotent demo seed
  client/
    src/             React app (auth, theme, pages, components)
  docs/
    PLAN.md          architecture + phase-by-phase build plan & roadmap
```

## API overview

Base URL `http://localhost:4000/api`.

- `GET /health` — liveness + DB state
- `POST /auth/register` · `POST /auth/login` · `POST /auth/refresh` · `GET /auth/me`
- `GET /modules` · `GET /plugins` — module/plugin catalogs
- `GET|POST /courses`, `GET|PATCH /courses/:id`, `.../members`
- Per course: `.../sp/*` (award, balances, ledger), `.../activities/*` (+ `/peer/*`, `/endorsement/*`),
  `.../goals`, `.../commitments`, `.../leaderboards/*`, `.../rewards` & `.../redemptions`,
  `.../connectors/:type/*` (Spandan, Vibe)

---

## Status & roadmap

Built and tested: the core engine (auth/RBAC, courses, SP ledger), **Attendance**, **Goals &
Commitments**, **Leaderboards/Leagues/Seasons**, **Rewards store**, **Exit Tickets**, **Generic
Activities**, **Checklist**, **Peer Endorsement Chain**, the **Spandan** + **Vibe** connectors,
and the module-bucket UI.

Planned next (see `docs/PLAN.md`): the generic **Integration API** (per-course API keys for
orgs/LMS to push data) and **LTI 1.3** (SSO + roster + gradebook passback) for turnkey LMS
integration, plus **Project Phases** workflow activities.

## Security note

For anything beyond local development: change the JWT secrets and the seeded demo passwords,
run MongoDB with auth, and keep `server/.env` out of version control (already git-ignored).

---

*A Vicharanashala project.*
