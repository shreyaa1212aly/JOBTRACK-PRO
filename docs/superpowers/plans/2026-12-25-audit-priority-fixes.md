# JOBTRACK-PRO Priority Audit Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve the highest-priority audit findings across the Resume Matcher UI/test contracts, Dark Nocturne glassmorphism CSS tokens, production registration email blueprint configuration, and SQLite write-transaction isolation around SMTP I/O.

**Architecture:** Fix frontend DTO field mapping (`company`, `name` / `latestVersion.original_filename`), `DocumentUploadModal` error object propagation, and undefined CSS custom properties in `glass.css` while preserving all existing glassmorphism styling. On the backend, decouple synchronous SQLite OTP persistence (`node:sqlite` `withTransaction`) from asynchronous `sendVerificationEmail` network delivery with compensating cleanup on delivery failure, and align `render.yaml` so registration email delivery is enabled cleanly via runtime environment secrets.

**Tech Stack:** React 19, Vite, Vitest + React Testing Library, Express 4, Node.js `node:sqlite`, `node:test` + `supertest`, Nodemailer

**Spec / Source Findings:**
- `docs/audit/12_TECHNICAL_DEBT.md` (`TD-01`, `TD-02`, `TD-03`, `TD-04`, `TD-05`)
- `docs/audit/07_SECURITY_AUDIT.md` (`SEC-03`)
- `docs/audit/10_TESTING_QUALITY_AUDIT.md` (Frontend mock drift vs backend DTOs)

## Global Constraints

- Follow strict TDD (`test-driven-development` skill): failing test first (observe RED), minimal fix (observe GREEN), refactor if needed.
- Preserve the existing Dark Nocturne glassmorphism visual design (`tokens.css` and `glass.css`).
- Preserve OTP verification, resend cooldown (`429`), and fail-closed email error responses (`503 EMAIL_SERVICE_NOT_CONFIGURED`, `502 EMAIL_DELIVERY_FAILED`).
- Never expose credentials, tokens, or secrets in files, tests, or output.
- Never modify existing user data in `backend/data/jobtrack.db`.
- Do not commit, push, merge, or deploy.

## Review Focus

1. Resume dropdown option label when a document has `name` + `latestVersion.original_filename` vs missing `latestVersion` (fallback to `name` or `Document #<id>` without `"undefined"`).
2. Application dropdown & prefill behavior using real backend `app.company` (never `app.company_name`) both from `/resume-matcher?applicationId=<id>` URL query and manual dropdown change.
3. `DocumentUploadModal` inline error banner & field-level error rendering when `documentsApi.upload` rejects with an `ApiError` object (and clearing error state when reopening the modal).
4. SQLite transaction lock released BEFORE `transport.sendMail()` is invoked during `registerUser`, `loginUser` (unverified resend), and `resendVerificationCode`, plus compensating cleanup if `sendVerificationEmail` rejects after commit.
5. `render.yaml` blueprint configuration sets `EMAIL_ENABLED: "true"` and declares required SMTP keys (`sync: false` for secrets/credentials) without committing any secret values.

---

### Task 1: Fix Resume Matcher Test Mocks & Add Regression Assertions (Phase 1 — RED)

**Files:**
- Modify: `frontend/tests/app.test.jsx` (`describe('ResumeMatcherPage'...)`)

**Interfaces:**
- Consumes real backend DTOs:
  - `GET /api/applications`: `{ applications: [{ id, company, role_title, status, ... }], pagination }`
  - `GET /api/applications/:id`: `{ application: { id, company, role_title, status, work_mode }, history, documents }`
  - `GET /api/documents` and `POST /api/documents`: `{ document: { id, user_id, name, document_type, is_default, current_version, latestVersion: { id, version_number, original_filename, file_size }, ... } }` (no top-level `original_filename`)

- [ ] **Step 1: Update Resume Matcher mocks in `frontend/tests/app.test.jsx` to match real backend DTOs and add regression assertions**

