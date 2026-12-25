# Job Track Pro — System Architecture & Engineering Audit Hub

Welcome to the central technical documentation hub for **Job Track Pro** (`JOBTRACK-PRO`), reconstructed directly from the repository source code, database schema, configuration, git history, and test execution outputs as of **2026-12-25** (active branch: `feat/ai-interview-trainer`, base commit: `7d9a9b5`).

---

## 1. Project Overview

**Job Track Pro** is a full-stack career-management and job-search tracking platform built with **React 18 + Vite 6** on the frontend and **Node.js 24 (ESM) + Express 4 + SQLite (`node:sqlite`)** on the backend. It provides:
- Multi-user isolated job application tracking (Table + Kanban Board + transactional `status_history`)
- Interview calendar (Month/Week/Agenda) with prep checklists & feedback
- Timezone-aware (`Intl.DateTimeFormat`, default `Asia/Kolkata`) automated reminders (`node-cron`), in-app notifications, and SMTP emails (`nodemailer`)
- Versioned Resume & Cover Letter document library (`.pdf`, `.docx`, `.txt`, `.md`) with magic-byte validation and text extraction (`pdf-parse`, `mammoth`)
- Recruiter CRM with outreach interaction logs & follow-up reminders
- Formula-injection-safe CSV & `pdfkit` PDF exports
- Role-Based Access Control (`candidate` / `admin`), email OTP verification, Admin Dashboard, and immutable `admin_audit_logs`
- **AI Career Copilot**, **AI Interview Trainer** (Text + Voice Mode), and **AI Resume & Job Matcher** powered by **Google Gemini** and **Gnani.ai Vachana STT/TTS**

---

## 2. Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React `18.3.1`, React Router `6.28.0`, Vite `6.0.0`, custom CSS (`tokens.css`, `global.css`, `glass.css`, `hero.css`), Web Audio API (`audioRecorder.js`) |
| **Backend** | Node.js `v24.13.1` (native ESM), Express `4.21.2`, Zod `3.24.1`, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `morgan`, `multer`, `node-cron`, `nodemailer`, `pdf-parse`, `mammoth`, `pdfkit` |
| **Database** | SQLite via Node.js built-in `node:sqlite` (`DatabaseSync`, WAL mode, `PRAGMA foreign_keys = ON`) |
| **External APIs** | Google Gemini REST (`generateContent`), Gnani.ai Vachana STT (WebSocket `/stt/v3/stream` & REST `/stt/v3`) & TTS (`/api/v1/tts/inference`), SMTP |
| **Testing** | Backend: `node:test` + `supertest` (87/87 passing); Frontend: `vitest` + `@testing-library/react` + `jsdom` (31/31 passing); Integration: `scripts/verify-integration.mjs` (20/20 passing) |

---

## 3. Complete Audit Documentation Index

