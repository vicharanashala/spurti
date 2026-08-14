# SPEngine — LTI 1.3 Integration Scope

Target: turn SPEngine into an LTI 1.3 **tool** so students/teachers launch from an LMS (SSO), with roster sync (NRPS) and grade passback (AGS) mapping SP → line-item scores.

**Library choice: `jose` (not `ltijs`).** Rationale: SPEngine is fully hand-rolled (Express + Zod + JWT, zero `passport`/`express-session`). `ltijs` pulls in its own session/auth stack and obscures the OIDC handshake; `jose` gives us full control over RS256/JWKS, nonce/state replay protection, and token exchange — and it matches the repo's preference for small, composable libraries (`jsonwebtoken` is already used for internal HS256).

**Validation LMS: Canvas dev sandbox** (free instance at `canvas.instructure.com`). Fallback: self-hosted Moodle via Docker. Mock platform in `tests/` is primary development target so every phase is CI-testable without an external LMS.

---

## What LTI 1.3 requires (IMS spec in brief)

1. **OIDC login initiation** — LMS sends the user to our `/lti/login` with `iss`, `client_id`, `login_hint`, `target_link_uri`, `lti_message_hint`, `nonce`.
2. **OIDC auth request** — we generate a `state` + store the `nonce`, redirect back to the platform's auth endpoint.
3. **Launch (`id_token`)** — LMS returns an RS256-signed `id_token` + `state`. We verify the signature (via cached JWKS), then validate `iss`, `aud`, `azp`, `nonce`, `exp`, `iat`.
4. **Service calls (NRPS / AGS)** — we exchange a `client_assertion` (RS256 JWT signed with our tool private key) for an OAuth2 access token at the platform's token endpoint, then call the service endpoints.
5. **Gradebook (AGS)** — create/update line items per activity, then post `scoreMaximum` (usually SP max) and `scoreGiven` (SP earned) per student.

The `id_token` claims we rely on:
- `sub` / `https://purl.imsglobal.org/spec/lti/claim/sub` — platform user id (stable identity; email may change, so identity = `(iss, sub)` not email).
- `https://purl.imsglobal.org/spec/lti/claim/roles` — `Instructor` / `Learner` / `Administrator`.
- `https://purl.imsglobal.org/spec/lti/claim/context` → `context.id` (maps to our Course), `label`, `title`.
- `https://purl.imsglobal.org/spec/lti/claim/deployment_id` — deployment identifier (used with `context.id` for mapping).
- `https://purl.imsglobal.org/spec/lti-ags/claim/endpoint` (service endpoint claim for AGS).
- `https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice` (service endpoint claim for NRPS).
- `message_type` (`LtiResourceLinkRequest`, `LtiDeepLinkingRequest`).

---

## Design decisions

| Topic | Decision | Notes |
|---|---|---|
| Auth library | `jose` (RS256 verify/sign, JWKS, client_assertion) | Hands control to our middleware; avoids `ltijs` session/cookie drag |
| State / nonce store | In-memory `Map` with TTL + replay guard (no DB write per handshake) | Fast; expires after 5 min |
| User identity | `(iss, sub)` primary; `email` secondary; `User.lti[]` array | Email may not be delivered in claims |
| Course mapping | `Course.ltiContext`: `{ iss, deploymentId, contextId }` → Course; new `LtiContext` collection optional if multi-deployment per course needs tracking | Auto-provise Course + Membership on first launch |
| Member mapping | `Membership` via `enrollMembers` (reuse existing bulk upsert by email) | NRPS roster sync = bulk `Membership` creation |
| Grade mapping | Per-activity line items (`Activity` → `SpTransaction` ledger is source of truth) | `postTransaction` idempotency keys for score sync |
| Plugin funnel | Integration endpoint resolves `plugin.ingest({ mode, body/file })` for plugins that declare `manual` / `csv` ingest modes | Existing idempotency / SP delta logic applies automatically |
| Key storage | SHA-256 hash + 4-char hint stored on `Course`; plaintext shown once to teacher on generate/rotate | Follows connector-pattern secret storage, but hashes instead of plaintext |
| Client entry | New public `/lti/launch` route before the auth gate (`App.jsx`) → bootstraps `AuthContext` and redirects to Dashboard / CourseDetail | No cookies needed |
| Deep linking | Deferred (Phase D) — out of initial PR scope |

---

## Data model changes

### New collections / fields

`LtiPlatform` (new model)
- `issuer`: URL (e.g. `https://canvas.instructure.com`)
- `clientId`: string (platform-registered tool client id)
- `authEndpoint`: URL
- `tokenEndpoint`: URL
- `jwksUrl`: URL
- `deploymentIds`: array of strings
- `scopes`: array of strings (e.g. `https://purl.imsglobal.org/spec/lti-ags/scope/lineitem` for AGS)
- `publicKey` / `cachedPublicKey`: RS256 public key for token verification (cached per `iss`)
- `createdBy`: `ObjectId` (admin/teacher who registered it)

