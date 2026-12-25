# Job Track Pro

Job Track Pro is a full-stack job application tracking and analytics web application. It enables candidates to organize job leads, manage application stages across a table or Kanban board, record status change timelines, and monitor live search conversion metrics.

---

## Key Features

- **Authentication, Profile Management & Role-Based Access Control (RBAC)**: Secure user registration (locked to `candidate`), sign-in, JWT Bearer authentication, profile preferences (`target_role`, `location`, IANA `timezone` defaulting to `Asia/Kolkata`), password updates, and `active`/`suspended` account enforcement (`403 ACCOUNT_SUSPENDED`).
- **Admin Dashboard & Audit Logs (`/admin`)**: Role-protected administrative oversight (`role === 'admin'`), aggregate platform KPIs, user directory with activity counts, role promotion/demotion, account suspension/reactivation, user deletion with disk file cleanup, self-action & last-active-admin `409 CONFLICT` safeguards, and immutable `admin_audit_logs`.
- **Job Applications Pipeline**: Full CRUD for job opportunities with company, role title, status (`Saved`, `Applied`, `Interviewing`, `Offer`, `Rejected`, `Withdrawn`), work mode (`Remote`, `Hybrid`, `Onsite`), compensation range, applied date, posting URL, source, and notes.
- **Interview Management & Calendar (`/interviews`)**: Schedule interviews linked to applications across 6 types (`phone`, `video`, `technical`, `behavioral`, `hr`, `final`) and 4 statuses (`upcoming`, `completed`, `missed`, `cancelled`); browse Month, Week, and Agenda views; manage live preparation checklists, interview questions, and post-interview feedback; and view upcoming rounds directly on the Dashboard and Application Detail pages using your local `timezone` (resolving UTC midnight boundaries).
- **Resume & Cover Letter Library (`/documents`)**: Upload, version, rename, set default resume, download, and delete resumes and cover letters (`.pdf`, `.docx`, `.txt`, `.md`, max `5 MB` with extension, MIME, and magic-byte validation); inspect version history and attach/detach documents to job applications.
- **Recruiter CRM (`/contacts`, `/contacts/:id`)**: Manage recruiters and hiring contacts with relationship statuses (`active`, `waiting_reply`, `in_touch`, `cold`, `archived`), next follow-up dates, chronological interaction logs (`call`, `email`, `meeting`, `message`, `follow_up`) auto-updating `last_contacted_at`, bidirectional application linking, Dashboard **Upcoming Follow-Ups**, and automated 09:00 local-timezone follow-up reminders.
- **Automated Reminders, In-App Notifications & Candidate Emails (`/notifications`)**: Automatic 5-day `Applied` follow-up reminders, 2-hour pre-interview reminders, `completed` interview thank-you reminders, and recruiter contact follow-up reminders; custom reminders; duplicate-safe `node-cron` scheduling; topbar `NotificationBell` with unread count; and candidate-only `nodemailer` email notifications (safe local `dev_logged` mode when `SMTP_HOST` is omitted).
- **Search, Filter, Sort & Dual Views**: Full-text search across company, role, location, and notes; status and work-mode filters; multi-column sorting; pagination; and interactive Table + Kanban Board views.
- **Transactional Status History**: Automatic audit trail (`status_history`) recording every status change with timestamps and optional notes.
- **Real-Time Analytics**: User-scoped SQL aggregations for KPI summary metrics (Total Applications, Active Pipeline, Response Rate, Interview Rate, Offer Rate), status and work-mode distributions, monthly trends (3–24 months), and recent activity.
- **CSV & PDF Exports (`/api/exports/*`)**: Export user-scoped applications, interviews, and analytics reports as RFC 4180 formula-injection-safe CSVs (with CRLF line endings and leading `'=`/`+`/`-`/`@`/`\t`/`\r` neutralization) or formatted `pdfkit` PDF reports from Dashboard, Applications, Interviews, and Analytics pages with date-range, status, type, and search/company filters.
- **Strict Multi-User Isolation**: Every query and mutation is scoped by the authenticated `user_id`; unowned resources return `404 NOT_FOUND`.

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Backend Runtime** | Node.js `v24+` (native ESM, `node:sqlite`, `node:test`) |
| **API Framework** | Express `^4.21.2` |
| **Database** | SQLite via Node.js built-in `node:sqlite` (`DatabaseSync`) |
| **Validation & Security** | Zod `^3.24.1`, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `morgan`, `multer` (with magic-byte & path-traversal checks) |
| **Scheduling, Email & Exports** | `node-cron` `^3.0.3`, `nodemailer` `^6.9.16`, `pdfkit` `^0.15.0`, built-in `Intl.DateTimeFormat` timezone utilities, RFC 4180 CSV serializer |
| **Frontend Framework** | React `^18.3.1`, React Router `^6.28.0` |
| **Frontend Build & Styles** | Vite `^6.0.0`, CSS Design Tokens (`tokens.css`, `global.css`), custom SVG/CSS charts |
| **Testing** | Backend: `node:test` + `supertest`; Frontend: `vitest` + `@testing-library/react` + `jsdom` |