Update the Resume Matcher tests in `frontend/tests/app.test.jsx` so:
- `/api/applications` and `/api/applications/2` return `company: 'Orbit Systems'` (remove non-existent `company_name`).
- `POST /api/documents` returns `{ document: { id, user_id, name: 'Tailored Resume', document_type: 'resume', is_default: false, current_version: 1, latestVersion: { id, version_number: 1, original_filename: 'tailored-resume.txt', file_size: 400 } } }` (no top-level `original_filename`).
- Assert the Resume `<select>` displays `Tailored Resume — tailored-resume.txt (resume)` (never `undefined`).
- Assert the Application `<select>` displays `Orbit Systems — Backend Engineer`.
- Add test: `'displays inline server error in DocumentUploadModal when resume upload fails'`, verifying `DocumentUploadModal` displays the rejected `ApiError` message (`Uploaded file exceeds limit.`) when `POST /api/documents` returns HTTP `400`.

- [ ] **Step 2: Run frontend tests to verify RED failure**

Run: `npm run test:frontend`
Expected: FAIL on Resume Matcher tests because `ResumeMatcherPage.jsx` reads `app.company_name`, `doc.original_filename`, and passes `err.message` string instead of error object to `DocumentUploadModal`.

---

### Task 2: Fix `ResumeMatcherPage.jsx` Contracts, Modal Error Handling, and `glass.css` Tokens (Phase 1 — GREEN)

**Files:**
- Modify: `frontend/src/pages/ResumeMatcherPage.jsx`
- Modify: `frontend/src/styles/glass.css`

**Interfaces:**
- Consumes `documentsApi.upload(formData)` returning `{ document }`, `ApiError` passed to `DocumentUploadModal` `serverError`.
- Consumes CSS custom properties defined in `frontend/src/styles/tokens.css`: `--text-primary`, `--text-secondary`, `--text-muted`.

- [ ] **Step 1: Update `frontend/src/pages/ResumeMatcherPage.jsx`**

- Change `uploadError` state initialization and resets from `''` to `null`.
- In `handleUploadSubmit`, pass `setUploadError(err)` instead of `err.message || ...`, and build the success toast label with `uploaded.latestVersion?.original_filename || uploaded.name || 'Resume document'`.
- Replace `linkedApp.company_name` and `app.company_name` with `linkedApp.company` and `app.company` in `loadInitialData`, `handleApplicationChange`, and application `<option>` rendering.
- Render resume `<option>` labels safely from `doc.name` and `doc.latestVersion?.original_filename` (with fallback `Document #${doc.id}`).
- Apply existing form utility classes (`className="label"`, `className="select"`, `className="input"`, `className="textarea"`) on matcher form controls so Dark Nocturne glassmorphism styles apply consistently without altering layout.

- [ ] **Step 2: Fix undefined CSS variables in `frontend/src/styles/glass.css`**

In Section 10 (`.jt-matcher-*`, lines 1950–2311), replace all occurrences of undefined tokens:
- `var(--color-text)` → `var(--text-primary)`
- `var(--color-text-secondary)` → `var(--text-secondary)`
- `var(--color-text-muted)` → `var(--text-muted)`

- [ ] **Step 3: Run frontend tests and production build to verify GREEN**

Run: `npm run test:frontend`
Expected: PASS (all Resume Matcher and existing tests green).

---

### Task 3: Add Registration Email Config & Transaction Isolation Regression Tests (Phase 2 — RED)

**Files:**
- Modify: `backend/tests/auth.test.js`

**Interfaces:**
- Tests `registerUser`, `loginUser`, `resendVerificationCode` in `backend/src/services/authService.js` with mock `transport.sendMail` inspecting `db.isTransaction`.
- Tests `render.yaml` declares `EMAIL_ENABLED` enabled (`"true"`) rather than disabled (`"false"`).

- [ ] **Step 1: Write failing backend regression tests in `backend/tests/auth.test.js`**

Add tests asserting:
1. During `registerUser`, `loginUser` (unverified resend), and `resendVerificationCode`, `db.isTransaction` is `false` inside `transport.sendMail()` (SMTP I/O never executes inside a SQLite write transaction).
2. When `transport.sendMail()` fails (`502 EMAIL_DELIVERY_FAILED`) during `registerUser`, the failed unverified user record and its `email_verifications` rows are rolled back/deleted so subsequent registration with the same email succeeds cleanly once SMTP recovers.
3. When `transport.sendMail()` fails (`502 EMAIL_DELIVERY_FAILED`) during `resendVerificationCode`, the failed unsent OTP row is cleaned up so cooldown does not falsely lock out the user.
4. `render.yaml` sets `EMAIL_ENABLED` to `"true"` and includes SMTP configuration variable declarations (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) with no plaintext secret values.