`Course`
- `ltiContext`: `{ iss: String, deploymentId: String, contextId: String }` (optional; set by first LTI launch)
- `integration`: `{ keyHash: String, keyHint: String, createdAt: Date }` (push-Integration API, added in PR #4)

`User`
- `lti`: array of `{ issuer: String, subject: String, platformUserId: String, createdAt: Date }`

`LtiState` (optional; can be in-memory Map instead of DB — recommend Map first)
- `nonce`: string + `state`: string + `expiresAt`: Date
- If DB approach needed: unique index `(nonce, state)`

`Course` + `Membership` updates:
- `Membership.joinedAt` / `cohortWeek` already handled; NRPS sync uses existing `enrollMembers` logic (bulk `updateOne` upsert by `(courseId, userId)`).

---

## Endpoints (new + changed)

### Public (no JWT; auth by `x-integration-key` or by OIDC redirect)

`GET /api/.well-known/lti-configuration` — registration info for LMS admin import.
`GET /api/.well-known/jwks` — tool's RS256 public key (JWKS format).

`GET/POST /api/lti/login` (login initiation; query params from platform)
- Validates `iss`, `client_id`, `lti_message_hint`, `login_hint`, `target_link_uri`, `deployment_id`.
- Looks up `LtiPlatform` by `iss` + `client_id`.
- Stores `nonce` + `state` (Map/DB) with 5-min TTL.
- Redirects to platform auth endpoint (`authEndpoint`) with `scope=openid ...`, `login_hint`, `redirect_uri`, `client_id`, `state`, `nonce`.

`GET/POST /api/lti/launch` (launch handler; receives `id_token` + `state`)
- Verifies `state` replay protection.
- Fetches platform JWKS (`jwksUrl`); caches in memory (`cachedPublicKey`) with `Cache-Control: max-age=3600`.
- Verifies `id_token` RS256 signature; validates claims (`iss`, `aud`, `azp`, `sub`, `nonce`, `exp`, `iat`, `message_type`, `resource_link`).
- Extracts roles; maps `Instructor` → `teacher`, `Learner` → `student`, `Administrator` → `admin` (with global bypass logic for admin).
- Upserts user: `email` fetched from `https://purl.imsglobal.org/spec/lti/claim/custom` claim or `email_verified` claim (if present); if absent, creates user with no email (`email` optional for LTI users? — check Mongoose schema; currently required). **Decision**: create a synthetic email `lti-{sub}@{iss}` for users without email, or make email nullable for LTI users. **Recommendation**: keep `email` nullable in DB for LTI users (add `nullable` to schema); this avoids synthetic emails.
- Maps / creates course from `context.id`: if `ltiContext` already exists → reuse; else creates new Course (`ownerId` = mapped instructor; `title` from claim `context.title` or default; `status` = `active`).
- Creates / updates `Membership` via bulk upsert (`updateOne({ courseId, userId })`) using `enrollMembers` logic; roles mapped from claim roles.
- Issues internal access token (`postTransaction` is not needed here — just mint JWT via `signAccessToken` using `user.id`, `user.role`).
- Redirects client to the appropriate course/dashboard with the token (e.g. URL fragment or cookie). **Approach**: redirect to `/lti/redirect?token=<accessToken>&courseId=<courseId>`; the client's new `/lti/launch` route reads this and bootstraps the session.

`GET /api/courses/:courseId/integration` (teacher, JWT) — status.
`POST /api/courses/:courseId/integration/key` (teacher) — rotate key.
`DELETE /api/courses/:courseId/integration/key` (teacher) — revoke key.

`POST /api/integration/:courseId/ingest` (public, `x-integration-key` header) — push data; funnels into plugin `ingest`.

---

## Client changes

`client/src/pages/LtiRedirect.jsx` (new public route `/lti/redirect`):
- Reads `token` + `courseId` from URL params / fragment.
- Calls `/auth/me` with the token; sets `AuthContext.user`.
- Redirects to `/courses/<courseId>` (student) or `/` (teacher/admin).

`client/src/pages/CourseDetail.jsx`:
- Already has `tab` gating; no change needed — the `LTI` module becomes another `enabledModules` option (once implemented, it doesn't add a new tab — it just enables the course to be launched from LMS). The Integration tab (PR #4) remains for key management.

`client/src/components/CourseIntegration.jsx` (PR #4):
- Shows `GET` results; generates / rotates / revokes; displays curl example. Fine for Phase A.

---

## Implementation phases

### Phase A — SSO / Launch ✅ SHIPPED
**Status:** Implemented, mock-platform E2E green, committed on `feature/lti13-phase-a` (`80b3bba`).
**Deliverables:**
- `LtiPlatform` model + seed/test fixtures.
- `jose` dependency in `server/package.json`.
- `/lti/login` + `/lti/launch` endpoints with full claim verification.
- `User.lti[]` array; `Course.ltiContext`; `email` nullable for LTI users.
- `LtiState` (in-memory Map with TTL; no DB overhead).
- `client/src/pages/LtiRedirect.jsx`; `App.jsx` adds route.
- `tests/mock-platform/` — local mock LMS (fake JWKS, auth endpoint, token endpoint) that generates a valid `id_token` for the test.
- E2E: launch from mock platform → user created/reused → course mapped/reused → session bootstrapped → course detail loaded.

**Files affected:**
`models/LtiPlatform`, `models/LtiState`, `models/User`, `models/Course`; `controllers/lti.controller.js`; `routes/lti.routes.js`; `routes/index.js`; `middleware/auth.js` (extend `requireAuth` for LTI tokens); `client/src/pages/LtiRedirect.jsx`; `client/src/App.jsx`.

**Testing:** Mock platform in `tests/` serves the auth endpoint and JWKS; E2E script launches the full flow without an external LMS. Once green, validate against Canvas dev sandbox once.

### Phase B — Roster (NRPS) ✅ SHIPPED
**Status:** Implemented, mock-platform E2E green, committed on `feature/lti13-phase-a` (`5a44429`).
**Deliverables:**
- `POST /courses/:courseId/activities/:activityId/results/nrps`? Actually NRPS is a teacher-triggered sync or automatic on launch. The spec says NRPS is called by the tool. Approach: either (a) sync on first launch (if membership count changed), or (b) expose a `POST /courses/<id>/members/nrps` endpoint the LMS triggers via NRPS service claim.
- `POST /lti/nrps` (public, `x-integration-key` or OAuth2 access token via client_assertion exchange). Given the complexity of OAuth2 access-token exchange, Phase B includes:
  - Tool private RS256 key (`LtiToolKey` or persistent file) for `client_assertion` signing.
  - Token endpoint (`POST /token`) that exchanges `client_assertion` for `access_token`.
  - NRPS endpoint (`POST /api/nrps/:courseId`) that calls NRPS endpoint with the access token, maps roles, and uses `Membership.bulkWrite` upsert.

**Files affected:** `controllers/nrps.controller.js`; `routes/nrps.routes.js`; `services/nrps.js` (token exchange + roster fetch); `models/LtiToolKey` or file storage.

**Testing:** Mock platform exposes `/token` and `/members` endpoints; E2E verifies bulk membership creation.

### Phase C — Gradebook (AGS) ✅ SHIPPED
**Status:** Implemented, mock-platform E2E green, committed on `feature/lti13-phase-a` (`8453216`).
**Deliverables:**
- Endpoints: `POST /api/ags/lineitems` (create/update per-activity line item; `label` = activity title, `resourceLinkId` = `activityId`, `scoreMaximum` = `spOnCompletion` or max SP from plugin); `POST /api/ags/scores` (post per-student SP earned based on `SpTransaction` ledger).
- `SpTransaction` query filters by `(courseId, userId, activityId)` to compute `scoreGiven` = total SP from activity transactions; `scoreMaximum` = activity's max SP (from plugin config or hard-coded).
- Idempotency: `SpTransaction.idempotencyKey` ensures the same award isn't double-posted. AGS post uses the same `postTransaction` call; the `SpTransaction` unique index prevents duplicate SP entries, which translates to no duplicate AGS scores.
- Client: optional — no new UI needed; the grade passback is invisible to users (teacher sees a sync status in Integration tab).

**Files affected:** `controllers/ags.controller.js`; `routes/ags.routes.js`; `services/ags.js`.

**Testing:** Mock AGS endpoints (`POST /lineitems`, `POST /scores`) receive requests and return `id`; E2E verifies score values match SP ledger.

### Post-Phase-C add-on — teacher LMS tab (uncommitted at time of writing)
- `GET /api/courses/:courseId/lti/status` (teacher) exposes the LTI mapping, service URLs,
  last-sync summaries (`Course.ltiContext.lastRosterSync`, `Activity.ltiLineItem.lastScoreSync`),
  and per-activity line items.
- `client/src/components/CourseLti.jsx` + a "LMS" tab on `CourseDetail.jsx`: "Sync roster"
  and per-activity "Push grades" buttons wrapping the NRPS/AGS endpoints.

### Phase D — Deep Linking + polish
**Status:** Not started. Deferred items:
- Deep Linking (`message_type` = `LtiDeepLinkingRequest`): `POST /lti/deep` creates resource links in LMS (optional; only if platform supports it).
- `client/src/App.jsx` handles multiple `courseId` contexts (student enrolled in multiple LTI courses from different contexts).
- Admin page (`/admin/platforms`) for managing registered `LtiPlatform` entries.
- Key rotation / JWKS rotation handling.
- Per-activity line-item configuration in the Integration settings.
- Real-LMS validation (Canvas dev sandbox / Moodle Docker) — all E2E so far runs against the local mock.

---

## Open questions before Phase A starts

1. **Target LMS for Phase A gate** — Canvas free dev instance (recommended), Moodle Docker, or both? Canvas has the best docs but requires a real URL (ngrok) for the redirect URI; Moodle can run fully local, which makes CI and offline dev easier.
2. **Email for LTI users** — the `User` schema requires `email` (required, unique, indexed). Should `lti` users create synthetic emails (`lti-{sub}@{iss}`) or should the schema allow `email: null` for federated users? **Recommendation**: make `email` nullable for `lti` users — synthetic emails pollute analytics, and `email` is never required by the LTI spec.
3. **Auto-create course vs reuse by context** — when a user launches with a new `context.id`, create a new `Course` (with owner = mapped instructor) or look up an existing course mapped to `(iss, contextId)` in `Course.ltiContext`? **Recommendation**: reuse if `ltiContext` exists; else create new (so each LMS section is its own SP economy). Update `Course` schema with `ltiContext`.
4. **Module bucket status** — the `ModuleChecklist.jsx` already shows `coming-soon`; should `lti` become selectable once Phase A is done? Yes — after Phase A lands, flip `lti` from `coming-soon` to `available` in `config/modules.js`.
5. **Grade mapping** — per-activity line items (default: one per activity, `scoreGiven` = SP earned) or one course-level line item? Per-activity is the default (maps cleanly onto SP ledger). Confirm this is acceptable.

---

## Key files to create / modify in Phase A

**New server files:**
- `models/LtiPlatform.js`
- `controllers/lti.controller.js`
- `routes/lti.routes.js`
- `services/lti.js` (key manager, JWKS handler, nonce/state store)
- `tests/mock-platform/` (fake auth endpoint, JWKS server, token endpoint, `id_token` generator using `jose` to sign RS256 claims with mock private key)

**Modified server files:**
- `app.js` (add `express.text` or `express.raw` for CSV push — but note public `/api/lti/login` + `/lti/launch` don't need this; only `/api/integration/:courseId/ingest` already has it, which Phase A doesn't change)
- `models/Course.js` (`ltiContext` + `integration`)
- `models/User.js` (`lti[]` array; `email` nullable for federated)
- `routes/index.js` (`/lti` mount)
- `config/env.js` (optional `LTI_MOCK_KEY` for tests)

**New client files:**
- `pages/LtiRedirect.jsx`
- `pages/AdminPlatforms.jsx` (optional Phase D)

**Modified client files:**
- `App.jsx` (add `/lti/redirect` route before auth gate)
- `CourseDetail.jsx` (tab gate remains unchanged — `lti` module doesn't add a new tab)
- `ModuleChecklist.jsx` (flip `lti` to `available` after Phase A lands; already done in PR #4)

---

## Testing strategy

- **Mock platform** (`tests/mock-platform/`): runs on a separate port (`localhost:9000` or similar) and serves the full OIDC handshake (`login` endpoint, `jwks`, `token` endpoint, `members` endpoint for NRPS, `lineitems` / `scores` endpoints for AGS). Generates `id_token` claims using a mock RS256 private key.
- **E2E flow (Phase A):**
  1. Mock LMS → `GET /api/lti/login` → redirect to mock auth endpoint.
  2. Mock auth endpoint → redirect back to `/lti/launch` with signed `id_token`.
  3. Launch verifies token, creates/reuses user, creates/reuses course, issues SPEngine access token.
  4. Client `/lti/redirect` consumes token, bootstraps session, loads `/courses/<courseId>`.
- **CI gate:** Before Phase B and before Phase C, run mock-platform E2E against the new server.

---

## Security notes

- The `id_token` must have a short `exp` (≤ 10 min) and a single-use `nonce`.
- The `client_assertion` (for NRPS/AGS token exchange) must be signed with the tool's RS256 private key, include `iss` = tool's `client_id`, `aud` = platform token endpoint, and have a short `exp`.
- `state` replay: store for 5 min only; discard after first read.
- `lti` user identity: don't trust `sub` alone — always combine with `iss` to prevent cross-platform impersonation.
- `Course.ltiContext`: don't allow a student to manipulate this; only created server-side on launch.

---

## Deferred items from PR #4

- `docs/LTI13_SCOPE.md` (this file) — the spec document.
- Actual LTI 1.3 code — all Phase A–D files.
- Integration API (`server/src/routes/integration.routes.js`, etc.) is already in PR #4; it feeds into Phase B/C's plugin ingest.
- Module bucket status (`Project Phases` + `LTI 1.3` coming-soon) — flip to available after Phase A ships.
