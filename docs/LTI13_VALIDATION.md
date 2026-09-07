# SPEngine — Real-LMS validation checklist

All Phase A–C E2E runs against the local mock (`tests/mock-platform`). Before calling the
LTI work production-ready, validate against a real LMS. Canvas dev sandbox is the
reference; Moodle via Docker is a fully-local alternative.

## Prerequisites

1. **Public tool URL.** The LMS must reach our `redirect_uri` and JWKS. Either:
   - deploy the API behind a tunnel: `ngrok http 4000`, or
   - push the branch and run on a real server.
2. **Run locally:** `mongod` + `node src/server.js` (API on :4000) + optionally the client.
3. **A Canvas instance** (free dev at `canvas.instructure.com`) or Moodle Docker.

## 1. Register the tool in the LMS

- Open the tool's registration manifest:
  `GET http://<public-host>/api/lti/.well-known/lti-configuration`
  (also at `/api/lti/registration`). Save the `public_jwks_url`, `oidc_initiation_url`,
  and `target_link_uri`.
- In Canvas: **Admin → Developer Keys → + Developer Key → LTI Key** → "Paste JSON" the
  manifest (or enter URLs manually). Record the **Client ID**.
- In the LMS, install the tool and create a course/section with a few students + a teacher.

## 2. Register the platform in SPEngine

- Log in as admin (`admin@spengine.local` / from `.env`) → **LTI platforms**.
- Register the LMS using values from its developer-key/tool-config screen:
  - issuer: `https://canvas.instructure.com`
  - client ID: the Canvas key
  - auth endpoint: `https://canvas.instructure.com/api/lti/authorize_redirect`
  - token endpoint: `https://canvas.instructure.com/login/oauth2/token`
  - JWKS URL: `https://canvas.instructure.com/api/lti/security/jwks`
  - deployment IDs: `1` (Canvas returns the deployment id in `id_token`; adjust to match)

## 3. Validate Phase A — SSO / launch

- From the LMS course, click the SPEngine link (course_navigation placement).
- Expect: OIDC login → our `/launch` verifies the id_token → browser lands in SPEngine
  logged in, on the mapped course.
- Check the course was auto-created and the teacher is the owner (Members tab).
- Re-launch as a student: course is reused, student gets a membership.
- Regression: launch twice quickly — the second must not fail (nonce/state replay).

## 4. Validate Phase B — NRPS roster sync

- As the teacher, open **LMS tab → Sync roster**.
- Expect members from the LMS roster to appear in the Members tab; summary shown.
- Add a student in the LMS, re-sync → they appear. Remove (deactivate) → re-sync and
  confirm the summary reflects it.
- Confirm the access-token exchange worked: check API logs for any `badGateway` 502s.

## 5. Validate Phase C — AGS grade passback

- Create a generic activity (or reuse an existing one with SP awards).
- As the teacher: **LMS tab → Push grades** for the activity.
- In the LMS gradebook, the line item appears (label = activity title) and students who
  earned SP have the correct score. Re-push is idempotent (no duplicate grade entries).
- Confirm `scoreMaximum` equals the activity's config (e.g. `spOnCompletion`), or set it
  explicitly via `POST /api/courses/:id/ags/lineitems { activityId, scoreMaximum }`.

## 6. Key rotation

- As admin: **LTI platforms → Rotate key**.
- In the LMS, re-launch and re-sync to confirm the LMS accepts the new JWKS
  (`Cache-Control: no-store` forces a fresh fetch). The old key stays published 7 days.

## Known scope limits (do not treat as bugs)

- Students with `0` earned SP are **skipped** on grade push (not posted as
  `Initialized`/`Pending`).
- Only `LtiResourceLinkRequest` launches are handled (deep linking is Phase D).
- The mock's `/nps` returns one fixed roster; the real LMS is where per-context rosters
  are exercised.