---

## Project Structure

```text
JOBTRACK/
├── .env.example
├── package.json                          # Root convenience scripts
├── ARCHITECTURE.md                       # System architecture, DB schema, and REST contracts
├── DESIGN_SYSTEM.md                      # UI/UX design tokens and component guidelines
├── INTEGRATION_REPORT.md                 # End-to-end integration verification report
├── QA_REPORT.md                          # Automated QA test suite report
├── scripts/
│   └── verify-integration.mjs            # Live full-stack API + build verification script
├── backend/
│   ├── package.json
│   ├── src/
│   │   ├── app.js                        # Express app factory createApp({ db })
│   │   ├── server.js                     # HTTP server bootstrap & graceful shutdown
│   │   ├── config/env.js                 # Environment variable loading & defaults
│   │   ├── db/
│   │   │   ├── connection.js             # SQLite connection, WAL mode, withTransaction
│   │   │   ├── schema.sql                # Tables, constraints, foreign keys, indexes
│   │   │   ├── migrate.js                # Idempotent migration runner
│   │   │   ├── init.js                   # CLI DB initializer
│   │   │   └── provisionAdmin.js         # Explicit local admin provisioning CLI & helper
│   │   ├── middleware/                   # auth, admin (requireAdmin), validate, upload, errorHandler
│   │   ├── utils/                        # DST-safe IANA timezone helpers, ownership/path-safety guards, formula-safe CSV helper
│   │   ├── validators/                   # Zod schemas (auth, application, interview, reminder, document, contact, admin, export)
│   │   ├── services/                     # auth, application, analytics, interview, reminder, notification, email, scheduler, document, contact, admin, export
│   │   ├── controllers/                  # HTTP request handlers
│   │   └── routes/                       # /api/auth, /api/applications, /api/analytics, /api/interviews, /api/reminders, /api/notifications, /api/documents, /api/contacts, /api/admin, /api/exports
│   └── tests/                            # auth, applications, analytics, interviews, reminders, documents, contacts, admin, exports, e2e-workflow tests
└── frontend/
    ├── package.json
    ├── vite.config.js                    # Vite dev server (/api proxy) & Vitest config
    ├── index.html
    ├── src/
    │   ├── main.jsx
    │   ├── App.jsx                       # Routes, ProtectedRoute & AdminRoute guards
    │   ├── api/client.js                 # Fetch wrapper & typed ApiError
    │   ├── context/AuthContext.jsx       # Session lifecycle
    │   ├── styles/                       # tokens.css, global.css
    │   ├── components/                   # layout, common, applications, analytics, interviews, notifications, documents, contacts
    │   └── pages/                        # Login, Register, Dashboard, Applications, Detail, Interviews, Documents, Contacts, ContactDetail, Notifications, Analytics, Profile, Admin
    └── tests/
        └── app.test.jsx                  # Frontend UI & component tests
```

---

## Prerequisites

- **Node.js `v24.0.0+`** (tested on `v24.13.1` — required for built-in `node:sqlite`)
- **npm `v10+`** (tested on `11.8.0`)

---

## Local Setup

