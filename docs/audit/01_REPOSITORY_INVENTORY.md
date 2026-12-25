# 01 — Complete Repository Inventory

**Repository:** `JOBTRACK-PRO` (`c:\Users\Shreya\OneDrive\Desktop\JOBTRACK`)  
**Remote:** `https://github.com/shreyaa1212aly/JOBTRACK-PRO.git`  
**Active Branch:** `feat/ai-interview-trainer` (base commit `7d9a9b5`, with 42 modified files and 16 untracked files/directories in the working tree)  
**Remote Default Branch (`origin/main`):** `7d9a9b5` (`feat: add AI copilot, voice integration and glassmorphism UI`)

---

## 1. Repository State & Git History Summary

- **Commits on `main`:**
  1. `b9f71a6` — *Initial commit: Job Track Pro full-stack application* (Phases 0–6 core tracker, interviews, reminders, documents, contacts, admin RBAC, exports)
  2. `fdcb986` — *Configure split Vercel frontend and Render backend deployment* (`render.yaml`, `frontend/vercel.json`, `backend/src/app.js`)
  3. `971317b` — *Fix Vite env var static replacement in API client* (`frontend/src/api/client.js`)
  4. `7d9a9b5` — *feat: add AI copilot, voice integration and glassmorphism UI* (AI Career Copilot, Gnani STT voice input, `tokens.css` dark glassmorphism redesign, `glass.css`, `GlowCard`, `ToastContainer`)
- **Uncommitted Local Work (`feat/ai-interview-trainer`):**
  - Email ownership verification OTP flow (`007_email_verification`, `VerifyEmailPage.jsx`, updated `authService.js`, `emailService.js`)
  - AI Interview Trainer (`008_ai_interview_trainer`, `009_interview_trainer_voice_mode`, `interviewTrainer*`, Gnani TTS in `sttProviderService.js`, `InterviewTrainerPage.jsx`, `components/interviewTrainer/*`)
  - AI Resume & Job Matcher (`010_resume_matcher`, `resumeMatcher*`, `ResumeMatcherPage.jsx`, `components/resumeMatcher/*`)
- **GitHub Metadata (`gh` CLI):** 0 Pull Requests, 0 Issues, 0 GitHub Actions workflows or runs.

---

## 2. Complete Directory Tree (Excluding `node_modules` and `.git`)

