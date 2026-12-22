# Job Track Pro — PPT Requirements Gap Report

**Audit Date:** 2026-12-21  
**Baseline:** Attached 17-slide *FSD Mini Project – Review 1 (`JOBTRACK PRO`)* presentation  
**Audited Codebase:** `c:\Users\Shreya\OneDrive\Desktop\JOBTRACK`  
**Scope Note:** No code was modified, committed, pushed, or deployed for this gap report.

---

## Executive Summary

The current **Job Track Pro** build is a working, database-backed full-stack **Candidate Job Application Tracker** (Auth + Profile, Job Applications CRUD, Table & Kanban Views, Transactional Status History, and User-Scoped Analytics) with **0 mock data** and passing automated tests.

However, comparing the implementation slide-by-slide against the 17-slide PPT reveals a significant **scope gap**: several major modules promised in the PPT were never designed or built in the codebase:
- **Missing Modules:** Administrator role & moderation dashboard, Interview scheduling & calendar & prep module, Automated reminders/email (`Nodemailer` + `node-cron`) & in-app notifications, Resume & Cover Letter PDF upload/versioning/builder, Recruiter CRM (`contacts`), Tags, Archive flag, API Rate Limiting, Dark Mode, and CSV/PDF report exports.
- **Partially Implemented Modules:** Kanban board (dropdown status change instead of drag-and-drop; missing location/priority/interview flags & toast), List View & Search (missing location/date-range filters, salary sort, bulk actions, recruiter/skills search), Dashboard/Analytics (missing average response time, company performance, top companies, upcoming interviews, follow-up counts, location/category charts), Auth (missing profile photo upload, password reset via email), and Stack differences (React + Vite + custom SVG/CSS charts instead of Vanilla JS + Chart.js).

---

## 1. Slide-by-Slide Comparison Matrix

### Slides 1–3: Title, Contents & Project Vision
- **Slide 1 (`FSD MINI PROJECT – REVIEW 1`, `JOB-TRACKER`) & Slide 2 (`Content`)**: Informational title and agenda slides.
- **Slide 3 (`JOBTRACK PRO: FULL-STACK JOB APPLICATION TRACKER` — *"From discovering jobs to tracking applications, preparing for interviews and analyzing progress"*)**:
  - **Tracking applications & analyzing progress:** **Fully implemented** — `frontend/src/pages/ApplicationsPage.jsx`, `frontend/src/pages/DashboardPage.jsx`, `frontend/src/pages/AnalyticsPage.jsx`, `backend/src/services/applicationService.js`, `backend/src/services/analyticsService.js`.
  - **Preparing for interviews:** **Missing** — Only an `Interviewing` status enum and free-text `notes` field exist (`backend/src/db/schema.sql`, `frontend/src/components/applications/ApplicationForm.jsx`); there is no interview prep checklist, question bank, or interview module.

---

### Slide 4: Problem Statement & Unified Dashboard Vision
*Promised:* Single career-management dashboard uniting **Jobs**, **Apps**, **Interviews**, and **Resumes** instead of scattered spreadsheets, email, notes, and calendars.
- **Jobs & Applications Tracking:** **Fully implemented** — `backend/src/db/schema.sql` (`job_applications`), `backend/src/routes/applicationRoutes.js`, `frontend/src/pages/DashboardPage.jsx`, `frontend/src/pages/ApplicationsPage.jsx`.
- **Interviews & Resumes in Dashboard:** **Missing** — No `interviews` or `resumes` database tables, API endpoints, or UI sections exist anywhere in `backend/` or `frontend/`.

---

### Slide 5: User Roles (`Candidate` & `Administrator`)