### 1. Install Dependencies

```bash
npm run install:all
```

*(Or install individually with `npm run install:backend` and `npm run install:frontend`.)*

### 2. Configure Environment Variables

Copy `.env.example` to `backend/.env` (optional for local development since `backend/src/config/env.js` provides safe dev defaults, required for production):

```env
PORT=4000
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173
JWT_SECRET=replace-with-a-long-random-secret-at-least-32-chars
JWT_EXPIRES_IN=7d
DB_PATH=./data/jobtrack.db
VITE_API_BASE_URL=/api

# Email / SMTP (REQUIRED for real email ownership verification during registration/login)
EMAIL_ENABLED=true
SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=resend
SMTP_PASS=your-smtp-or-app-password
SMTP_FROM=Job Track Pro <no-reply@yourdomain.com>
EMAIL_VERIFICATION_OTP_EXPIRY_MINUTES=10
EMAIL_VERIFICATION_COOLDOWN_SECONDS=60
EMAIL_VERIFICATION_MAX_ATTEMPTS=5
APP_BASE_URL=http://localhost:5173

# Reminder Scheduler
REMINDER_CRON_SCHEDULE=*/1 * * * *
REMINDER_SCHEDULER_ENABLED=true

# Document Uploads
UPLOAD_DIR=./data/uploads
MAX_DOCUMENT_SIZE_MB=5
```

> **Note:** When `NODE_ENV=production`, `JWT_SECRET` must be explicitly configured or the server will refuse to start. Real email verification (`POST /api/auth/register`, `POST /api/auth/resend-verification`) requires real SMTP credentials (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) and returns `503 EMAIL_SERVICE_NOT_CONFIGURED` if unconfigured (it never fakes verification codes). For local/dev reminder emails when `SMTP_HOST` is omitted, `sendReminderEmail` falls back to `jsonTransport` (`email_status: "dev_logged"`).

### 3. Initialize the SQLite Database

```bash
npm run db:init
```

This creates `backend/data/jobtrack.db` (WAL mode, foreign keys enabled) and applies `001_initial_schema` through `007_email_verification` idempotently (upgrading existing databases non-destructively with `users.timezone = 'Asia/Kolkata'`, `users.role = 'candidate'`, `users.account_status = 'active'`, and `users.email_verified = 0` so existing accounts verify their email on next login).

### 3.1 Provision a Local Administrator (Optional)

Public `/api/auth/register` always creates `candidate` accounts. To create or promote an administrator locally:

```bash
npm run admin:provision -- --email admin@example.com --password StrongPassword123 --name "System Admin"
```

### 4. Start the Application

Open two terminals from the repository root:

**Terminal 1 — Backend API (`http://localhost:4000`):**
```bash
npm run dev:backend
```

**Terminal 2 — Frontend Dev Server (`http://localhost:5173`):**
```bash
npm run dev:frontend
```

Vite automatically proxies all `/api/*` requests to `http://localhost:4000`. Open `http://localhost:5173` in your browser.

---

## Available npm Scripts

Run from the repository root (`JOBTRACK/`):

| Script | Description |
|---|---|
| `npm run install:all` | Install dependencies in both `backend/` and `frontend/` |
| `npm run db:init` | Initialize/migrate the SQLite database (`backend/data/jobtrack.db`) |
| `npm run admin:provision -- --email ... --password ...` | Provision a new admin or promote an existing user to `admin` locally |
| `npm run dev:backend` | Start Express API in watch mode on port `4000` |
| `npm run dev:frontend` | Start Vite React dev server on port `5173` |
| `npm run start:backend` | Start Express API in standard mode |
| `npm run build:frontend` | Build production frontend bundle to `frontend/dist/` |
| `npm run test:backend` | Run backend unit, API integration, and E2E tests (`node --test`) |
| `npm run test:frontend` | Run frontend Vitest + React Testing Library tests |
| `npm run verify:integration` | Run live full-stack API + build verification script |

---

## REST API Summary

All endpoints are rooted at `/api`. Protected routes require `Authorization: Bearer <token>`.

### Health
- `GET /api/health` — Returns `{ status, database, timestamp }`