```text
JOBTRACK/
├── .env.example
├── .gitignore
├── .node-version
├── AGENT_TASKS.md
├── ARCHITECTURE.md
├── DEPLOYMENT.md
├── DESIGN_SYSTEM.md
├── FINAL_ACCEPTANCE_REPORT.md
├── INTEGRATION_REPORT.md
├── PPT_REQUIREMENTS_GAP_REPORT.md
├── PROJECT_STATUS.md
├── QA_REPORT.md
├── README.md
├── package.json
├── package-lock.json
├── render.yaml
├── backend/
│   ├── .env                         (untracked local secrets; values never audited)
│   ├── package.json
│   ├── package-lock.json
│   ├── backend/                     (ANOMALY: stale nested directory from relative DB_PATH)
│   │   └── data/
│   │       └── jobtrack.db          (237,568 bytes; 15 tables; stopped at migration 006)
│   ├── data/                        (runtime SQLite DB + uploaded user documents)
│   │   ├── jobtrack.db              (57,344 bytes; 19 tables; migrations 001–010; 23 users)
│   │   ├── jobtrack.db-shm
│   │   ├── jobtrack.db-wal
│   │   └── uploads/                 (2 sample files from demo seed)
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/
│   │   │   └── env.js
│   │   ├── controllers/
│   │   │   ├── adminController.js
│   │   │   ├── analyticsController.js
│   │   │   ├── applicationController.js
│   │   │   ├── authController.js
│   │   │   ├── contactController.js
│   │   │   ├── copilotController.js
│   │   │   ├── documentController.js
│   │   │   ├── exportController.js
│   │   │   ├── interviewController.js
│   │   │   ├── interviewTrainerController.js
│   │   │   ├── notificationController.js
│   │   │   ├── reminderController.js
│   │   │   └── resumeMatcherController.js
│   │   ├── db/
│   │   │   ├── connection.js
│   │   │   ├── init.js
│   │   │   ├── migrate.js
│   │   │   ├── provisionAdmin.js
│   │   │   ├── schema.sql
│   │   │   └── seedDemo.js
│   │   ├── middleware/
│   │   │   ├── admin.js
│   │   │   ├── audioUpload.js
│   │   │   ├── auth.js
│   │   │   ├── errorHandler.js
│   │   │   ├── rateLimit.js
│   │   │   ├── upload.js
│   │   │   └── validate.js
│   │   ├── routes/
│   │   │   ├── adminRoutes.js
│   │   │   ├── analyticsRoutes.js
│   │   │   ├── applicationRoutes.js
│   │   │   ├── authRoutes.js
│   │   │   ├── contactRoutes.js
│   │   │   ├── copilotRoutes.js
│   │   │   ├── documentRoutes.js
│   │   │   ├── exportRoutes.js
│   │   │   ├── interviewRoutes.js
│   │   │   ├── interviewTrainerRoutes.js
│   │   │   ├── notificationRoutes.js
│   │   │   ├── reminderRoutes.js
│   │   │   └── resumeMatcherRoutes.js
│   │   ├── services/
│   │   │   ├── adminService.js
│   │   │   ├── aiProviderService.js
│   │   │   ├── analyticsService.js
│   │   │   ├── applicationService.js
│   │   │   ├── authService.js
│   │   │   ├── contactService.js
│   │   │   ├── copilotContextService.js
│   │   │   ├── copilotService.js
│   │   │   ├── documentService.js
│   │   │   ├── documentTextService.js
│   │   │   ├── emailService.js
│   │   │   ├── exportService.js
│   │   │   ├── interviewService.js
│   │   │   ├── interviewTrainerService.js
│   │   │   ├── notificationService.js
│   │   │   ├── reminderScheduler.js
│   │   │   ├── reminderService.js
│   │   │   ├── resumeMatcherService.js
│   │   │   └── sttProviderService.js
│   │   ├── utils/
│   │   │   ├── csv.js
│   │   │   ├── ownership.js
│   │   │   └── timezone.js
│   │   └── validators/
│   │       ├── adminSchemas.js
│   │       ├── applicationSchemas.js
│   │       ├── authSchemas.js
│   │       ├── contactSchemas.js
│   │       ├── copilotSchemas.js
│   │       ├── documentSchemas.js
│   │       ├── exportSchemas.js
│   │       ├── interviewSchemas.js
│   │       ├── interviewTrainerSchemas.js
│   │       ├── reminderSchemas.js
│   │       └── resumeMatcherSchemas.js
│   └── tests/
│       ├── admin.test.js
│       ├── analytics.test.js
│       ├── applications.test.js
│       ├── auth.test.js
│       ├── contacts.test.js
│       ├── copilot.test.js
│       ├── documents.test.js
│       ├── e2e-workflow.test.js
│       ├── exports.test.js
│       ├── interview-trainer.test.js
│       ├── interviews.test.js
│       ├── reminders.test.js
│       ├── resume-matcher.test.js
│       └── helpers/
│           └── emailTestHelper.js
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── vercel.json
│   ├── vite.config.js
│   ├── dist/                        (generated Vite production bundle; gitignored)
│   ├── src/
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   ├── api/
│   │   │   └── client.js
│   │   ├── assets/
│   │   │   ├── hero-sculpture-backdrop.jpg
│   │   │   └── hero-sculpture.png
│   │   ├── components/
│   │   │   ├── analytics/           (3 components)
│   │   │   ├── applications/        (3 components)
│   │   │   ├── common/              (5 components)
│   │   │   ├── contacts/            (1 component)
│   │   │   ├── copilot/             (2 components)
│   │   │   ├── documents/           (2 components)
│   │   │   ├── interviews/          (2 components)
│   │   │   ├── interviewTrainer/    (5 components)
│   │   │   ├── layout/              (1 component: AppLayout.jsx)
│   │   │   ├── notifications/       (1 component: NotificationBell.jsx)
│   │   │   └── resumeMatcher/       (4 components)
│   │   ├── context/
│   │   │   ├── AuthContext.jsx
│   │   │   └── ToastContext.jsx
│   │   ├── pages/
│   │   │   ├── AdminPage.jsx
│   │   │   ├── AnalyticsPage.jsx
│   │   │   ├── ApplicationDetailPage.jsx
│   │   │   ├── ApplicationsPage.jsx
│   │   │   ├── ContactDetailPage.jsx
│   │   │   ├── ContactsPage.jsx
│   │   │   ├── CopilotPage.jsx
│   │   │   ├── DashboardPage.jsx
│   │   │   ├── DocumentsPage.jsx
│   │   │   ├── HeroPage.jsx
│   │   │   ├── InterviewsPage.jsx
│   │   │   ├── InterviewTrainerPage.jsx
│   │   │   ├── LoginPage.jsx
│   │   │   ├── NotificationsPage.jsx
│   │   │   ├── ProfilePage.jsx
│   │   │   ├── RegisterPage.jsx
│   │   │   ├── ResumeMatcherPage.jsx
│   │   │   └── VerifyEmailPage.jsx
│   │   ├── styles/
│   │   │   ├── glass.css
│   │   │   ├── global.css
│   │   │   ├── hero.css
│   │   │   └── tokens.css
│   │   └── utils/
│   │       └── audioRecorder.js
│   └── tests/
│       └── app.test.jsx
└── scripts/
    └── verify-integration.mjs
```