| Document | Focus |
|---|---|
| [01_REPOSITORY_INVENTORY.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/01_REPOSITORY_INVENTORY.md) | Complete directory tree, module purposes, dependencies, dead/obsolete files |
| [02_SYSTEM_ARCHITECTURE.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/02_SYSTEM_ARCHITECTURE.md) | Architectural pattern, subsystem boundaries, Mermaid diagrams, coupling & scalability |
| [03_FEATURE_CATALOG.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/03_FEATURE_CATALOG.md) | End-to-end feature-to-code traceability matrix & discrepancy analysis |
| [04_FRONTEND_AUDIT.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/04_FRONTEND_AUDIT.md) | React architecture, routing, state, component analysis, UX, CSS & bundle audit |
| [05_BACKEND_AUDIT.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/05_BACKEND_AUDIT.md) | Middleware pipeline, complete 85-endpoint REST reference, service duplication |
| [06_DATABASE_AUDIT.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/06_DATABASE_AUDIT.md) | ER diagram, all 18 application tables, 10 migrations, integrity & concurrency findings |
| [07_SECURITY_AUDIT.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/07_SECURITY_AUDIT.md) | Auth, RBAC, OWASP Top 10 risk assessment, `npm audit` findings, remediations |
| [08_API_INTEGRATIONS.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/08_API_INTEGRATIONS.md) | Internal API, Gemini, Gnani STT/TTS, SMTP, `node-cron`, dependency graph |
| [09_INFRASTRUCTURE_AUDIT.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/09_INFRASTRUCTURE_AUDIT.md) | Local dev, Vercel + Render topology, env var reference (names only), deployment risks |
| [10_TESTING_QUALITY_AUDIT.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/10_TESTING_QUALITY_AUDIT.md) | Executed test/build results, coverage gaps, mock-drift findings |
| [11_PERFORMANCE_SCALABILITY.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/11_PERFORMANCE_SCALABILITY.md) | Bundle metrics, SQLite event-loop & single-process bottlenecks, SPOFs |
| [12_TECHNICAL_DEBT.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/12_TECHNICAL_DEBT.md) | Prioritized 16-item technical debt register (P0–P3) with effort estimates |
| [13_DATA_FLOW.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/13_DATA_FLOW.md) | Sequence & flow diagrams from UI input through SQLite & AI/voice providers |
| [14_ARCHITECTURAL_DECISIONS.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/14_ARCHITECTURAL_DECISIONS.md) | Reconstructed ADRs and proposed architectural improvements |
| [15_DEVELOPER_ONBOARDING.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/15_DEVELOPER_ONBOARDING.md) | Zero-to-productive guide for new developers |
| [16_FINAL_ARCHITECTURAL_ASSESSMENT.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/16_FINAL_ARCHITECTURAL_ASSESSMENT.md) | Executive 1–10 scorecard, strengths, flaws, target architecture |
| [AUDIT_COMPLETION_REPORT.md](file:///c:/Users/Shreya/OneDrive/Desktop/JOBTRACK/docs/audit/AUDIT_COMPLETION_REPORT.md) | Final verification checklist, metrics, critical findings, next steps |

---

## 4. High-Level System Map

```mermaid
flowchart LR
  SPA["React 18 SPA (frontend/src)"] -->|"Bearer JWT + JSON/FormData"| Express["Express 4 API (backend/src)"]
  Express --> SQLite[("SQLite WAL (backend/data/jobtrack.db)")]
  Express --> Uploads[("Disk Uploads (backend/data/uploads)")]
  Express --> Gemini["Google Gemini API"]
  Express --> Gnani["Gnani.ai STT/TTS"]
  Express --> SMTP["SMTP Server"]
  Cron["node-cron Scheduler"] --> SQLite
  Cron --> SMTP
```

---

## 5. Summary of Critical Findings & Known Limitations

1. **Broken UI Field Mapping on `/resume-matcher` (`TD-01`):** `ResumeMatcherPage.jsx` expects `doc.original_filename` and `app.company_name`, whereas `/api/documents` returns `name` + `latestVersion.original_filename` and `/api/applications` returns `company`. Masked by divergent test mocks in `frontend/tests/app.test.jsx`.
2. **Registration Blocked on Configured Render Deployment (`TD-02`):** `render.yaml` sets `EMAIL_ENABLED="false"`, causing `POST /api/auth/register` to fail closed with `503 EMAIL_SERVICE_NOT_CONFIGURED`.
3. **Ephemeral Free-Tier Persistence (`TD-06`):** `render.yaml` uses Render free tier without persistent storage; SQLite DB and uploaded files reset on container restarts.
4. **SMTP I/O Inside SQLite Write Transaction (`TD-03`):** `authService.registerUser` awaits `sendVerificationEmail` inside `withTransaction()`, blocking SQLite writers during network latency.
5. **Security & Dependency Debt (`SEC-01`, `SEC-05`, `SEC-06`):** Unrevoked 7-day `localStorage` JWTs on logout/password change; missing `trust proxy` for IP rate-limiter behind Render; `npm audit` reports 4 backend and 10 frontend vulnerabilities.
6. **Stale Documentation & Workspace Artifacts:** `DESIGN_SYSTEM.md`, `README.md`, and `ARCHITECTURE.md` reflect earlier phases; `backend/backend/data/jobtrack.db` is a leftover stale DB; `feat/ai-interview-trainer` branch has uncommitted local work.

---

## 6. Quick Glossary

- **`node:sqlite` (`DatabaseSync`):** Node.js v24's built-in synchronous SQLite module (no `sqlite3`/`better-sqlite3` npm dependency).
- **`withTransaction`:** Helper in `backend/src/db/connection.js` managing `BEGIN`/`COMMIT`/`ROLLBACK` and nested `SAVEPOINT`s.
- **OTP Email Verification:** 6-digit code hashed with HMAC-SHA256 stored in `email_verifications` (`007_email_verification`) required before login/JWT issuance.
- **`dedupe_key`:** Composite unique key per `user_id` on `reminders` and `notifications` preventing duplicate cron alerts across restarts.
- **Formula-Safe CSV:** `backend/src/utils/csv.js` neutralizing leading `=`, `+`, `-`, `@`, `\t`, `\r` characters with a single quote `'`.
- **Gnani Vachana:** Third-party Indian/English Speech-to-Text (`prisma-v3.0`, WebSocket + REST) and Text-to-Speech (`timbre-v3.0`) provider.
