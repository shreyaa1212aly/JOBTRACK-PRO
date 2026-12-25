# 14 — Architectural Decision Records (Reconstructed & Proposed)

*Decisions reconstructed from `ARCHITECTURE.md`, `AGENT_TASKS.md`, `git log`, `PPT_REQUIREMENTS_GAP_REPORT.md`, and source code. Documented facts are distinguished from inferences.*

---

## 1. Reconstructed Existing Decisions

### ADR-001: Node.js 24 Built-In `node:sqlite` (`DatabaseSync`) Over External Drivers / Postgres
- **Status:** Documented (`ARCHITECTURE.md` Section 1–2, `package.json` `engines.node >= 24.0.0`).
- **Context:** Project was built on Windows without requiring Visual Studio C++ Build Tools (`node-gyp`) or an external PostgreSQL server during local development.
- **Decision:** Use Node.js 24's built-in synchronous `node:sqlite` (`DatabaseSync`) with WAL mode and `PRAGMA foreign_keys = ON`.
- **Consequences:** Zero native compilation issues and fast single-process setup; **trade-off** is synchronous main-thread DB I/O, an `ExperimentalWarning` on startup, single-instance deployment limitation, and ephemeral data on Render free tier.

### ADR-002: React 18 + Vite 6 + Zero-Dependency Custom CSS Over Vanilla JS + Chart.js
- **Status:** Documented (`PPT_REQUIREMENTS_GAP_REPORT.md` Slide 13, `ARCHITECTURE.md` Section 2, `frontend/package.json`).
- **Context:** Original presentation slides envisioned HTML5/Vanilla JS + Chart.js, but implementation chose React 18 + React Router 6 + Vite 6 + custom SVG/CSS charts + CSS design tokens.
- **Decision:** Build a componentized React SPA with zero UI/chart library dependencies.
- **Consequences:** Clean component reuse and small dependency tree (only `react`, `react-dom`, `react-router-dom` in prod); **trade-off** is custom CSS growth (`global.css` + `glass.css` > 4,200 lines) and manual SVG chart code.

### ADR-003: Layered Modular Monolith with Explicit `withTransaction` & `WHERE user_id = ?` Isolation
- **Status:** Documented (`ARCHITECTURE.md` Sections 3–8) & verified in `backend/src/`.
- **Context:** Strict multi-user data isolation and transactional integrity across `job_applications`, `status_history`, `reminders`, and `documents`.
- **Decision:** `Routes -> Validation (Zod) -> Controllers -> Services -> SQLite` using `createApp({ db, ... })` dependency injection for testing, `assertOwned*` returning `404 NOT_FOUND` on unowned IDs, and `withTransaction` with savepoint support.
- **Consequences:** High testability (`87` backend tests run in-memory in `16s`) and strong IDOR protection; **trade-off** is helper duplication across 19 service files and an async transaction anti-pattern in `authService.registerUser`.

### ADR-004: Dark Nocturne Glassmorphism UI Redesign (Commit `7d9a9b5`)
- **Status:** Inferred from `git log 7d9a9b5` and `tokens.css`/`glass.css`.
- **Decision:** Layered `glass.css` and updated `tokens.css` from light slate (`DESIGN_SYSTEM.md`) to dark nocturne glassmorphism (`#07060a`, `GlowCard`, `ToastContainer`, `HeroPage` 3D sculpture).
- **Consequences:** Visually distinctive modern UI; **trade-off** is `DESIGN_SYSTEM.md` became completely obsolete and new `.jt-matcher-*` rules introduced undefined `--color-text*` tokens.

### ADR-005: Fail-Closed Email Ownership OTP (`007`) & Real AI/STT/TTS Providers Without Fake Fallbacks
- **Status:** Inferred from `authService.js`, `emailService.js`, `aiProviderService.js`, `sttProviderService.js`, `interviewTrainerService.js`, `resumeMatcherService.js`.
- **Decision:** Require real SMTP OTP verification before issuing JWTs (never logging or faking OTP codes), and require real Gemini/Gnani API keys (`503` when unconfigured, `502`/`504` on upstream errors) rather than returning mock AI/transcript outputs.
- **Consequences:** High security and functional authenticity; **trade-off** is `render.yaml` (`EMAIL_ENABLED="false"`) breaks registration unless SMTP is provisioned, and local devs without keys cannot run AI/voice flows live.

### ADR-006: Split Vercel Frontend + Render Backend Deployment (Commit `fdcb986`)
- **Status:** Documented in `git log fdcb986`, `render.yaml`, `frontend/vercel.json`, `DEPLOYMENT.md`.
- **Decision:** Host React SPA on Vercel (`frontend/vercel.json`) and Express API on Render (`SERVE_FRONTEND=false`), while keeping `SERVE_FRONTEND=true` fallback for single-service local presentation.
- **Consequences:** Fast CDN static hosting + simple Node backend; **trade-off** is CORS management and ephemeral disk persistence on Render free tier.

---

## 2. Proposed ADRs for Architectural Improvements

### Proposed ADR-007: Decouple External SMTP/AI I/O from SQLite Write Transactions
- **Decision:** Refactor `authService.registerUser` to commit user + OTP creation synchronously in SQLite, then send SMTP email outside `withTransaction()`, deleting or marking the unverified/failed attempt if delivery fails (or letting user retry via `/resend-verification`).
- **Rationale:** Eliminates 10–15s SQLite writer lock contention under concurrent signups.

### Proposed ADR-008: Shared Backend Utilities, Schema Single Source of Truth, and API Contract Validation
- **Decision:**
  1. Extract shared `escapeLikePattern`, `getUserTimezone`, `assertOwnedJobApplicationIds`, and common Zod schemas (`validators/common.js`).
  2. Derive initial DB setup solely from ordered migrations `001`..`N` (retiring duplicate DDL in `schema.sql` vs `migrate.js`).
  3. Add shared TypeScript/JSDoc DTO types or OpenAPI contract tests to catch mismatches like `ResumeMatcherPage.jsx` (`TD-01`) in CI.

### Proposed ADR-009: Production Persistence & Horizontal Readiness Migration Path
- **Decision:** When graduating beyond free-tier college/demo hosting, migrate `node:sqlite` to PostgreSQL (e.g., Supabase/Neon via `pg` or Drizzle), move uploaded files (`backend/data/uploads`) to S3-compatible object storage, replace `localStorage` JWTs with `HttpOnly` cookies + `token_version` revocation, and move `node-cron` + rate limiting out of in-process memory.