---

## 3. Directory-by-Directory Breakdown

### 3.1 Root Directory (`/`)
- **Responsibility:** Workspace orchestration (`package.json`), deployment manifests (`render.yaml`, `.node-version`), environment template (`.env.example`), git rules (`.gitignore`), and project documentation (`README.md`, `ARCHITECTURE.md`, `DEPLOYMENT.md`, `DESIGN_SYSTEM.md`, status/QA/acceptance reports).
- **Why it exists:** Provides unified npm lifecycle scripts (`npm run install:all`, `dev:backend`, `dev:frontend`, `test:backend`, `test:frontend`, `verify:integration`, `start:presentation`) across the split `backend/` and `frontend/` packages without using npm workspaces.
- **Important files:**
  - `package.json`: Script orchestrator requiring `node >= 24.0.0`. No runtime dependencies (root `package-lock.json` is 244 bytes).
  - `render.yaml`: Render free-tier web service blueprint (`buildCommand: npm --prefix backend ci --omit=dev`, `startCommand: npm run start:presentation`, `SERVE_FRONTEND: "false"`, `EMAIL_ENABLED: "false"`).
  - `.env.example`: Reference for 36 environment variables across server, auth, DB, Vite, SMTP, scheduler, uploads, Gemini AI, and Gnani STT/TTS.