### Auth & Profile (`/api/auth`)
- `POST /api/auth/register` — Register a new user (`201`)
- `POST /api/auth/login` — Authenticate and receive JWT (`200`)
- `POST /api/auth/logout` — Acknowledge logout (`200`, auth required)
- `GET /api/auth/me` — Get current user profile (`200`, auth required)
- `PATCH /api/auth/profile` — Update `name`, `target_role`, `location` (`200`, auth required)
- `PATCH /api/auth/password` — Change password after verifying current password (`200`, auth required)

### Job Applications (`/api/applications`, auth required)
- `GET /api/applications` — List with `search`, `status`, `work_mode`, `sort_by`, `sort_order`, `page`, `limit`
- `POST /api/applications` — Create application + initial `status_history` row (`201`)
- `GET /api/applications/:id` — Get single application + newest-first `history` (`200`)
- `PATCH /api/applications/:id` — Update application fields (records history if status changed) (`200`)
- `PATCH /api/applications/:id/status` — Transition status with optional `note` (`200`)
- `DELETE /api/applications/:id` — Delete application and cascade history (`200`)
- `GET /api/applications/:id/history` — Get status history timeline (`200`)
- `GET /api/applications/:id/documents` — List documents linked to an application (`200`)
- `POST /api/applications/:id/documents` — Attach an owned document (`{ document_id }`) (`201`)
- `DELETE /api/applications/:id/documents/:documentId` — Detach a document from an application (`200`)
- `GET /api/applications/:id/contacts` — List recruiter contacts linked to an application (`200`)
- `POST /api/applications/:id/contacts` — Attach an owned recruiter contact (`{ contact_id }`) (`201`)
- `DELETE /api/applications/:id/contacts/:contactId` — Detach a recruiter contact from an application (`200`)

### Recruiter CRM (`/api/contacts`, auth required)
- `GET /api/contacts` — List recruiter contacts (`search`, `status`, `upcoming_follow_up`, `company`) with interaction & linked app counts (`200`)
- `GET /api/contacts/upcoming?limit=5` — Upcoming follow-ups in user timezone (`1..20`, soonest first) (`200`)
- `POST /api/contacts` — Create recruiter contact + optional `application_ids` + automatic 09:00 follow-up reminder (`201`)
- `GET /api/contacts/:id` — Get contact profile, interaction history, and linked applications (`200`)
- `PATCH /api/contacts/:id` — Update contact fields/status/follow-up date/linked applications (`200`)
- `DELETE /api/contacts/:id` — Delete contact, interactions, and reminders while leaving linked applications intact (`200`)
- `POST /api/contacts/:id/interactions` — Log interaction (`call|email|meeting|message|follow_up`), auto-updating `last_contacted_at` (`201`)
- `DELETE /api/contacts/:id/interactions/:interactionId` — Delete an interaction entry (`200`)

### Documents (`/api/documents`, auth required)
- `GET /api/documents` — List documents (`document_type`, `search`, `is_default`) with version & link counts (`200`)
- `POST /api/documents` — Upload `.pdf`/`.docx`/`.txt`/`.md` (`multipart/form-data`, max `5 MB`) (`201`)
- `GET /api/documents/:id` — Get document details, full version history, and linked applications (`200`)
- `PATCH /api/documents/:id` — Rename document or toggle `is_default` resume (`200`)
- `POST /api/documents/:id/default` — Atomically set resume as user's default (`200`)
- `POST /api/documents/:id/versions` — Upload a new document version preserving existing application links (`201`)
- `GET /api/documents/:id/download?version=N` — Authenticated file download (`attachment` + `X-Content-Type-Options: nosniff`) (`200`)
- `DELETE /api/documents/:id` — Delete document, versions, and disk files while keeping linked applications intact (`200`)

