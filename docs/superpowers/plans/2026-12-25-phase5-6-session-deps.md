# Phase 5 & 6 Implementation Plan: Session Invalidation & Safe Dependency Updates

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement server-side JWT session invalidation on logout and password change without disrupting OTP or existing auth flows, and apply all compatible non-breaking dependency updates without forced major upgrades.

**Architecture:** Add a monotonic `token_version` integer column on `users` via non-destructive migration `011_session_revocation`, embed `tv` in all JWTs signed by `signToken`, validate `payload.tv === db.token_version` in `requireAuth`, increment `token_version` on `POST /api/auth/logout` and `PATCH /api/auth/password`, and rotate the caller's token cleanly in `changePassword` + `AuthContext`. For dependencies, run compatible `npm update` within existing major version constraints, tighten lower-bound semver floors where resolved patches exist, and document remaining major-only audit items in `docs/DEPENDENCY_AUDIT.md`.

**Tech Stack:** Node.js `node:sqlite`, `jsonwebtoken`, Express 4, React 18, `node:test`, Supertest, Vitest

**Spec / Source Findings:**
- `docs/audit/07_SECURITY_AUDIT.md` (`SEC-01`, `SEC-06`)
- `docs/audit/12_TECHNICAL_DEBT.md` (`TD-13`)

## Global Constraints

- Follow strict TDD (`test-driven-development` skill) for Phase 5 session invalidation changes.
- Preserve existing registration, OTP verification, cooldown, and fail-closed email flows.
- Never force major dependency upgrades (`zod` v4, `nodemailer` v11, `node-cron` v4, `react-router-dom` v7, `jsdom` v29, `vitest` v5).
- Never modify existing real user data (`backend/data/jobtrack.db`) or expose secrets.
- Do not commit, push, merge, or deploy.

---

### Task 1: Add Session Revocation Regression Tests (Phase 5 — RED)

**Files:**
- Modify: `backend/tests/auth.test.js`
- Modify: `frontend/tests/app.test.jsx` (verify `AuthContext.changePassword` rotates token & keeps user signed in on Profile update, and logout clears session)

- [ ] **Step 1: Add failing backend regression tests to `backend/tests/auth.test.js`**

Test cases:
1. **Logout invalidates active JWT server-side:** After `registerAndVerifyUser` / `login`, call `POST /api/auth/logout` with `token1` (`200`), then reuse `token1` on `GET /api/auth/me` and `POST /api/auth/logout` -> both MUST fail with `401 UNAUTHORIZED`; subsequent `POST /api/auth/login` issues fresh `token2` which succeeds (`200`) on `GET /api/auth/me`.
2. **Password change invalidates prior JWTs and rotates caller session safely:** User logs in twice (`tokenA`, `tokenB`). Call `PATCH /api/auth/password` using `tokenA` -> returns `200` with `message: 'Password updated successfully'` and a fresh rotated `token`. Prior tokens (`tokenA` and `tokenB`) MUST immediately fail with `401 UNAUTHORIZED` on `/api/auth/me`, while the rotated `token` works (`200`), and tokens minted without a matching `tv` claim are rejected (`401`).
3. **Non-destructive migration `011_session_revocation`:** Verify a pre-011 DB (migrated to `010_resume_matcher` without `token_version`) cleanly migrates via `runMigrations(db)` preserving existing users with `token_version = 1`.
4. **Unverified / OTP login flows preserved:** Calling logout/password flows never bypasses `email_verified` checks.

- [ ] **Step 2: Run `node --test --test-timeout=60000 backend/tests/auth.test.js` to verify RED failure**

Expected: FAIL because `logout` is currently a no-op and `changePassword` does not revoke existing JWTs.

---

### Task 2: Implement `011_session_revocation`, `token_version` Checks, Logout & Password-Change Rotation (Phase 5 — GREEN)

**Files:**
- Modify: `backend/src/db/schema.sql`
- Modify: `backend/src/db/migrate.js`
- Modify: `backend/src/services/authService.js`
- Modify: `backend/src/controllers/authController.js`
- Modify: `backend/src/middleware/auth.js`
- Modify: `frontend/src/context/AuthContext.jsx`
- Modify: `frontend/tests/app.test.jsx` (if needed, add `ProfilePage` password change test verifying rotated token stored in `localStorage`)

- [ ] **Step 1: Add `token_version` column to `schema.sql` and `011_session_revocation` migration in `migrate.js`**
- [ ] **Step 2: Update `authService.js` (`signToken`, `getUserAuthRecord`, `loginUser`, `verifyEmailCode`, `logoutUser`, `changePassword`)**
- [ ] **Step 3: Wire `logoutUser` in `authController.js` and enforce `tv` claim match in `middleware/auth.js`**
- [ ] **Step 4: Update `AuthContext.jsx` `changePassword` to persist rotated `res.token` and `res.user`**
- [ ] **Step 5: Run backend + frontend auth tests to verify GREEN**

Run: `node --test --test-timeout=60000 backend/tests/auth.test.js` and `npm run test:frontend`
Expected: PASS

---

### Task 3: Review & Apply Compatible Non-Breaking Dependency Updates (Phase 6)

**Files:**
- Modify: `backend/package.json` & `backend/package-lock.json`
- Modify: `frontend/package.json` & `frontend/package-lock.json`
- Create: `docs/DEPENDENCY_AUDIT.md`

- [ ] **Step 1: Run `npm --prefix backend update` and `npm --prefix frontend update` (strictly non-breaking within semver)**
- [ ] **Step 2: Align lower-bound semver floors in `backend/package.json` and `frontend/package.json` to current verified compatible minor/patch versions without touching any major version (`express ^4.22.3`, `helmet ^8.3.1`, `nodemailer ^6.10.1`, `pdfkit ^0.15.2`, `zod ^3.25.76`, `dotenv ^16.6.1`, `multer ^1.4.5-lts.2`, `react-router-dom ^6.30.6`, `vite ^6.4.6`, `vitest ^2.1.9`, `@vitejs/plugin-react ^4.7.0`, `@testing-library/jest-dom ^6.9.1`)**
- [ ] **Step 3: Document all remaining `npm audit` findings in `docs/DEPENDENCY_AUDIT.md`** (recording exact backend 4 / frontend 10 counts, why each remaining CVE requires a breaking major upgrade avoided in this phase, practical exploitability posture, and upgrade roadmap).

---

### Task 4: Timed Full Verification Gate

- [ ] **Step 1: Run all suites with explicit timeouts**
  - `npm run test:backend` (timeout-guarded)
  - `npm run test:frontend`
  - `npm run verify:integration`
  - `npm run build:frontend`
- [ ] **Step 2: Verify `git status --short` confirms no real user DB modifications, no secrets exposed, and no commits/pushes/merges/deploys.**
