# 10 — Testing & Quality Audit

---

## 1. Executed Validation Commands & Observed Results

All checks below were executed on `2026-12-25` against the current repository state (`feat/ai-interview-trainer` working tree) without modifying any source files:

| Check | Command | Outcome | Exact Observed Metrics |
|---|---|---|---|
| **Backend Test Suite** | `npm run test:backend` | **PASS (Exit 0)** | **87 tests**, **14 suites**, **87 passed**, 0 failed, 0 skipped (`16,004.53ms`). Uses `:memory:` SQLite & `os.tmpdir()` (`mkdtempSync`). External AI/STT/TTS/SMTP calls use injected test doubles (`providerOptions`, `sttOptions`, `emailTransport`). |
| **Frontend Test Suite** | `npm run test:frontend` | **PASS (Exit 0)** | **1 test file** (`frontend/tests/app.test.jsx`), **31 tests passed**, 0 failed (`14.72s`). Uses `Vitest v2.1.9` + `jsdom` with `vi.stubGlobal('fetch', ...)`. |
| **Integration Verifier** | `npm run verify:integration` | **PASS (Exit 0)** | **20/20 check groups passed** (`ALL INTEGRATION CHECKS PASSED`, `22s`) against an isolated temp SQLite DB, temp upload dir, live `http://127.0.0.1:<port>` Express server, and `vite build`. |
| **Frontend Production Build** | `npm run build:frontend` | **PASS (Exit 0)** | `vite v6.4.6`: **86 modules transformed**, `dist/index.html` (`0.72 kB`), `hero-sculpture-*.png` (`1,270.19 kB`), `index-*.css` (`93.27 kB`), `index-*.js` (`479.24 kB`) in `2.25s`. |
| **Linting / Formatting / Typecheck** | N/A | **Not Configured** | No ESLint, Prettier, or TypeScript (`tsconfig.json` / `tsc`) exists in the project. |
| **Security Vulnerability Audit** | `npm --prefix backend audit` & `npm --prefix frontend audit` | **Findings Reported** | Backend: **4 vulnerabilities** (2 moderate, 2 high). Frontend: **10 vulnerabilities** (4 moderate, 3 high, 3 critical in dev deps). |

---

## 2. Test Suite Inventory

### 2.1 Backend Suites (`backend/tests/` — 13 files + 1 helper)
- `auth.test.js` (13 tests): Health, 404 format, registration + OTP verification, validation, login, `/me`, profile, password, CORS, fail-closed 503 when SMTP missing, brute-force OTP lockout, `007` migration, `seedDemo`.
- `applications.test.js` (6 tests): Auth enforcement, CRUD, validation, LIKE-escaped search/filter/sort/pagination, status history, isolation & cascade delete.
- `analytics.test.js` (4 tests): Auth, empty state, conversion rates & historical transitions, `months` validation.
- `interviews.test.js` (7 tests): `002` migration, auth, CRUD across 6 types/4 statuses, validation, isolation, filters/`/upcoming`, checklist & cascade delete.
- `reminders.test.js` (6 tests): `003` migration, DST-safe timezone & UTC midnight boundary, 5-day follow-up sync, 2h interview & thank-you sync, scheduler dedupe across restart, SMTP failure resilience & isolation.
- `documents.test.js` (6 tests): `004` migration, auth, PDF/DOCX/TXT/MD uploads, spoofed/oversized/null-byte rejections with zero orphan files, default toggle/versioning/download/delete, app linking & isolation.
- `contacts.test.js` (6 tests): `005` migration, auth, CRUD/filters/`/upcoming`, interactions & `last_contacted_at`, follow-up reminder sync & candidate-only email, isolation.
- `admin.test.js` (5 tests): `006` migration, candidate-locked registration + `provisionAdminUser`, RBAC `401`/`403`, privacy-safe stats/users, self/last-admin `409`, suspension `403`, delete disk cleanup.
- `exports.test.js` (5 tests): Auth, CSV formula injection + RFC 4180 escaping, filtered apps/interviews/analytics CSV & PDF, empty datasets & isolation.
- `copilot.test.js` (16 tests across 2 suites): Auth, suspension, `503` missing key, suggestions, Zod bounds, ownership, Gemini REST integration, PDF/DOCX extraction + `422` errors, rate limits, timeouts/key-leak prevention; plus Gnani STT validation, size/duration caps, in-memory forwarding, rate limits.
- `interview-trainer.test.js` (6 tests): Auth, `008` migration, `503`/`502`/`504`, full Q&A lifecycle + follow-up + final report + isolation, voice status/STT/TTS + duplicate submission protection, Gnani WS PCM streaming.
- `resume-matcher.test.js` (5 tests): Auth, `010` migration, `422` unreadable resumes + ownership, `503`/`502`/`504`/`429`, full analysis + history + isolation + delete.
- `e2e-workflow.test.js` (1 test): Live `fetch` HTTP workflow against file-backed temp SQLite DB.

### 2.2 Frontend Suite (`frontend/tests/app.test.jsx` — 31 tests)
Covers routing guards, login/register/verify-email flows, applications Table/Board/CRUD, analytics charts, interviews Month/Week/Agenda/checklist, `NotificationBell` & `NotificationsPage`, `ProfilePage`, `DocumentsPage`, `ContactsPage` & `ContactDetailPage`, `AdminPage`, exports, `HeroPage`, `GlowCard` & toasts, `CopilotPanel` (text + voice), `InterviewTrainerPage` (text + voice), and `ResumeMatcherPage`.

---

## 3. Quality Gaps & False-Green Test Findings

1. **Mock Divergence Masked Live UI Bug (`frontend/tests/app.test.jsx:3482-3497`):**
   - `frontend/tests/app.test.jsx` mocks `GET /api/applications?` with `company_name: 'Orbit Systems'` and `POST /api/documents` with `original_filename: 'tailored-resume.txt'`.
   - Real backend endpoints return `company` (not `company_name`) and `name` + `latestVersion.original_filename` (not top-level `original_filename`).
   - Result: All 31 Vitest tests pass while `ResumeMatcherPage.jsx` is broken against the live backend!
2. **Integration Script Coverage Lag (`scripts/verify-integration.mjs`):**
   - `verify-integration.mjs` has zero checks for `/api/copilot/*`, `/api/interview-trainer/*`, and `/api/resume-matcher/*`.
3. **Zero Real Browser E2E Tests (Playwright/Cypress):**
   - No real headless browser tests execute against the running frontend + backend together; `jsdom` cannot verify CSS layout, glassmorphism backdrop rendering, actual `MediaRecorder`/`AudioContext` streams, or `<a download>` (which triggers `jsdom` `Not implemented: navigation` stderr warning).
4. **Untested / Weakly Tested Edge Cases:**
   - `authRoutes` rate limiting (`authLimiter` / `verifyLimiter` 429 behavior) is not explicitly tested.
   - `audioUpload.js` behavior on `/api/interview-trainer/voice/transcribe` when `interviewTrainerSttOptions` differs from `copilotSttOptions` is untested (would expose `audioUpload.js:77` bug).
   - `GET /api/auth/email-status` UI integration is non-existent.
   - `listTrainerSessionsQuerySchema` / `listMatchesQuerySchema` empty query params (`?page=`) untested.
   - No automated linter (`eslint`) or static type checker (`tsc` / JSDoc `checkJs`) enforces contract or style consistency.