### Interviews (`/api/interviews`, auth required)
- `GET /api/interviews` — List interviews with `status`, `interview_type`, `application_id`, `from_date`, `to_date`, `search`
- `GET /api/interviews/upcoming?limit=5` — Upcoming scheduled interviews (`1..20`, soonest first)
- `POST /api/interviews` — Schedule an interview linked to an owned application (`201`)
- `GET /api/interviews/:id` — Get single interview with parsed `prep_checklist` (`200`)
- `PATCH /api/interviews/:id` — Partial update (status, checklist items, questions, feedback, date/time) (`200`)
- `DELETE /api/interviews/:id` — Delete interview (`200`)

### Reminders & Notifications (`/api/reminders`, `/api/notifications`, auth required)
- `GET /api/reminders` — List reminders (`status`, `reminder_type`, `application_id`, `interview_id`)
- `POST /api/reminders` — Create custom reminder (`due_at` or `due_date` + `due_time` in user timezone) (`201`)
- `PATCH /api/reminders/:id` — Update reminder title, message, due time, or status (`200`)
- `DELETE /api/reminders/:id` — Delete reminder (`200`)
- `GET /api/notifications` — List notifications (`unread_only`, `limit`) + `unreadCount` (`200`)
- `GET /api/notifications/unread-count` — Get `{ unreadCount }` (`200`)
- `PATCH /api/notifications/:id/read` — Mark notification read (`200`)
- `POST /api/notifications/read-all` — Mark all notifications read (`200`)

### Analytics (`/api/analytics`, auth required)
- `GET /api/analytics/summary` — Counts, active pipeline, and response/interview/offer rates (`200`)
- `GET /api/analytics/distribution` — Breakdown across all 6 statuses and 3 work modes (`200`)
- `GET /api/analytics/trends?months=6` — Monthly volume/interviews/offers (`1..24` months) + 10 recent transitions (`200`)

### CSV & PDF Exports (`/api/exports`, auth required)
All export endpoints enforce `WHERE user_id = req.user.id`, emit `X-Content-Type-Options: nosniff` + `Content-Disposition: attachment`, neutralize spreadsheet formulas (`=`, `+`, `-`, `@`, `\t`, `\r` prefixes), and validate `from_date <= to_date` (`400 VALIDATION_ERROR`):
- `GET /api/exports/applications.csv` — Filtered applications CSV (`from_date`, `to_date`, `status`, `company`, `search`) (`200`)
- `GET /api/exports/applications.pdf` — Filtered Job Applications executive PDF report (`200`)
- `GET /api/exports/interviews.csv` — Filtered interviews & prep checklist CSV (`from_date`, `to_date`, `status`, `interview_type`, `company`, `search`) (`200`)
- `GET /api/exports/interviews.pdf` — Filtered Interview Schedule & Prep PDF report (`200`)
- `GET /api/exports/analytics.csv?months=6` — Multi-section Analytics KPI, distribution & monthly trends CSV (`1..24` months) (`200`)
- `GET /api/exports/analytics.pdf?months=6` — Executive Analytics PDF report (`1..24` months) (`200`)

### Admin RBAC (`/api/admin`, requires `role === 'admin'`)
- `GET /api/admin/stats` — Privacy-safe aggregate user, application, interview, document, contact, and reminder counts (`200`)
- `GET /api/admin/users` — Paginated user directory (`search`, `role`, `account_status`, `page`, `limit`) with activity counts (`200`)
- `PATCH /api/admin/users/:id/status` — Suspend or activate a user (`active|suspended`) with self/last-admin `409` protection (`200`)
- `PATCH /api/admin/users/:id/role` — Promote or demote a user (`candidate|admin`) with self/last-admin `409` protection (`200`)
- `DELETE /api/admin/users/:id` — Delete user, cascade DB data, remove uploaded files on disk, and record `DELETE_USER` audit log (`200`)
- `GET /api/admin/audit-logs` — Paginated administrative audit log (`action`, `page`, `limit`) (`200`)

---

## Step-by-Step Demonstration Guide

1. **Start the Stack**: Run `npm run db:init`, then start `npm run dev:backend` and `npm run dev:frontend`.
2. **Create an Account**: Navigate to `http://localhost:5173/register`, create an account (e.g., `Alex Rivera`, target role `Full-Stack Engineer`), and observe that the Dashboard initializes cleanly with zeroed metrics and empty states (no fake/seeded data).
3. **Add Job Applications**:
   - Click **+ Add Application** from the Dashboard or **Applications** page.
   - Add a `Saved` role (e.g., *Northwind Labs — Frontend Engineer*, `Remote`, `$130,000–$155,000`) and an `Applied` role (e.g., *Acme Corp — Platform Engineer*, `Hybrid`).