| Promised Capability | Status | Source Evidence & Actual Behavior |
|---|---|---|
| **Candidate:** Manage job applications | **Fully implemented** | `backend/src/services/applicationService.js`, `backend/src/routes/applicationRoutes.js`, `frontend/src/pages/ApplicationsPage.jsx`, `frontend/src/pages/ApplicationDetailPage.jsx` provide full user-scoped CRUD. |
| **Candidate:** Save listings and track interview stages | **Partially implemented** | `Saved` and `Interviewing` statuses and transactional `status_history` are working (`schema.sql`, `applicationService.js`), but structured interview rounds/stages (`interviews` table) do not exist. |
| **Candidate:** Manage resumes and notes | **Partially implemented** | Per-application `notes` text works (`ApplicationForm.jsx`, `ApplicationDetailPage.jsx`), but **resume management is Missing**. |
| **Candidate:** Schedule follow-ups | **Missing** | No follow-up date fields, reminders table, or scheduling UI exist. |
| **Candidate:** View statistics, export data | **Partially implemented** | Real-time statistics are **Fully implemented** (`analyticsService.js`, `AnalyticsPage.jsx`), while **data export (CSV/PDF) is Missing**. |
| **Administrator:** View registered users | **Missing** | `users` table (`backend/src/db/schema.sql`) has no `role` or `status` column; no admin endpoints or UI exist. |
| **Administrator:** Manage reported listings | **Missing** | No listings/moderation model or admin routes exist. |
| **Administrator:** Manage interview content and categories | **Missing** | No interview content/category tables or admin UI exist. |
| **Administrator:** View platform activity | **Missing** | No global platform activity endpoint or admin dashboard exists. |
| **Administrator:** Suspend or delete accounts | **Missing** | No account suspension flag or user-management endpoints exist. *(Note: Slide 5 diagram notes "BUILD THE CANDIDATE ROLE FIRST AND ADD ADMIN FUNCTIONALITY LATER".)* |

---

### Slide 6: Authentication & Security

| Promised Capability | Status | Source Evidence & Actual Behavior |
|---|---|---|
| Register, log in, log out | **Fully implemented** | `backend/src/routes/authRoutes.js`, `backend/src/controllers/authController.js`, `backend/src/services/authService.js`, `frontend/src/context/AuthContext.jsx`, `LoginPage.jsx`, `RegisterPage.jsx`, `AppLayout.jsx`. *(Note: `POST /api/auth/logout` is stateless; client clears JWT from `localStorage`.)* |
| Update profile and photo | **Partially implemented** | `name`, `target_role`, and `location` update via `PATCH /api/auth/profile` (`authService.js`, `ProfilePage.jsx`). **Profile photo upload/storage is Missing** (`AppLayout.jsx` renders text initials only). |
| Change or reset password | **Partially implemented** | Authenticated password change works via `PATCH /api/auth/password` (`authService.js`, `ProfilePage.jsx`). **Unauthenticated forgot/reset password flow (email token reset) is Missing.** |
| Hash passwords with bcrypt | **Fully implemented** | `bcryptjs` (cost factor 10) in `backend/src/services/authService.js`. |
| JWT or secure sessions | **Fully implemented** | HS256 `jsonwebtoken` signing & verification in `authService.js` and `backend/src/middleware/auth.js`. |
| Protect private routes | **Fully implemented** | `requireAuth` (`backend/src/middleware/auth.js`), `<ProtectedRoute />` (`frontend/src/App.jsx`), and strict `WHERE user_id = ?` SQL scoping across services. |
| Validate input, rate limit, Helmet headers | **Partially implemented** | Zod validation (`backend/src/middleware/validate.js`, `authSchemas.js`, `applicationSchemas.js`) and `helmet()` (`backend/src/app.js`) are **Fully implemented**. **Rate limiting middleware** (e.g., `express-rate-limit`) is **Missing** (`backend/package.json`). |

---

### Slide 7: Main Features & Modules — Dashboard

| Promised Capability | Status | Source Evidence & Actual Behavior |
|---|---|---|
| **KPI Card:** Total and monthly applications | **Partially implemented** | `AnalyticsMetricsGrid.jsx` renders `Total Applications` from `analyticsService.js`; monthly application counts appear in the Trends bar chart rather than inside the summary card. |
| **KPI Card:** Active interviews and follow-ups | **Partially implemented** | `Active Pipeline` shows `appliedCount + interviewingCount` (`AnalyticsMetricsGrid.jsx`); **upcoming follow-ups count is Missing**. |
| **KPI Card:** Offers, rejections | **Partially implemented** | `Offer Rate` shows offer count and `Total Applications` subtitle shows `closed` (`rejected + withdrawn`); exact Offer/Rejected counts are shown in `StatusDistributionChart.jsx` and `AnalyticsPage.jsx` rather than separate Offer/Rejection KPI cards. |
| **KPI Card:** Response rate | **Fully implemented** | Computed in `backend/src/services/analyticsService.js` and displayed in `frontend/src/components/analytics/AnalyticsMetricsGrid.jsx`. |
| **Section:** Recent applications, upcoming interviews | **Partially implemented** | `Recent Applications` table works on `frontend/src/pages/DashboardPage.jsx`; **upcoming interviews list is Missing**. |
| **Charts:** Status chart, applications by month | **Fully implemented** | Implemented via custom accessible SVG/CSS components (`StatusDistributionChart.jsx`, `ApplicationTrendsChart.jsx`) fed by `/api/analytics/distribution` and `/api/analytics/trends` *(uses custom SVG/CSS instead of Chart.js)*. |
| **Section:** Top companies, quick-add button | **Partially implemented** | `+ Add Application` quick-add buttons work in `AppLayout.jsx` and `DashboardPage.jsx`; **Top companies chart/widget is Missing**. |
| **Charts:** Conversion, location, category charts | **Partially implemented** | Conversion rates (`Response`, `Interview`, `Offer`) and Work Modes (`Remote`, `Hybrid`, `Onsite`) chart exist (`AnalyticsMetricsGrid.jsx`, `StatusDistributionChart.jsx`); **location chart** and **job category chart** are **Missing**. |