- [ ] **Step 2: Run auth backend tests to verify RED failure**

Run: `node --test --test-name-pattern="transaction|render.yaml" backend/tests/auth.test.js` (or `npm --prefix backend test -- tests/auth.test.js`)
Expected: FAIL because `db.isTransaction` is `true` inside `sendMail` (`withTransaction` wraps async SMTP calls) and `render.yaml` currently sets `EMAIL_ENABLED: "false"`.

---

### Task 4: Refactor `authService.js` SMTP Outside Transactions & Fix `render.yaml` (Phase 2 — GREEN)

**Files:**
- Modify: `backend/src/services/authService.js`
- Modify: `render.yaml`

**Interfaces:**
- Preserves exported signatures: `registerUser(db, payload, { transport })`, `loginUser(db, payload, { transport })`, `verifyEmailCode(db, payload)`, `resendVerificationCode(db, payload, { transport })`.
- Preserves HTTP errors: `503 EMAIL_SERVICE_NOT_CONFIGURED`, `502 EMAIL_DELIVERY_FAILED`, `429 EMAIL_VERIFICATION_COOLDOWN`, `403 EMAIL_NOT_VERIFIED`, `409 CONFLICT`.

- [ ] **Step 1: Refactor `backend/src/services/authService.js` to separate synchronous SQLite OTP persistence from async SMTP delivery**

- Extract synchronous `createVerificationChallenge(conn, user)` that marks previous unconsumed codes consumed and inserts a new hashed OTP row, returning `{ verificationId, code, expiryMinutes }`.
- Extract helper `deliverVerificationEmail({ user, code, expiryMinutes, transport })` to call `await sendVerificationEmail(...)` outside any SQLite transaction.
- Update `registerUser`:
  - Run synchronous `withTransaction(db, (conn) => ...)`: check existing user (`409`), verify `getEmailConfigurationStatus({ transport }).configured` (`503`), hash password, insert `users` row, call `createVerificationChallenge(conn, user)`.
  - Outside `withTransaction`, `await deliverVerificationEmail(...)`.
  - In `catch`, delete unverified `users WHERE id = ? AND email_verified = 0` before rethrowing.
- Update `loginUser` (unverified branch):
  - Run synchronous `withTransaction(db, (conn) => ...)` to check cooldown, verify email config (`503`), and call `createVerificationChallenge(conn, user)` if cooldown has elapsed.
  - Outside `withTransaction`, `await deliverVerificationEmail(...)`; on failure delete the unsent `email_verifications` row `WHERE id = ? AND consumed_at IS NULL` before rethrowing.
- Update `resendVerificationCode`:
  - Run synchronous `withTransaction(db, (conn) => ...)` to look up unverified user, check email config (`503`), check cooldown (`429`), and call `createVerificationChallenge(conn, user)`.
  - Outside `withTransaction`, `await deliverVerificationEmail(...)`; on failure delete the unsent `email_verifications` row `WHERE id = ? AND consumed_at IS NULL` before rethrowing.
- Remove unused async `issueAndSendVerificationCode` if replaced cleanly.

- [ ] **Step 2: Update `render.yaml` registration email configuration**

- Change `EMAIL_ENABLED` value from `"false"` to `"true"`.
- Add `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` declarations using `sync: false` for environment secrets/endpoints and non-secret defaults where applicable.

- [ ] **Step 3: Run backend tests to verify GREEN**

Run: `npm run test:backend`
Expected: PASS (all backend test suites including new transaction isolation and `render.yaml` regression tests).

---

### Task 5: End-to-End Verification Gate (Verification Before Completion)

- [ ] **Step 1: Run all validation checks cleanly**
  - `npm run test:backend`
  - `npm run test:frontend`
  - `npm run verify:integration`
  - `npm run build:frontend`
- [ ] **Step 2: Verify working tree safety**
  - Check `git status` and `git diff --stat` to confirm no unintended changes, no database mutations, no exposed secrets, and zero commits/pushes/merges/deploys.