4. **Track Status Transitions & Timeline**:
   - On the **Applications** page, toggle between **Table** and **Board** views.
   - Use the inline status dropdown to move *Northwind Labs* from `Saved` to `Applied`, then click into its detail page (`/applications/:id`) and transition it to `Interviewing` with a note.
   - Verify the chronological **Status History** timeline updates immediately and `applied_date` auto-populates when leaving `Saved`.
5. **Schedule & Prepare for Interviews**:
   - From the application detail page (`/applications/:id`) or the **Interviews** page (`/interviews`), click **+ Schedule Interview**.
   - Select an interview type (e.g., `Technical`), date/time, meeting link, interviewer name, prep checklist items, and questions to ask.
   - Switch between **Month**, **Week**, and **Agenda** calendar views, check off prep items live, record feedback, and verify **Upcoming Interviews** updates on the **Dashboard**.
6. **Manage Reminders, Notifications & Timezone**:
   - Visit **Notifications** (`/notifications`) to view automated 5-day `Applied` follow-up reminders, 2-hour pre-interview reminders, and `completed` interview thank-you reminders, or create a custom reminder in your local timezone.
   - Click the topbar **NotificationBell** (`🔔`) to preview unread notifications, mark individual items read, or click **Mark all read**.
   - In **Profile** (`/profile`), update your **Timezone** (default `Asia/Kolkata`) to adjust local upcoming interview cutoffs and reminder schedules.
7. **Upload & Link Resumes / Cover Letters**:
   - Visit **Documents** (`/documents`) and upload a `.pdf`/`.docx` resume (setting it as your **Default Resume**) and a `.txt`/`.md` cover letter.
   - Open **Versions**, upload a `v2` revision, download `v1` or `v2`, and verify **Default Resume** appears on **Profile** and **Dashboard**.
   - Link documents when creating/editing an application or directly in the **Linked Documents** section of `/applications/:id`.
8. **Manage Recruiter Contacts & Interactions**:
   - Visit **Contacts** (`/contacts`), add a recruiter contact with a `next_follow_up_date` and linked job applications, and verify it appears under **Upcoming Follow-Ups** on **Dashboard** and schedules a 09:00 local-timezone `follow_up` reminder under **Notifications**.
   - Open `/contacts/:id`, log an outreach interaction (updating `last_contacted_at`), or attach/detach the recruiter directly in the **Recruiter Contacts** section of `/applications/:id`.
9. **Inspect Live Analytics**:
   - Visit **Dashboard** and **Analytics** (`/analytics`).
   - Switch the **Trend Window** (`3`, `6`, `12`, `24` months) and verify KPI cards, donut distribution, work-mode bars, and monthly trend bars reflect your exact database records.
10. **Verify User Isolation & Profile Settings**:
   - Update your target role or password in **Profile** (`/profile`).
   - Sign out and register a second user in another session—confirm the second user sees a clean empty pipeline and cannot access the first user's records.
11. **Export CSV & PDF Reports**:
   - On **Applications** (`/applications`) and **Interviews** (`/interviews`), optionally enter **From** / **To** dates alongside status/type/search filters and click **Export CSV** or **Export PDF**.
   - On **Analytics** (`/analytics`), select a **Trend Window** (`3`, `6`, `12`, or `24` months) and click **Export CSV** or **Export PDF**; or use **Export Report PDF** / **Export Apps CSV** directly from the **Dashboard**.
12. **Explore Admin Dashboard & RBAC**:
   - Provision a local administrator via `npm run admin:provision -- --email admin@example.com --password StrongPassword123 --name "System Admin"`.
   - Sign in as the administrator, open **Admin** (`/admin`), inspect platform metrics and user activity counts, suspend/reactivate or promote/demote a candidate, and review the **Administrative Audit History** table.