---

### Slide 8: Kanban Board

| Promised Capability | Status | Source Evidence & Actual Behavior |
|---|---|---|
| Columns (`Saved, Applied, Interview, Offer, Rejected`) | **Fully implemented** | `frontend/src/components/applications/ApplicationBoard.jsx` and `StatusBadge.jsx` render all 6 columns (`Saved`, `Applied`, `Interviewing`, `Offer`, `Rejected`, `Withdrawn`). |
| Cards show title, location, dates, priority, interview flag | **Partially implemented** | Cards render `role_title`, `company`, `work_mode`, and `applied_date` (`ApplicationBoard.jsx`). **Location**, **priority** (no `priority` column in `schema.sql`), and **interview flag** are **Missing** from Kanban cards. |
| Drag-and-drop flow (`UI updates immediately -> PATCH /api/applications/:id/status -> DB update -> Success toast`) | **Partially implemented** | `PATCH /api/applications/:id/status` works end-to-end (`applicationRoutes.js`, `applicationService.js`, `ApplicationsPage.jsx`), **but** board cards use a `<select>` status dropdown instead of drag-and-drop, and no success toast appears on board status change (list re-fetches from server instead of optimistic UI + toast). |

---

### Slide 9: List View & Search

| Promised Capability | Status | Source Evidence & Actual Behavior |
|---|---|---|
| **Table View:** Status, location, work-type, date filters | **Partially implemented** | `status` and `work_mode` filters work (`ApplicationsPage.jsx`, `applicationService.js`). **Dedicated location filter** and **date-range filter** are **Missing** (location is only matched via free-text search). |
| **Table View:** Sort by date, company, salary | **Partially implemented** | Sorting by `updated_at`, `applied_date`, `created_at`, `company`, and `status` works (`ApplicationTable.jsx`, `applicationService.js`). **Sort by salary** (`salary_min`/`salary_max`) is **Missing** from `VALID_SORT_FIELDS` (`applicationSchemas.js`) and `SORT_COLUMN_MAP` (`applicationService.js`). |
| **Table View:** Pagination and bulk actions | **Partially implemented** | Server-side pagination (`page`, `limit`, `total`, `totalPages`) works (`ApplicationsPage.jsx`, `applicationService.js`). **Bulk selection/actions** (bulk status update, bulk delete) are **Missing**. |
| **Global Search:** Company, title, recruiter, notes, skills | **Partially implemented** | Searches `company`, `role_title`, `location`, and `notes` (`applicationService.js`). **Recruiter** and **skills** fields/search are **Missing**. |
| Debounced, server-side filtering (`?search=...&page=1`) | **Fully implemented** | `ApplicationsPage.jsx` debounces search (220ms) and queries `GET /api/applications` with `search`, `status`, `work_mode`, `sort_by`, `sort_order`, `page`, `limit`. |

---

### Slide 10: Interviews & Reminders

| Promised Capability | Status | Source Evidence & Actual Behavior |
|---|---|---|
| Interview types (`phone, video, technical, behavioral, HR, final`) | **Missing** | Not present in `backend/src/db/schema.sql`, backend routes, or frontend UI. |
| Month, week, and agenda calendar | **Missing** | No calendar component or page exists in `frontend/src/`. |
| Calendar color coding (`upcoming, done, missed, cancelled`) | **Missing** | No interview status model or calendar styling exists. |
| Prep checklist, questions, feedback | **Missing** | No prep checklist, question bank, or interview feedback model exists (only free-text `notes` on an application). |
| Reminders: follow up after 5 days & thank-you email | **Missing** | No `reminders` table, follow-up calculation, or email templates exist. |
| In-app notifications | **Missing** | No notification bell, unread counter, or notifications endpoint/table exists. |
| Email via `Nodemailer` and `node-cron` | **Missing** | Neither `nodemailer` nor `node-cron` is installed in `backend/package.json` or used in `backend/src/`. |