- **Actively used:** Yes (`package.json`, `render.yaml`, `.env.example`, `.gitignore`).
- **Redundant / obsolete items:** Root documentation files (`DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `PROJECT_STATUS.md`, `QA_REPORT.md`, `FINAL_ACCEPTANCE_REPORT.md`, `PPT_REQUIREMENTS_GAP_REPORT.md`, `INTEGRATION_REPORT.md`, `AGENT_TASKS.md`) are snapshots from earlier waves (Phases 0–6) and are stale relative to commit `7d9a9b5` and the `feat/ai-interview-trainer` branch.

### 3.2 `backend/` & `backend/src/`

| Directory | Responsibility | Important Files | Dependencies | Used By | Active? | Redundant / Obsolete? |
|---|---|---|---|---|---|---|
| `backend/` | Node.js ESM REST API package root | `package.json`, `.env` | Express, Zod, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `morgan`, `multer`, `node-cron`, `nodemailer`, `pdf-parse`, `mammoth`, `pdfkit` | Root scripts, Render runtime | Yes | `backend/backend/data/jobtrack.db` is a stale nested DB artifact |
| `backend/data/` | Local SQLite DB + WAL + uploaded files | `jobtrack.db`, `uploads/` | `node:sqlite`, `fs` | `connection.js`, `documentService.js` | Yes | `backend/backend/data/` is obsolete duplicate |
| `backend/src/` | Express app factory & HTTP server | `app.js`, `server.js` | Express, routes, `env.js`, `migrate.js`, `reminderScheduler.js` | CLI/Render start, tests | Yes | No |
| `backend/src/config/` | Env loading & typed config freeze | `env.js` | `dotenv`, `node:path` | All backend modules | Yes | No |
| `backend/src/db/` | SQLite connection, DDL, migrations, admin CLI, demo seeder | `connection.js`, `schema.sql`, `migrate.js`, `init.js`, `provisionAdmin.js`, `seedDemo.js` | `node:sqlite`, `bcryptjs`, `timezone.js`, `reminderService.js` | `server.js`, `app.js`, `auth.js`, tests, CLI scripts | Yes | `schema.sql` vs `migrate.js` duplicate table DDL (migration blocks replicate `schema.sql` tables for legacy upgrades) |
| `backend/src/middleware/` | Auth, RBAC, Zod validation, uploads, rate limiting, errors | `auth.js`, `admin.js`, `validate.js`, `upload.js`, `audioUpload.js`, `rateLimit.js`, `errorHandler.js` | `jsonwebtoken`, `multer`, `zod`, `env.js`, `authService.js` | All routes & `app.js` | Yes | `audioUpload.js` reads `copilotSttOptions` even for Interview Trainer |
| `backend/src/routes/` | Express routers per domain | 13 `*Routes.js` files | Express `Router`, middleware, validators, controllers | `backend/src/app.js` | Yes | No |
| `backend/src/validators/` | Zod input & AI-output schemas | 11 `*Schemas.js` files | `zod`, `timezone.js` | Routes, `documentController.js`, AI services | Yes | `VALID_STATUSES` / `isValidIsoDate` / `positiveIntId` duplicated across multiple schema files |
| `backend/src/controllers/` | Thin HTTP request/response adapters | 13 `*Controller.js` files | Services, `connection.js`, `upload.js` | Routes | Yes | Repeated `resolveDb`/`resolveUploadDir` helpers in 10+ controllers |
| `backend/src/services/` | Domain logic, SQL queries, external AI/STT/TTS/SMTP clients, cron scheduler | 19 `*Service.js` + `reminderScheduler.js` | `withTransaction`, `ownership.js`, `timezone.js`, `csv.js`, `pdfkit`, `pdf-parse`, `mammoth`, `nodemailer`, `node-cron`, `fetch`, `WebSocket` | Controllers, `server.js`, `seedDemo.js` | Yes | Repeated `escapeLikePattern`, `getUserTimezone`, `safeParseJson` helpers across services |
| `backend/src/utils/` | Cross-cutting utilities | `ownership.js`, `timezone.js`, `csv.js` | `node:path`, `AppError`, `Intl.DateTimeFormat` | Services, validators, `seedDemo.js` | Yes | `ownership.js` line 98 exports broken alias `assertOwnedApplicationIds = assertOwnedDocumentIds` (unused) |
| `backend/tests/` | Automated Node test runner suites | 13 `*.test.js` + `helpers/emailTestHelper.js` | `node:test`, `supertest`, `node:sqlite` | `npm run test:backend` | Yes | No |

### 3.3 `frontend/` & `frontend/src/`

| Directory | Responsibility | Important Files | Dependencies | Used By | Active? | Redundant / Obsolete? |
|---|---|---|---|---|---|---|
| `frontend/` | React + Vite SPA package root | `package.json`, `vite.config.js`, `index.html`, `vercel.json` | React 18, React Router 6, Vite 6, Vitest 2, RTL, jsdom | Root scripts, Vercel, Render | Yes | `frontend/dist/` is generated build output |
| `frontend/src/` | SPA entry & route tree | `main.jsx`, `App.jsx` | `react-router-dom`, contexts, pages, styles | `index.html`, tests | Yes | No |
| `frontend/src/api/` | Fetch API wrapper, token storage, error parsing, blob download | `client.js` | `fetch`, `localStorage`, `import.meta.env.VITE_API_BASE_URL` | Contexts, pages, forms | Yes | `speakQuestion` duplicates `downloadAuthenticatedBlob`/`request` error logic |
| `frontend/src/assets/` | Hero 3D sculpture artwork | `hero-sculpture.png` (1.27 MB), `hero-sculpture-backdrop.jpg` (201 KB) | Vite static asset bundler | `HeroPage.jsx` uses `hero-sculpture.png` | Partial | `hero-sculpture-backdrop.jpg` is **unused** anywhere in `frontend/src/`! |
| `frontend/src/context/` | Global React contexts | `AuthContext.jsx`, `ToastContext.jsx` | `client.js` | `App.jsx`, `AppLayout`, pages, components | Yes | No |
| `frontend/src/utils/` | Browser Web Audio 16kHz WAV recorder | `audioRecorder.js` | `navigator.mediaDevices`, `AudioContext`, `ScriptProcessorNode` | `CopilotPanel.jsx`, `InterviewSessionView.jsx` | Yes | Uses deprecated `ScriptProcessorNode` |
| `frontend/src/components/layout/` | Authenticated app shell (sidebar, topbar, drawer) | `AppLayout.jsx` | `AuthContext`, `NotificationBell`, `react-router-dom` | `ProtectedRoute` in `App.jsx` | Yes | No |
| `frontend/src/components/common/` | Reusable UI primitives | `GlowCard.jsx`, `Modal.jsx`, `EmptyState.jsx`, `StatusBadge.jsx`, `ToastContainer.jsx` | `ToastContext` | All pages & feature components | Yes | `Modal.jsx` lacks focus trapping |
| `frontend/src/components/{analytics,applications,contacts,copilot,documents,interviews,interviewTrainer,notifications,resumeMatcher}/` | Feature-specific presentational & form components | 21 JSX components | `client.js`, `common/`, `audioRecorder.js`, `ToastContext` | Pages in `frontend/src/pages/` | Yes | No |
| `frontend/src/pages/` | Top-level route views (18 pages) | `HeroPage`, `LoginPage`, `RegisterPage`, `VerifyEmailPage`, `DashboardPage`, `ApplicationsPage`, `ApplicationDetailPage`, `InterviewsPage`, `ContactsPage`, `ContactDetailPage`, `DocumentsPage`, `NotificationsPage`, `AnalyticsPage`, `CopilotPage`, `ResumeMatcherPage`, `InterviewTrainerPage`, `ProfilePage`, `AdminPage` | `api/client.js`, `components/`, `context/` | `App.jsx` | Yes | `ResumeMatcherPage.jsx` has field-name mismatches (`company_name` vs `company`, `original_filename` vs `name`/`latestVersion`) |
| `frontend/src/styles/` | CSS design tokens & stylesheets | `tokens.css`, `global.css`, `glass.css`, `hero.css` | CSS Custom Properties | `main.jsx`, `HeroPage.jsx` | Yes | `glass.css` references undefined `--color-text*` tokens |
| `frontend/tests/` | Comprehensive UI/RTL test suite | `app.test.jsx` (3,637 lines, 31 tests) | `vitest`, `@testing-library/react`, `jsdom` | `npm run test:frontend` | Yes | Mock payloads in Resume Matcher tests mask real API schema mismatches |

### 3.4 `scripts/`
- **Responsibility:** End-to-end live integration and build verification script (`scripts/verify-integration.mjs`, 3,134 lines).
- **Why it exists:** Boots a real Express server against isolated temp SQLite DB + temp upload dir, executes 20 check groups covering Phases 0–6 + `007` email verification, and runs `vite build`.
- **Actively used:** Yes (`npm run verify:integration`).
- **Gaps:** Does not yet include integration check groups for `/api/copilot/*`, `/api/interview-trainer/*`, or `/api/resume-matcher/*`.

### 3.5 Dependencies & Generated Artifacts Summary
- **Backend `node_modules`:** 192 production dependencies + 22 dev dependencies (`supertest`). Zero native SQLite addons (`node:sqlite` built into Node 24).
- **Frontend `node_modules`:** 9 production dependencies (`react`, `react-dom`, `react-router-dom`) + 269 dev dependencies (`vite`, `vitest`, `@testing-library/*`, `jsdom`).
- **Generated Build Output (`frontend/dist/`):** Emits `index.html`, `assets/index-*.js` (~479 kB), `assets/index-*.css` (~93 kB), and `assets/hero-sculpture-*.png` (~1.27 MB).
