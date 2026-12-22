# Job Track Pro — Agent Task & Exclusive File Ownership Matrix

> **Rule**: Every file in this repository has **strictly one owner**. No agent may create, edit, or delete files outside its assigned ownership without explicit `@coordinator` approval.

---

## Wave Plan & Dependencies

- **Wave 1 (Completed by Agent 1)**: `ARCHITECTURE.md`, `AGENT_TASKS.md`, `PROJECT_STATUS.md`, `.gitignore`, `.env.example`, root `package.json`.
- **Wave 2A (Parallel Foundations — can start immediately once coordinator clears)**:
  - **Agent 2 (`designer`)**: Design system spec & CSS token/global files
  - **Agent 5 (`database`)**: SQLite connection, schema DDL, migrations, init script
  - **Agent 4 (`backend`)**: `backend/package.json`, env config, validation/error middleware, `app.js`, `server.js`
  - **Agent 3 (`frontend`)**: Frontend Vite/React scaffold, API client, AuthContext, layout, common/application components, pages
- **Wave 2B (Backend Feature Modules & Analytics UI — start alongside or immediately after `backend/package.json` & `db/` contracts)**:
  - **Agent 6 (`auth`)**: Auth middleware, validators, service, controller, routes
  - **Agent 7 (`applications`)**: Application validators, service, controller, routes
  - **Agent 8 (`analytics`)**: Analytics backend service/controller/routes + frontend analytics chart components