---

### Slide 11: Resumes & Contacts (CRM)

| Promised Capability | Status | Source Evidence & Actual Behavior |
|---|---|---|
| **Resumes:** Upload PDFs, versions, default resume | **Missing** | No `resumes` table, `multer` file-upload middleware, or upload storage exists. |
| **Resumes:** Link to applications | **Missing** | `job_applications` (`schema.sql`) has no `resume_id` foreign key. |
| **Cover Letters:** Reusable cover-letter templates | **Missing** | No cover letter table, API, or template editor exists. |
| **Cover Letters:** Builder with live preview & keyword matching | **Missing** | No builder UI or keyword-matching logic exists. |
| **Contacts (CRM):** Recruiter name, company, email, LinkedIn | **Missing** | No `contacts` table, `/api/contacts` routes, or CRM UI exist. |
| **Contacts (CRM):** Last contact and next follow-up | **Missing** | No contact tracking or follow-up dates exist. |
| **Contacts (CRM):** Interaction timeline | **Missing** | Only application `status_history` exists (`schema.sql`, `ApplicationDetailPage.jsx`), not recruiter contact logs. |

---

### Slide 12: Analytics & Reports

| Promised Capability | Status | Source Evidence & Actual Behavior |
|---|---|---|
| Response rate metric | **Fully implemented** | `getAnalyticsSummary` (`backend/src/services/analyticsService.js`) computes `respondedCount / submittedCount * 100` (excluding unsubmitted `Saved` items) and renders in `AnalyticsMetricsGrid.jsx`. |
| Interview conversion rate | **Fully implemented** | `interviewRate` in `analyticsService.js` (accounts for both current `Interviewing`/`Offer` and historical `status_history` transitions). |
| Offer conversion rate | **Fully implemented** | `offerRate` in `analyticsService.js` and `AnalyticsMetricsGrid.jsx`. |
| Average response time (days) | **Missing** | Neither `analyticsService.js` nor `AnalyticsPage.jsx` computes average days between `applied_date` and first response. |
| Company performance breakdown | **Missing** | No per-company response/interview aggregation endpoint or UI exists. |
| **Export:** Applications as CSV | **Missing** | No CSV serializer, `/api/reports` route, or export button exists. |
| **Export:** Monthly report as PDF | **Missing** | No PDF generator or download endpoint exists. |
| Interview history | **Partially implemented** | `status_history` (`GET /api/applications/:id/history` and `recentActivity` in `ApplicationTrendsChart.jsx`) tracks status transitions, not detailed per-round interview records. |
| Success statistics | **Fully implemented** | `AnalyticsPage.jsx` and `analyticsService.js` (`/summary`, `/distribution`, `/trends`). |

---

### Slide 13: Technological Stack

| Promised Stack Item | Status | Actual Implementation |
|---|---|---|
| Frontend: HTML5, CSS3, Vanilla JS, Chart.js | **Partially implemented (Stack Diverged)** | Implemented with **React 18, React Router 6, Vite 6, CSS Design Tokens (`tokens.css`, `global.css`), and custom SVG/CSS charts** (`frontend/package.json`). |
| Responsive CSS Variables & Dark Mode | **Partially implemented** | Responsive CSS custom properties (`tokens.css`, `global.css`) are **Fully implemented**; **Dark Mode is Missing** (light palette only). |
| Backend & DB: Node.js, Express.js, PostgreSQL or SQLite | **Fully implemented** | Node.js `v24.13.1` ESM + Express `^4.21.2` + SQLite (`node:sqlite` `DatabaseSync`). |
| Security & Auth: bcrypt, JWT, Helmet | **Fully implemented** | `bcryptjs`, `jsonwebtoken`, `helmet` in `backend/package.json` and `app.js`. |
| Uploads & Automation: Multer, Nodemailer, node-cron | **Missing** | Not installed or implemented. |
| Tooling & Tests: Jest, Supertest, nodemon | **Fully implemented (Native Equivalents)** | Uses `supertest` + Node.js built-in `node:test`, `vitest`, and `node --watch` (`backend/package.json`, `frontend/package.json`). |

---

### Slide 14: Database & REST API