- **Wave 3 (Integration)**:
  - **Agent 9 (`integrator`)**: Live full-stack startup verification, contract checks, `scripts/verify-integration.mjs`, `INTEGRATION_REPORT.md` (reports any mismatches to file owners; does not overwrite other agents' files)
- **Wave 4 (QA & Documentation)**:
  - **Agent 10 (`qa`)**: Automated backend/frontend/E2E tests, `README.md`, `QA_REPORT.md`

---

## Exclusive File Ownership Matrix

### 1. Agent 1 — `architect` (System Architect)
- **Owned Files**:
  - `ARCHITECTURE.md`
  - `AGENT_TASKS.md`
  - `PROJECT_STATUS.md`
  - `.gitignore`
  - `.env.example`
  - `package.json` (root convenience scripts only)
- **Done Criteria**: Architecture, schema, API contracts, security rules, and exclusive ownership docs complete.

### 2. Agent 2 — `designer` (UI/UX Designer)
- **Owned Files**:
  - `DESIGN_SYSTEM.md`
  - `frontend/src/styles/tokens.css`
  - `frontend/src/styles/global.css`
- **Requirements**:
  - Define cohesive professional color palette, typography scale, spacing scale, responsive layout classes, status badge styles for all 6 statuses (`Saved`, `Applied`, `Interviewing`, `Offer`, `Rejected`, `Withdrawn`), card/table/form/button/modal hierarchy, KPI grid, and `--chart-1..6` palette tokens matching `ARCHITECTURE.md` Section 7.1.
  - Ensure WCAG AA contrast and responsive breakpoints (desktop, tablet, mobile).

### 3. Agent 5 — `database` (Database Developer)
- **Owned Files**:
  - `backend/src/db/connection.js`
  - `backend/src/db/schema.sql`
  - `backend/src/db/migrate.js`
  - `backend/src/db/init.js`
- **Requirements**:
  - Implement `node:sqlite` (`DatabaseSync`) connection helper (`getDb`, `closeDb`, `withTransaction`), foreign keys ON, WAL mode for file DBs, idempotent migration runner (`runMigrations`, `initDatabase`), and CLI `init.js`.
  - Zero mock/seed application data in production paths.

### 4. Agent 4 — `backend` (Backend Developer)
- **Owned Files**:
  - `backend/package.json`
  - `backend/src/config/env.js`
  - `backend/src/middleware/validate.js`
  - `backend/src/middleware/errorHandler.js`
  - `backend/src/app.js`
  - `backend/src/server.js`
- **Requirements**:
  - Include all backend dependencies in `backend/package.json`: `express`, `cors`, `helmet`, `dotenv`, `zod`, `bcryptjs`, `jsonwebtoken`, `morgan`, and devDependency `supertest`.
  - Run `npm install` in `backend/` and verify `app.js` cleanly mounts `/api/health`, `/api/auth`, `/api/applications`, `/api/analytics`, `notFoundHandler`, and `errorHandler`.

### 5. Agent 6 — `auth` (Authentication Developer)
- **Owned Files**:
  - `backend/src/middleware/auth.js`
  - `backend/src/validators/authSchemas.js`
  - `backend/src/services/authService.js`
  - `backend/src/controllers/authController.js`
  - `backend/src/routes/authRoutes.js`
- **Requirements**:
  - Implement `requireAuth`, `register`, `login`, `logout`, `me`, `updateProfile`, `changePassword` per `ARCHITECTURE.md` Section 6.2.
  - Use `bcryptjs` (cost >= 10), `jsonwebtoken`, and never expose `password_hash`.

### 6. Agent 7 — `applications` (Job Application Module Developer)
- **Owned Files**:
  - `backend/src/validators/applicationSchemas.js`
  - `backend/src/services/applicationService.js`
  - `backend/src/controllers/applicationController.js`
  - `backend/src/routes/applicationRoutes.js`
- **Requirements**:
  - Implement full CRUD, search/filter/sort/pagination, status updates, and transactional `status_history` tracking per `ARCHITECTURE.md` Section 6.3.
  - Enforce `WHERE user_id = ?` on every single query.

### 7. Agent 8 — `analytics` (Analytics Developer)
- **Owned Files**:
  - `backend/src/services/analyticsService.js`
  - `backend/src/controllers/analyticsController.js`
  - `backend/src/routes/analyticsRoutes.js`
  - `frontend/src/components/analytics/AnalyticsMetricsGrid.jsx`
  - `frontend/src/components/analytics/StatusDistributionChart.jsx`
  - `frontend/src/components/analytics/ApplicationTrendsChart.jsx`
- **Requirements**:
  - Implement real SQL aggregation endpoints (`/summary`, `/distribution`, `/trends`) strictly scoped by `user_id`.
  - Implement responsive SVG/CSS React chart components matching prop contracts in `ARCHITECTURE.md` Section 7.2 and using Agent 2's CSS tokens/classes (no mock data, graceful empty states).

### 8. Agent 3 — `frontend` (Frontend Developer)
- **Owned Files**:
  - `frontend/package.json`
  - `frontend/vite.config.js`
  - `frontend/index.html`
  - `frontend/src/main.jsx`
  - `frontend/src/App.jsx`
  - `frontend/src/api/client.js`
  - `frontend/src/context/AuthContext.jsx`
  - `frontend/src/components/layout/AppLayout.jsx`
  - `frontend/src/components/common/StatusBadge.jsx`
  - `frontend/src/components/common/Modal.jsx`
  - `frontend/src/components/common/EmptyState.jsx`
  - `frontend/src/components/applications/ApplicationForm.jsx`
  - `frontend/src/components/applications/ApplicationTable.jsx`
  - `frontend/src/components/applications/ApplicationBoard.jsx`
  - `frontend/src/pages/LoginPage.jsx`
  - `frontend/src/pages/RegisterPage.jsx`
  - `frontend/src/pages/DashboardPage.jsx`
  - `frontend/src/pages/ApplicationsPage.jsx`
  - `frontend/src/pages/ApplicationDetailPage.jsx`
  - `frontend/src/pages/AnalyticsPage.jsx`
  - `frontend/src/pages/ProfilePage.jsx`
- **Requirements**:
  - Install dependencies (`react`, `react-dom`, `react-router-dom`, `vite`, `@vitejs/plugin-react`, plus devDeps `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`) and verify `npm run build` succeeds.
  - Import Agent 2's `tokens.css` & `global.css` in `main.jsx` and Agent 8's analytics components in `DashboardPage.jsx` & `AnalyticsPage.jsx`.
  - Connect all pages to real `/api/*` endpoints with zero mock data.

### 9. Agent 9 — `integrator` (Integration Engineer)
- **Owned Files**:
  - `scripts/verify-integration.mjs`
  - `INTEGRATION_REPORT.md`
- **Requirements**:
  - Verify `npm install`, `db:init`, backend server startup, frontend Vite build, CORS/proxy wiring, and live end-to-end API + UI data contracts.
  - Do NOT edit other agents' files; report defects directly to the owning agent via the board/coordinator.

### 10. Agent 10 — `qa` (QA & Documentation Engineer)
- **Owned Files**:
  - `backend/tests/auth.test.js`
  - `backend/tests/applications.test.js`
  - `backend/tests/analytics.test.js`
  - `backend/tests/e2e-workflow.test.js`
  - `frontend/tests/app.test.jsx`
  - `README.md`
  - `QA_REPORT.md`
- **Requirements**:
  - Write and execute real automated backend tests (`node --test`), frontend tests (`vitest`), and multi-user E2E workflow tests covering auth, user isolation, CRUD, status transitions, validation errors, and analytics.
  - Write clear `README.md` with setup, architecture summary, scripts, and step-by-step demonstration guide.

---

## Phase 1 — Interview Management Exclusive File Ownership Matrix

> **Rule**: Phase 1 extends the existing Phase 0 codebase. All Phase 0 files not explicitly listed below remain **locked and untouched** (`auth*`, `analytics*`, `application*`, `connection.js`, `init.js`, `env.js`, `server.js`, `validate.js`, `errorHandler.js`, etc.). No two agents share any file in Phase 1.

### Phase 1 Wave Plan
- **Phase 1 Wave 1 (`architect`)**: `ARCHITECTURE.md` (Section 9), `AGENT_TASKS.md` (Phase 1 Matrix), `PROJECT_STATUS.md` (Phase 1 tracker).
- **Phase 1 Wave 2A (`designer`, `database`)**:
  - `designer`: `DESIGN_SYSTEM.md`, `frontend/src/styles/tokens.css`, `frontend/src/styles/global.css`
  - `database`: `backend/src/db/schema.sql`, `backend/src/db/migrate.js`
- **Phase 1 Wave 2B (`applications`, `backend`, `frontend`)**:
  - `applications`: `backend/src/validators/interviewSchemas.js`, `backend/src/services/interviewService.js`, `backend/src/controllers/interviewController.js`, `backend/src/routes/interviewRoutes.js`
  - `backend`: `backend/src/app.js`
  - `frontend`: `frontend/src/api/client.js`, `frontend/src/App.jsx`, `frontend/src/components/layout/AppLayout.jsx`, `frontend/src/components/interviews/InterviewForm.jsx`, `frontend/src/components/interviews/InterviewCalendar.jsx`, `frontend/src/pages/InterviewsPage.jsx`, `frontend/src/pages/DashboardPage.jsx`, `frontend/src/pages/ApplicationDetailPage.jsx`
- **Phase 1 Wave 3 (`integrator`)**: `scripts/verify-integration.mjs`, `INTEGRATION_REPORT.md`
- **Phase 1 Wave 4 (`qa`)**: `backend/tests/interviews.test.js`, `frontend/tests/app.test.jsx`, `README.md`, `QA_REPORT.md`

### Per-Agent Phase 1 File List

| Agent | Exclusive Phase 1 Files |
|---|---|
| `architect` (Agent 1) | `ARCHITECTURE.md`, `AGENT_TASKS.md`, `PROJECT_STATUS.md` |
| `designer` (Agent 2) | `DESIGN_SYSTEM.md`, `frontend/src/styles/tokens.css`, `frontend/src/styles/global.css` |
| `database` (Agent 5) | `backend/src/db/schema.sql`, `backend/src/db/migrate.js` |
| `applications` (Agent 7) | `backend/src/validators/interviewSchemas.js`, `backend/src/services/interviewService.js`, `backend/src/controllers/interviewController.js`, `backend/src/routes/interviewRoutes.js` |
| `backend` (Agent 4) | `backend/src/app.js` |
| `frontend` (Agent 3) | `frontend/src/api/client.js`, `frontend/src/App.jsx`, `frontend/src/components/layout/AppLayout.jsx`, `frontend/src/components/interviews/InterviewForm.jsx`, `frontend/src/components/interviews/InterviewCalendar.jsx`, `frontend/src/pages/InterviewsPage.jsx`, `frontend/src/pages/DashboardPage.jsx`, `frontend/src/pages/ApplicationDetailPage.jsx` |
| `integrator` (Agent 9) | `scripts/verify-integration.mjs`, `INTEGRATION_REPORT.md` |
| `qa` (Agent 10) | `backend/tests/interviews.test.js`, `frontend/tests/app.test.jsx`, `README.md`, `QA_REPORT.md` |

---

## Phase 2 — User Timezone, Reminders, Notifications, Scheduler & Email Exclusive File Ownership Matrix

> **Rule**: Phase 2 extends Phases 0 & 1. All files not listed below remain **locked and untouched**. No two agents share any file in Phase 2.

### Phase 2 Wave Plan
- **Phase 2 Wave 1 (`architect`)**: `ARCHITECTURE.md` (Section 10), `AGENT_TASKS.md` (Phase 2 Matrix), `PROJECT_STATUS.md` (Phase 2 tracker), `.env.example`.
- **Phase 2 Wave 2A (`database`, `designer`, `backend`, `auth`)**:
  - `database`: `backend/src/db/schema.sql`, `backend/src/db/migrate.js`
  - `designer`: `DESIGN_SYSTEM.md`, `frontend/src/styles/tokens.css`, `frontend/src/styles/global.css`
  - `backend`: `backend/package.json` (add `nodemailer`, `node-cron` + `npm install`), `backend/src/config/env.js` (first pass for SMTP/scheduler env vars; `app.js` & `server.js` finalized in Wave 2B after `analytics` creates routes/scheduler)
  - `auth`: `backend/src/utils/timezone.js`, `backend/src/validators/authSchemas.js`, `backend/src/services/authService.js`
- **Phase 2 Wave 2B (`analytics`, `applications`, `backend`, `frontend`)**:
  - `analytics`: `backend/src/validators/reminderSchemas.js`, `backend/src/services/emailService.js`, `backend/src/services/notificationService.js`, `backend/src/services/reminderService.js`, `backend/src/services/reminderScheduler.js`, `backend/src/controllers/reminderController.js`, `backend/src/controllers/notificationController.js`, `backend/src/routes/reminderRoutes.js`, `backend/src/routes/notificationRoutes.js`
  - `applications`: `backend/src/services/applicationService.js`, `backend/src/services/interviewService.js`
  - `backend`: `backend/src/app.js`, `backend/src/server.js`
  - `frontend`: `frontend/src/api/client.js`, `frontend/src/App.jsx`, `frontend/src/components/layout/AppLayout.jsx`, `frontend/src/components/notifications/NotificationBell.jsx`, `frontend/src/pages/NotificationsPage.jsx`, `frontend/src/pages/ProfilePage.jsx`
- **Phase 2 Wave 3 (`integrator`)**: `scripts/verify-integration.mjs`, `INTEGRATION_REPORT.md`
- **Phase 2 Wave 4 (`qa`)**: `backend/tests/reminders.test.js`, `frontend/tests/app.test.jsx`, `README.md`, `QA_REPORT.md`

### Per-Agent Phase 2 File List

| Agent | Exclusive Phase 2 Files |
|---|---|
| `architect` (Agent 1) | `ARCHITECTURE.md`, `AGENT_TASKS.md`, `PROJECT_STATUS.md`, `.env.example` |
| `database` (Agent 5) | `backend/src/db/schema.sql`, `backend/src/db/migrate.js` |
| `designer` (Agent 2) | `DESIGN_SYSTEM.md`, `frontend/src/styles/tokens.css`, `frontend/src/styles/global.css` |
| `backend` (Agent 4) | `backend/package.json`, `backend/src/config/env.js`, `backend/src/app.js`, `backend/src/server.js` |
| `auth` (Agent 6) | `backend/src/utils/timezone.js`, `backend/src/validators/authSchemas.js`, `backend/src/services/authService.js` |
| `analytics` (Agent 8) | `backend/src/validators/reminderSchemas.js`, `backend/src/services/emailService.js`, `backend/src/services/notificationService.js`, `backend/src/services/reminderService.js`, `backend/src/services/reminderScheduler.js`, `backend/src/controllers/reminderController.js`, `backend/src/controllers/notificationController.js`, `backend/src/routes/reminderRoutes.js`, `backend/src/routes/notificationRoutes.js` |
| `applications` (Agent 7) | `backend/src/services/applicationService.js`, `backend/src/services/interviewService.js` |
| `frontend` (Agent 3) | `frontend/src/api/client.js`, `frontend/src/App.jsx`, `frontend/src/components/layout/AppLayout.jsx`, `frontend/src/components/notifications/NotificationBell.jsx`, `frontend/src/pages/NotificationsPage.jsx`, `frontend/src/pages/ProfilePage.jsx` |
| `integrator` (Agent 9) | `scripts/verify-integration.mjs`, `INTEGRATION_REPORT.md` |
| `qa` (Agent 10) | `backend/tests/reminders.test.js`, `frontend/tests/app.test.jsx`, `README.md`, `QA_REPORT.md` |

---

## Phase 3 — Resume & Cover Letter Management Exclusive File Ownership Matrix

> **Rule**: Phase 3 extends Phases 0–2. All files not listed below (`authService.js`, `authRoutes.js`, `auth.js`, `analyticsService.js`, `analyticsRoutes.js`, `interviewService.js`, `interviewRoutes.js`, `reminderService.js`, `notificationService.js`, `reminderScheduler.js`, `emailService.js`, `timezone.js`, etc.) remain **locked and untouched**. No two agents share any file in Phase 3.

### Phase 3 Wave Plan
- **Phase 3 Wave 1 (`architect`)**: `ARCHITECTURE.md` (Section 11), `AGENT_TASKS.md` (Phase 3 Matrix), `PROJECT_STATUS.md` (Phase 3 tracker), `.env.example`.
- **Phase 3 Wave 2A (`database`, `designer`, `backend`, `auth`)**:
  - `database`: `backend/src/db/schema.sql`, `backend/src/db/migrate.js` (`004_documents`)
  - `designer`: `DESIGN_SYSTEM.md`, `frontend/src/styles/tokens.css`, `frontend/src/styles/global.css`
  - `backend`: `backend/package.json` (add `multer` + `npm install`), `backend/src/config/env.js`, `backend/src/middleware/errorHandler.js` (`MulterError` -> `400 VALIDATION_ERROR`; `app.js` finalized in Wave 2B)
  - `auth`: `backend/src/utils/ownership.js` (shared `user_id` ownership verification & path-safe upload path helpers)
- **Phase 3 Wave 2B (`analytics`, `applications`, `backend`, `frontend`)**:
  - `analytics`: `backend/src/validators/documentSchemas.js`, `backend/src/middleware/upload.js`, `backend/src/services/documentService.js`, `backend/src/controllers/documentController.js`, `backend/src/routes/documentRoutes.js`
  - `applications`: `backend/src/validators/applicationSchemas.js`, `backend/src/services/applicationService.js`, `backend/src/controllers/applicationController.js`, `backend/src/routes/applicationRoutes.js`
  - `backend`: `backend/src/app.js` (mount `/api/documents`, set `app.locals.uploadDir`)
  - `frontend`: `frontend/src/api/client.js`, `frontend/src/App.jsx`, `frontend/src/components/layout/AppLayout.jsx`, `frontend/src/components/documents/DocumentUploadModal.jsx`, `frontend/src/components/documents/DocumentVersionModal.jsx`, `frontend/src/pages/DocumentsPage.jsx`, `frontend/src/components/applications/ApplicationForm.jsx`, `frontend/src/pages/ApplicationDetailPage.jsx`, `frontend/src/pages/DashboardPage.jsx`, `frontend/src/pages/ProfilePage.jsx`
- **Phase 3 Wave 3 (`integrator`)**: `scripts/verify-integration.mjs`, `INTEGRATION_REPORT.md`
- **Phase 3 Wave 4 (`qa`)**: `backend/tests/documents.test.js`, `frontend/tests/app.test.jsx`, `README.md`, `QA_REPORT.md`

### Per-Agent Phase 3 File List

| Agent | Exclusive Phase 3 Files |
|---|---|
| `architect` (Agent 1) | `ARCHITECTURE.md`, `AGENT_TASKS.md`, `PROJECT_STATUS.md`, `.env.example` |
| `database` (Agent 5) | `backend/src/db/schema.sql`, `backend/src/db/migrate.js` |
| `designer` (Agent 2) | `DESIGN_SYSTEM.md`, `frontend/src/styles/tokens.css`, `frontend/src/styles/global.css` |
| `backend` (Agent 4) | `backend/package.json`, `backend/src/config/env.js`, `backend/src/middleware/errorHandler.js`, `backend/src/app.js` |
| `auth` (Agent 6) | `backend/src/utils/ownership.js` |
| `analytics` (Agent 8) | `backend/src/validators/documentSchemas.js`, `backend/src/middleware/upload.js`, `backend/src/services/documentService.js`, `backend/src/controllers/documentController.js`, `backend/src/routes/documentRoutes.js` |
| `applications` (Agent 7) | `backend/src/validators/applicationSchemas.js`, `backend/src/services/applicationService.js`, `backend/src/controllers/applicationController.js`, `backend/src/routes/applicationRoutes.js` |
| `frontend` (Agent 3) | `frontend/src/api/client.js`, `frontend/src/App.jsx`, `frontend/src/components/layout/AppLayout.jsx`, `frontend/src/components/documents/DocumentUploadModal.jsx`, `frontend/src/components/documents/DocumentVersionModal.jsx`, `frontend/src/pages/DocumentsPage.jsx`, `frontend/src/components/applications/ApplicationForm.jsx`, `frontend/src/pages/ApplicationDetailPage.jsx`, `frontend/src/pages/DashboardPage.jsx`, `frontend/src/pages/ProfilePage.jsx` |
| `integrator` (Agent 9) | `scripts/verify-integration.mjs`, `INTEGRATION_REPORT.md` |
| `qa` (Agent 10) | `backend/tests/documents.test.js`, `frontend/tests/app.test.jsx`, `README.md`, `QA_REPORT.md` |

---

## Phase 4 — Recruiter CRM Exclusive File Ownership Matrix

> **Rule**: Phase 4 extends Phases 0–3. All files not listed below (`authService.js`, `authRoutes.js`, `auth.js`, `analyticsService.js`, `analyticsRoutes.js`, `interviewService.js`, `interviewRoutes.js`, `documentService.js`, `documentRoutes.js`, `notificationService.js`, `reminderScheduler.js`, `emailService.js`, `timezone.js`, etc.) remain **locked and untouched**. No two agents share any file in Phase 4.

### Phase 4 Wave Plan
- **Phase 4 Wave 1 (`architect`)**: `ARCHITECTURE.md` (Section 12), `AGENT_TASKS.md` (Phase 4 Matrix), `PROJECT_STATUS.md` (Phase 4 tracker).
- **Phase 4 Wave 2A (`database`, `designer`, `auth`)**:
  - `database`: `backend/src/db/schema.sql`, `backend/src/db/migrate.js` (`005_recruiter_contacts`)
  - `designer`: `DESIGN_SYSTEM.md`, `frontend/src/styles/tokens.css`, `frontend/src/styles/global.css`
  - `auth`: `backend/src/utils/ownership.js` (`assertOwnedContact`, `assertOwnedContactIds`)
- **Phase 4 Wave 2B (`analytics`, `applications`, `backend`, `frontend`)**:
  - `analytics`: `backend/src/validators/contactSchemas.js`, `backend/src/services/reminderService.js` (`syncContactFollowUpReminder`, `cancelContactReminders`), `backend/src/services/contactService.js`, `backend/src/controllers/contactController.js`, `backend/src/routes/contactRoutes.js`
  - `applications`: `backend/src/validators/applicationSchemas.js`, `backend/src/services/applicationService.js`, `backend/src/controllers/applicationController.js`, `backend/src/routes/applicationRoutes.js`
  - `backend`: `backend/src/app.js` (mount `/api/contacts`)
  - `frontend`: `frontend/src/api/client.js`, `frontend/src/App.jsx`, `frontend/src/components/layout/AppLayout.jsx`, `frontend/src/components/contacts/ContactForm.jsx`, `frontend/src/pages/ContactsPage.jsx`, `frontend/src/pages/ContactDetailPage.jsx`, `frontend/src/components/applications/ApplicationForm.jsx`, `frontend/src/pages/ApplicationDetailPage.jsx`, `frontend/src/pages/DashboardPage.jsx`
- **Phase 4 Wave 3 (`integrator`)**: `scripts/verify-integration.mjs`, `INTEGRATION_REPORT.md`
- **Phase 4 Wave 4 (`qa`)**: `backend/tests/contacts.test.js`, `frontend/tests/app.test.jsx`, `README.md`, `QA_REPORT.md`

### Per-Agent Phase 4 File List

| Agent | Exclusive Phase 4 Files |
|---|---|
| `architect` (Agent 1) | `ARCHITECTURE.md`, `AGENT_TASKS.md`, `PROJECT_STATUS.md` |
| `database` (Agent 5) | `backend/src/db/schema.sql`, `backend/src/db/migrate.js` |
| `designer` (Agent 2) | `DESIGN_SYSTEM.md`, `frontend/src/styles/tokens.css`, `frontend/src/styles/global.css` |
| `auth` (Agent 6) | `backend/src/utils/ownership.js` |
| `analytics` (Agent 8) | `backend/src/validators/contactSchemas.js`, `backend/src/services/reminderService.js`, `backend/src/services/contactService.js`, `backend/src/controllers/contactController.js`, `backend/src/routes/contactRoutes.js` |
| `applications` (Agent 7) | `backend/src/validators/applicationSchemas.js`, `backend/src/services/applicationService.js`, `backend/src/controllers/applicationController.js`, `backend/src/routes/applicationRoutes.js` |
| `backend` (Agent 4) | `backend/src/app.js` |
| `frontend` (Agent 3) | `frontend/src/api/client.js`, `frontend/src/App.jsx`, `frontend/src/components/layout/AppLayout.jsx`, `frontend/src/components/contacts/ContactForm.jsx`, `frontend/src/pages/ContactsPage.jsx`, `frontend/src/pages/ContactDetailPage.jsx`, `frontend/src/components/applications/ApplicationForm.jsx`, `frontend/src/pages/ApplicationDetailPage.jsx`, `frontend/src/pages/DashboardPage.jsx` |
| `integrator` (Agent 9) | `scripts/verify-integration.mjs`, `INTEGRATION_REPORT.md` |
| `qa` (Agent 10) | `backend/tests/contacts.test.js`, `frontend/tests/app.test.jsx`, `README.md`, `QA_REPORT.md` |

---

## Phase 5 — Admin Dashboard & RBAC Exclusive File Ownership Matrix

> **Rule**: Phase 5 extends Phases 0–4. All files not listed below (`application*`, `interview*`, `document*`, `contact*`, `reminder*`, `notification*`, `analyticsService.js`, `analyticsRoutes.js`, `timezone.js`, `ownership.js`, etc.) remain **locked and untouched**. No two agents share any file in Phase 5.

### Phase 5 Wave Plan
- **Phase 5 Wave 1 (`architect`)**: `ARCHITECTURE.md` (Section 13), `AGENT_TASKS.md` (Phase 5 Matrix), `PROJECT_STATUS.md` (Phase 4 Completed + Phase 5 tracker), `package.json` (`admin:provision` script).
- **Phase 5 Wave 2A (`database`, `designer`, `auth`)**:
  - `database`: `backend/src/db/schema.sql`, `backend/src/db/migrate.js` (`006_admin_rbac`), `backend/src/db/provisionAdmin.js`
  - `designer`: `DESIGN_SYSTEM.md`, `frontend/src/styles/tokens.css`, `frontend/src/styles/global.css`
  - `auth`: `backend/src/middleware/auth.js` (`ACCOUNT_SUSPENDED` 403), `backend/src/middleware/admin.js` (`requireAdmin`), `backend/src/services/authService.js` (`role`/`account_status` in `sanitizeUser`, `registerUser` locked to `candidate`, `loginUser` suspended check), `backend/src/validators/authSchemas.js`
- **Phase 5 Wave 2B (`analytics`, `backend`, `applications`, `frontend`)**:
  - `analytics`: `backend/src/validators/adminSchemas.js`, `backend/src/services/adminService.js`, `backend/src/controllers/adminController.js`, `backend/src/routes/adminRoutes.js`
  - `backend`: `backend/package.json` (`"admin:provision": "node src/db/provisionAdmin.js"`), `backend/src/app.js` (mount `/api/admin`)
  - `applications`: Stand-by / compatibility verification (no file edits needed)
  - `frontend`: `frontend/src/api/client.js`, `frontend/src/App.jsx`, `frontend/src/components/layout/AppLayout.jsx`, `frontend/src/pages/AdminPage.jsx`
- **Phase 5 Wave 3 (`integrator`)**: `scripts/verify-integration.mjs`, `INTEGRATION_REPORT.md`
- **Phase 5 Wave 4 (`qa`)**: `backend/tests/contacts.test.js` (if needed for `006` migration assertion), `backend/tests/admin.test.js`, `frontend/tests/app.test.jsx`, `README.md`, `QA_REPORT.md`

### Per-Agent Phase 5 File List

| Agent | Exclusive Phase 5 Files |
|---|---|
| `architect` (Agent 1) | `ARCHITECTURE.md`, `AGENT_TASKS.md`, `PROJECT_STATUS.md`, `package.json` |
| `database` (Agent 5) | `backend/src/db/schema.sql`, `backend/src/db/migrate.js`, `backend/src/db/provisionAdmin.js` |
| `designer` (Agent 2) | `DESIGN_SYSTEM.md`, `frontend/src/styles/tokens.css`, `frontend/src/styles/global.css` |
| `auth` (Agent 6) | `backend/src/middleware/auth.js`, `backend/src/middleware/admin.js`, `backend/src/services/authService.js`, `backend/src/validators/authSchemas.js` |
| `analytics` (Agent 8) | `backend/src/validators/adminSchemas.js`, `backend/src/services/adminService.js`, `backend/src/controllers/adminController.js`, `backend/src/routes/adminRoutes.js` |
| `backend` (Agent 4) | `backend/package.json`, `backend/src/app.js` |
| `applications` (Agent 7) | *(None — compatibility verification only)* |
| `frontend` (Agent 3) | `frontend/src/api/client.js`, `frontend/src/App.jsx`, `frontend/src/components/layout/AppLayout.jsx`, `frontend/src/pages/AdminPage.jsx` |
| `integrator` (Agent 9) | `scripts/verify-integration.mjs`, `INTEGRATION_REPORT.md` |
| `qa` (Agent 10) | `backend/tests/contacts.test.js`, `backend/tests/admin.test.js`, `frontend/tests/app.test.jsx`, `README.md`, `QA_REPORT.md` |

---

## Phase 6 — CSV & PDF Report Exports Exclusive File Ownership Matrix

> **Rule**: Phase 6 extends Phases 0–5 with zero database schema changes. All files not listed below (`schema.sql`, `migrate.js`, `analyticsService.js`, `applicationService.js`, `interviewService.js`, `authService.js`, `adminService.js`, etc.) remain **locked and untouched**. No two agents share any file in Phase 6.

### Phase 6 Wave Plan
- **Phase 6 Wave 1 (`architect`)**: `ARCHITECTURE.md` (Section 14), `AGENT_TASKS.md` (Phase 6 Matrix), `PROJECT_STATUS.md` (Phase 5 Completed + Phase 6 tracker).
- **Phase 6 Wave 2A (`backend`, `designer`, `auth`)**:
  - `backend`: `backend/package.json` (add `pdfkit` + `npm install`; `app.js` finalized in Wave 2B)
  - `designer`: `DESIGN_SYSTEM.md`, `frontend/src/styles/global.css` (`.export-actions`, `.export-filter-dates`)
  - `auth`: `backend/src/utils/csv.js` (RFC 4180 + formula-injection neutralization)
- **Phase 6 Wave 2B (`analytics`, `backend`, `frontend`, `database`, `applications`)**:
  - `analytics`: `backend/src/validators/exportSchemas.js`, `backend/src/services/exportService.js`, `backend/src/controllers/exportController.js`, `backend/src/routes/exportRoutes.js`
  - `backend`: `backend/src/app.js` (mount `/api/exports`)
  - `frontend`: `frontend/src/api/client.js`, `frontend/src/pages/ApplicationsPage.jsx`, `frontend/src/pages/InterviewsPage.jsx`, `frontend/src/pages/AnalyticsPage.jsx`, `frontend/src/pages/DashboardPage.jsx`
  - `database` & `applications`: Stand-by (no schema or application/interview service changes needed)
- **Phase 6 Wave 3 (`integrator`)**: `scripts/verify-integration.mjs`, `INTEGRATION_REPORT.md`
- **Phase 6 Wave 4 (`qa`)**: `backend/tests/exports.test.js`, `frontend/tests/app.test.jsx`, `README.md`, `QA_REPORT.md`

### Per-Agent Phase 6 File List

| Agent | Exclusive Phase 6 Files |
|---|---|
| `architect` (Agent 1) | `ARCHITECTURE.md`, `AGENT_TASKS.md`, `PROJECT_STATUS.md` |
| `backend` (Agent 4) | `backend/package.json`, `backend/src/app.js` |
| `designer` (Agent 2) | `DESIGN_SYSTEM.md`, `frontend/src/styles/global.css` |
| `auth` (Agent 6) | `backend/src/utils/csv.js` |
| `analytics` (Agent 8) | `backend/src/validators/exportSchemas.js`, `backend/src/services/exportService.js`, `backend/src/controllers/exportController.js`, `backend/src/routes/exportRoutes.js` |
| `applications` (Agent 7) | *(None — stand-by / compatibility only)* |
| `database` (Agent 5) | *(None — no schema changes in Phase 6)* |
| `frontend` (Agent 3) | `frontend/src/api/client.js`, `frontend/src/pages/ApplicationsPage.jsx`, `frontend/src/pages/InterviewsPage.jsx`, `frontend/src/pages/AnalyticsPage.jsx`, `frontend/src/pages/DashboardPage.jsx` |
| `integrator` (Agent 9) | `scripts/verify-integration.mjs`, `INTEGRATION_REPORT.md` |
| `qa` (Agent 10) | `backend/tests/exports.test.js`, `frontend/tests/app.test.jsx`, `README.md`, `QA_REPORT.md` |