| Promised Table / Route | Status | Source Evidence & Actual Behavior |
|---|---|---|
| Tables: `users`, `applications` (`job_applications`) | **Fully implemented** | `backend/src/db/schema.sql` (`users`, `job_applications`, `schema_migrations`). |
| Table: `activities` (`status_history`) | **Partially implemented** | `status_history` (`schema.sql`) records application status transitions, not general interviews/contacts/reminders activity. |
| Tables: `interviews`, `resumes`, `contacts`, `reminders`, `tags` | **Missing** | Not present in `backend/src/db/schema.sql`. |
| Routes: `/api/auth` (`register`, `login`, `me`, etc.) | **Fully implemented** | `backend/src/routes/authRoutes.js` (`/register`, `/login`, `/logout`, `/me`, `/profile`, `/password`). |
| Routes: `/api/applications` (CRUD, status, archive) | **Partially implemented** | CRUD + `PATCH /:id/status` + `GET /:id/history` implemented (`applicationRoutes.js`). **Archive endpoint/flag is Missing** (only `Withdrawn` status or `DELETE` exists). |
| Routes: `/api/interviews`, `/api/resumes`, `/api/contacts` | **Missing** | Not implemented. |
| Routes: `/api/dashboard/stats`, `/api/reports/analytics` | **Partially implemented** | Analytics endpoints are implemented under `/api/analytics/{summary,distribution,trends}` (`analyticsRoutes.js`); `/api/reports/*` (CSV/PDF export) is **Missing**. |

---

### Slides 15–17: Development Roadmap, Testing & Closing
- **Slide 15 (`DEVELOPMENT-ROADMAP`)**:
  - Phases 1–4 (Frontend + Node/Express + SQLite DB): **Fully implemented**.
  - Phase 5 (*Uploads, email, calendar, analytics, admin, tests*): **Partially implemented** — Analytics and tests are **Fully implemented**; uploads, email, calendar, and admin are **Missing**.
  - Phase 6 (*Deployment with HTTPS and logging*): **Partially implemented** — HTTP request logging (`morgan` in `backend/src/app.js`) is implemented; deployment/HTTPS is not executed (pending user approval).
- **Slide 16 (`TESTING`)**:
  - **Backend tests** (`auth`, `CRUD`, `unauthorized`, `invalid data`): **Fully implemented** (`backend/tests/{auth,applications,analytics,e2e-workflow}.test.js` — 19/19 passing; `scripts/verify-integration.mjs` — 7/7 passing).
  - **Frontend & manual tests** (`form validation, search, filters, modals, Kanban, responsive, keyboard, empty/loading states`): **Partially implemented** — `frontend/tests/app.test.jsx` (5/5 passing) covers auth guard, validation, empty states, modals, inline status update, Kanban toggle, and analytics charts; search/filter interaction tests are not included in `app.test.jsx` and live interactive Chrome DevTools verification was blocked (`DevToolsActivePort` inactive).
- **Slide 17 (`Thank You`)**: Informational closing slide.

---

## 2. Priority Gap Summary by Focus Area

| Focus Area | Overall Status | Key Missing / Partial Items |
|---|---|---|
| **1. User Roles** | **Partially implemented** | Candidate role core tracking works; **Admin role completely missing** (user list, reported listings, interview content/categories, platform activity, suspend/delete). |
| **2. Interview Scheduling** | **Missing** | No interview types, calendar (month/week/agenda), color-coded statuses, prep checklist, questions, or feedback. |
| **3. Reminders & Notifications** | **Missing** | No 5-day follow-up rules, thank-you emails, in-app notifications, `Nodemailer`, or `node-cron`. |
| **4. Resume & Cover Letter Management** | **Missing** | No PDF uploads (`Multer`), resume versioning, default resume, application linking, cover-letter templates, or live preview/keyword builder. |
| **5. Recruiter CRM (`Contacts`)** | **Missing** | No contacts entity (recruiter name, company, email, LinkedIn), follow-up dates, or interaction timeline. |
| **6. Analytics & Reporting** | **Partially implemented** | Summary rates, status/work-mode distributions, and monthly trends work with real SQL; **missing average response time, company performance, top companies, location/category charts**. |
| **7. CSV / PDF Export** | **Missing** | No CSV export of applications and no monthly PDF report generation. |
| **8. Additional Partial Gaps** | **Partially implemented** | No Kanban drag-and-drop, priority/location/interview flags on cards, salary sort, bulk table actions, location/date-range filters, archive toggle, profile photo upload, password reset email, rate limiting, or dark mode. |
