# Job Track Pro — System Architecture

## 1. Workspace & Environment Verification

Inspected `c:\Users\Shreya\OneDrive\Desktop\JOBTRACK`:
- **Initial Repository State**: Empty greenfield directory (no pre-existing source files, `package.json`, or `.git`).
- **Verified Installed Runtimes (Windows)**:
  - Node.js `v24.13.1`
  - npm `11.8.0`
  - Python `3.13.14`
  - git `2.51.0.windows.2`
- **SQLite Verification**: Verified `node:sqlite` (`DatabaseSync`, `StatementSync`) executes `CREATE TABLE`, parameterized `INSERT`, and `SELECT` natively inside Node `v24.13.1` on Windows with zero native C++ build tool dependencies (`node-gyp` / Visual Studio Build Tools not required).

---

## 2. Technology Stack

| Layer | Technology | Rationale |
|---|---|---|
| **Backend Runtime** | Node.js `v24.13.1` (ESM `"type": "module"`) | Native ESM, built-in `node:sqlite` & `node:test`, reliable on Windows |
| **API Framework** | Express `^4.21.2` | Mature, minimal, predictable REST routing and middleware composition |
| **Validation** | Zod `^3.24.1` | Declarative schema validation with structured field-level error reporting |
| **Database** | SQLite via `node:sqlite` (`DatabaseSync`) | Zero native compilation failures on Windows; ACID transactions & foreign keys |
| **Authentication** | `bcryptjs` (`^2.4.3`) + `jsonwebtoken` (`^9.0.2`) | Pure-JS password hashing and stateless Bearer JWT auth |
| **Security & Middleware** | `helmet`, `cors`, `dotenv`, `morgan` | Security headers, strict CORS origin, env loading, HTTP request logging |
| **Frontend Framework** | React `^18.3.1` + React Router `^6.28.0` | Stable SPA routing and broad ecosystem compatibility |
| **Frontend Build** | Vite `^6.0.0` + `@vitejs/plugin-react` | Fast Windows dev server, `/api` proxy, clean production bundle |
| **Styling & Charts** | CSS Design Tokens (`tokens.css` / `global.css`) + Custom SVG/CSS Analytics Components | Zero CSS framework build conflicts; strict separation between Designer tokens, Analytics visualizations, and Frontend pages |
| **Testing** | Backend: `node:test` + `supertest`; Frontend: `vitest` + `@testing-library/react` + `jsdom` | Native + lightweight test runners with real DB/HTTP verification |

---

## 3. Repository Structure & Module Boundaries

```text
JOBTRACK/
├── .env.example
├── .gitignore
├── package.json                                  # Root convenience scripts (no overlapping deps)
├── ARCHITECTURE.md                               # System design, DB schema, REST contracts, security rules
├── AGENT_TASKS.md                                # Exclusive file ownership matrix for all 10 agents
├── PROJECT_STATUS.md                             # Wave tracker & dependency status
├── DESIGN_SYSTEM.md                              # UI/UX design spec (Agent 2)
├── INTEGRATION_REPORT.md                         # End-to-end integration verification report (Agent 9)
├── QA_REPORT.md                                  # QA test results report (Agent 10)
├── README.md                                     # Setup, usage, and demo guide (Agent 10)
├── scripts/
│   └── verify-integration.mjs                    # Live full-stack integration verifier (Agent 9)
├── backend/
│   ├── package.json                              # Backend dependencies & scripts (Agent 4)
│   ├── data/                                     # Runtime SQLite DB location (gitignored)
│   ├── src/
│   │   ├── server.js                             # Entry point & graceful shutdown (Agent 4)
│   │   ├── app.js                                # Express app factory createApp({ db }) (Agent 4)
│   │   ├── config/
│   │   │   └── env.js                            # Environment config & defaults (Agent 4)
│   │   ├── db/
│   │   │   ├── connection.js                     # getDb, closeDb, withTransaction (Agent 5)
│   │   │   ├── schema.sql                        # SQLite DDL, constraints, indexes (Agent 5)
│   │   │   ├── migrate.js                        # runMigrations, initDatabase (Agent 5)
│   │   │   └── init.js                           # CLI DB initializer (Agent 5)
│   │   ├── middleware/
│   │   │   ├── auth.js                           # requireAuth JWT middleware (Agent 6)
│   │   │   ├── validate.js                       # validateBody, validateQuery, validateParams (Agent 4)
│   │   │   └── errorHandler.js                   # AppError, notFoundHandler, errorHandler (Agent 4)
│   │   ├── validators/
│   │   │   ├── authSchemas.js                    # Zod schemas for auth/profile (Agent 6)
│   │   │   └── applicationSchemas.js             # Zod schemas for job applications (Agent 7)
│   │   ├── services/
│   │   │   ├── authService.js                    # User auth & profile persistence (Agent 6)
│   │   │   ├── applicationService.js             # Job application CRUD & status history (Agent 7)
│   │   │   └── analyticsService.js               # Real SQL aggregations for user analytics (Agent 8)
│   │   ├── controllers/
│   │   │   ├── authController.js                 # Auth HTTP handlers (Agent 6)
│   │   │   ├── applicationController.js          # Application HTTP handlers (Agent 7)
│   │   │   └── analyticsController.js            # Analytics HTTP handlers (Agent 8)
│   │   └── routes/
│   │       ├── authRoutes.js                     # /api/auth router (Agent 6)
│   │       ├── applicationRoutes.js              # /api/applications router (Agent 7)
│   │       └── analyticsRoutes.js                # /api/analytics router (Agent 8)
│   └── tests/
│       ├── auth.test.js                          # Auth & profile API tests (Agent 10)
│       ├── applications.test.js                  # CRUD, status history & isolation tests (Agent 10)
│       ├── analytics.test.js                     # Analytics aggregation tests (Agent 10)
│       └── e2e-workflow.test.js                  # Multi-user full workflow test (Agent 10)
└── frontend/
    ├── package.json                              # Frontend dependencies & scripts (Agent 3)
    ├── vite.config.js                            # Vite config + /api proxy (Agent 3)
    ├── index.html                                # Document root (Agent 3)
    ├── src/
    │   ├── main.jsx                              # App bootstrap + stylesheet imports (Agent 3)
    │   ├── App.jsx                               # Routes & auth guard (Agent 3)
    │   ├── styles/
    │   │   ├── tokens.css                        # Design tokens (Agent 2)
    │   │   └── global.css                        # Base styles, layout & component primitives (Agent 2)
    │   ├── api/
    │   │   └── client.js                         # Fetch API client + auth header handling (Agent 3)
    │   ├── context/
    │   │   └── AuthContext.jsx                   # Auth state & token lifecycle (Agent 3)
    │   ├── components/
    │   │   ├── layout/
    │   │   │   └── AppLayout.jsx                 # Sidebar/header navigation shell (Agent 3)
    │   │   ├── common/
    │   │   │   ├── StatusBadge.jsx               # Status pill component (Agent 3)
    │   │   │   ├── Modal.jsx                     # Accessible modal dialog (Agent 3)
    │   │   │   └── EmptyState.jsx                # Loading/empty/error states (Agent 3)
    │   │   ├── applications/
    │   │   │   ├── ApplicationForm.jsx           # Add/edit application form (Agent 3)
    │   │   │   ├── ApplicationTable.jsx          # Filterable/sortable applications table (Agent 3)
    │   │   │   └── ApplicationBoard.jsx          # Kanban-style status board view (Agent 3)
    │   │   └── analytics/
    │   │       ├── AnalyticsMetricsGrid.jsx      # KPI summary cards (Agent 8)
    │   │       ├── StatusDistributionChart.jsx   # Status & work-mode charts (Agent 8)
    │   │       └── ApplicationTrendsChart.jsx    # Monthly trends & activity chart (Agent 8)
    │   └── pages/
    │       ├── LoginPage.jsx                     # Login screen (Agent 3)
    │       ├── RegisterPage.jsx                  # Registration screen (Agent 3)
    │       ├── DashboardPage.jsx                 # Overview dashboard (Agent 3)
    │       ├── ApplicationsPage.jsx              # Applications list/board + filters (Agent 3)
    │       ├── ApplicationDetailPage.jsx         # Single application detail, edit, history (Agent 3)
    │       ├── AnalyticsPage.jsx                 # Full analytics view (Agent 3)
    │       └── ProfilePage.jsx                   # User profile & password management (Agent 3)
    └── tests/
        └── app.test.jsx                          # Frontend component/UI tests (Agent 10)
```

---

## 4. Database Schema & Module Interface (`backend/src/db/`)

### 4.1 Valid Application Statuses & Work Modes
- **Valid `status` values** (exact case-sensitive strings):
  - `Saved`
  - `Applied`
  - `Interviewing`
  - `Offer`
  - `Rejected`
  - `Withdrawn`
- **Valid `work_mode` values**:
  - `Remote`
  - `Hybrid`
  - `Onsite`

### 4.2 Tables, Constraints & Indexes (`schema.sql`)

1. **`schema_migrations`**
   - `version TEXT PRIMARY KEY`
   - `applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`

2. **`users`**
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `name TEXT NOT NULL`
   - `email TEXT NOT NULL UNIQUE COLLATE NOCASE`
   - `password_hash TEXT NOT NULL`
   - `target_role TEXT NOT NULL DEFAULT ''`
   - `location TEXT NOT NULL DEFAULT ''`
   - `created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`
   - `updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`

3. **`job_applications`**
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `company TEXT NOT NULL`
   - `role_title TEXT NOT NULL`
   - `status TEXT NOT NULL DEFAULT 'Saved' CHECK (status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn'))`
   - `applied_date TEXT` (`YYYY-MM-DD` or `NULL` when `Saved`)
   - `job_url TEXT NOT NULL DEFAULT ''`
   - `location TEXT NOT NULL DEFAULT ''`
   - `work_mode TEXT NOT NULL DEFAULT 'Remote' CHECK (work_mode IN ('Remote', 'Hybrid', 'Onsite'))`
   - `salary_min INTEGER CHECK (salary_min IS NULL OR salary_min >= 0)`
   - `salary_max INTEGER CHECK (salary_max IS NULL OR salary_max >= 0)`
   - `source TEXT NOT NULL DEFAULT ''`
   - `notes TEXT NOT NULL DEFAULT ''`
   - `created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`
   - `updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`
   - Table check: `CHECK (salary_min IS NULL OR salary_max IS NULL OR salary_max >= salary_min)`

4. **`status_history`**
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE`
   - `user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `from_status TEXT CHECK (from_status IS NULL OR from_status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn'))`
   - `to_status TEXT NOT NULL CHECK (to_status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn'))`
   - `note TEXT NOT NULL DEFAULT ''`
   - `changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`

5. **Indexes**
   - `idx_users_email` on `users(email)`
   - `idx_applications_user_id` on `job_applications(user_id)`
   - `idx_applications_user_status` on `job_applications(user_id, status)`
   - `idx_applications_user_applied_date` on `job_applications(user_id, applied_date)`
   - `idx_status_history_app_id` on `status_history(application_id, changed_at DESC)`
   - `idx_status_history_user_id` on `status_history(user_id)`

### 4.3 Exported Database Helpers
- `backend/src/db/connection.js`:
  - `export function getDb(dbPath)` — opens/reuses `DatabaseSync`, ensures parent directory exists for non-`:memory:` paths, enables `PRAGMA foreign_keys = ON;`, and sets `PRAGMA journal_mode = WAL;` for file DBs.
  - `export function closeDb()` — closes active DB instance if open.
  - `export function withTransaction(db, fn)` — wraps `fn(db)` inside `BEGIN` / `COMMIT` with `ROLLBACK` on error.
- `backend/src/db/migrate.js`:
  - `export function runMigrations(db)` — idempotently runs `schema.sql` and records `'001_initial_schema'` in `schema_migrations`.
  - `export function initDatabase(dbPath)` — calls `getDb(dbPath)` + `runMigrations(db)` and returns `db`.

> **Note on `node:sqlite` row objects**: `DatabaseSync` returns `[Object: null prototype]` rows. Services should return clean plain objects (e.g., `{ ...row }` or explicit field mapping) and NEVER attach `password_hash` to user objects returned to callers.

---

## 5. Backend Exports & Middleware Contracts (`backend/src/`)

- `config/env.js`:
  - `export const env = { port, nodeEnv, jwtSecret, jwtExpiresIn, dbPath, corsOrigin }`.
  - In `production`, throw on startup if `JWT_SECRET` is missing. In `development`/`test`, allow a documented dev/test fallback if `JWT_SECRET` is unset so fresh setups never fail unexpectedly.
- `middleware/errorHandler.js`:
  - `export class AppError extends Error` (`constructor(statusCode, code, message, details = [])`)
  - `export function notFoundHandler(req, res, next)`
  - `export function errorHandler(err, req, res, next)`
- `middleware/validate.js`:
  - `export function validateBody(schema)`
  - `export function validateQuery(schema)`
  - `export function validateParams(schema)`
  - Populates `req.body` / `req.validatedQuery` / `req.validatedParams` (do not mutate read-only Express 5 getters if upgraded; store parsed query/params safely and support reading them).
- `middleware/auth.js`:
  - `export function requireAuth(req, res, next)` — parses `Authorization: Bearer <token>`, verifies JWT, loads user by `id` from DB (ensuring user still exists), sets `req.user = { id, name, email, target_role, location, created_at, updated_at }`, or passes `401 UNAUTHORIZED` `AppError` to `next`.
- `app.js`:
  - `export function createApp({ db } = {})` — attaches `helmet()`, `cors({ origin: env.corsOrigin, credentials: true })`, `express.json({ limit: '1mb' })`, attaches `app.locals.db = db || getDb()`, mounts:
    - `GET /api/health`
    - `/api/auth` -> `authRoutes`
    - `/api/applications` -> `applicationRoutes`
    - `/api/analytics` -> `analyticsRoutes`
    - `notFoundHandler`, `errorHandler`

### 5.1 Standard Error Response Format
Every 4xx/5xx error response MUST conform strictly to:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      { "field": "email", "message": "Invalid email address" }
    ]
  }
}
```
Standard HTTP status + `error.code` pairs:
- `400` -> `VALIDATION_ERROR`
- `401` -> `UNAUTHORIZED`
- `403` -> `FORBIDDEN`
- `404` -> `NOT_FOUND`
- `409` -> `CONFLICT`
- `500` -> `INTERNAL_ERROR`

---

## 6. Complete REST API Contracts

Base URL: `/api` (Vite proxies `/api` to `http://localhost:4000` in development).

### 6.1 Health Check
- **`GET /api/health`** (Public)
  - Response `200`:
    ```json
    {
      "status": "ok",
      "database": "connected",
      "timestamp": "2026-12-21T19:00:00.000Z"
    }
    ```

### 6.2 Authentication & Profile (`/api/auth`)

1. **`POST /api/auth/register`** (Public)
   - Request JSON:
     ```json
     {
       "name": "Alex Rivera",
       "email": "alex@example.com",
       "password": "StrongPassword123",
       "target_role": "Full-Stack Engineer",
       "location": "Seattle, WA"
     }
     ```
     - Validation: `name` (trimmed, 2..100 chars), `email` (valid email, lowercased), `password` (8..128 chars), `target_role` (optional, max 120), `location` (optional, max 120).
   - Response `201`:
     ```json
     {
       "user": {
         "id": 1,
         "name": "Alex Rivera",
         "email": "alex@example.com",
         "target_role": "Full-Stack Engineer",
         "location": "Seattle, WA",
         "created_at": "2026-12-21T19:00:00.000Z",
         "updated_at": "2026-12-21T19:00:00.000Z"
       },
       "token": "<jwt>"
     }
     ```
   - Errors: `400 VALIDATION_ERROR`, `409 CONFLICT` (email already registered).

2. **`POST /api/auth/login`** (Public)
   - Request JSON: `{ "email": "alex@example.com", "password": "StrongPassword123" }`
   - Response `200`: Same `{ user, token }` shape as register.
   - Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED` (`"Invalid email or password"`).

3. **`POST /api/auth/logout`** (Auth Required)
   - Response `200`: `{ "message": "Logged out successfully" }`

4. **`GET /api/auth/me`** (Auth Required)
   - Response `200`: `{ "user": { "id": 1, "name": "...", "email": "...", "target_role": "...", "location": "...", "created_at": "...", "updated_at": "..." } }`
   - Errors: `401 UNAUTHORIZED`

5. **`PATCH /api/auth/profile`** (Auth Required)
   - Request JSON (at least one field required):
     `{ "name"?: string, "target_role"?: string, "location"?: string }`
   - Response `200`: `{ "user": { ... } }`
   - Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`

6. **`PATCH /api/auth/password`** (Auth Required)
   - Request JSON: `{ "current_password": string, "new_password": string (8..128) }`
   - Response `200`: `{ "message": "Password updated successfully" }`
   - Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED` (wrong `current_password` or missing token)

### 6.3 Job Applications (`/api/applications`) — All Require Auth

Every query MUST include `WHERE user_id = ?` using `req.user.id`. Accessing or mutating another user's application ID MUST return `404 NOT_FOUND` (without leaking existence).

1. **`GET /api/applications`**
   - Query Params:
     - `search`: optional string (case-insensitive `LIKE` match on `company`, `role_title`, `location`, `notes`)
     - `status`: optional enum (`Saved|Applied|Interviewing|Offer|Rejected|Withdrawn`)
     - `work_mode`: optional enum (`Remote|Hybrid|Onsite`)
     - `sort_by`: optional enum (`applied_date|created_at|updated_at|company|status`, default `updated_at`)
     - `sort_order`: optional enum (`asc|desc`, default `desc`)
     - `page`: integer >= 1 (default `1`)
     - `limit`: integer 1..100 (default `20`)
   - Response `200`:
     ```json
     {
       "applications": [
         {
           "id": 1,
           "user_id": 1,
           "company": "Acme Corp",
           "role_title": "Software Engineer",
           "status": "Interviewing",
           "applied_date": "2026-12-10",
           "job_url": "https://acme.example/jobs/1",
           "location": "Remote",
           "work_mode": "Remote",
           "salary_min": 130000,
           "salary_max": 160000,
           "source": "LinkedIn",
           "notes": "Completed recruiter screen.",
           "created_at": "2026-12-10T12:00:00.000Z",
           "updated_at": "2026-12-15T15:30:00.000Z"
         }
       ],
       "pagination": {
         "page": 1,
         "limit": 20,
         "total": 1,
         "totalPages": 1
       }
     }
     ```

2. **`POST /api/applications`**
   - Request JSON:
     - Required: `company` (1..150), `role_title` (1..150)
     - Optional: `status` (default `'Saved'`), `applied_date` (`YYYY-MM-DD` or `null`; if `status !== 'Saved'` and `applied_date` omitted, server defaults to today's UTC `YYYY-MM-DD`), `job_url` (valid URL or empty string `""`), `location` (max 120), `work_mode` (default `'Remote'`), `salary_min` (int >= 0 or `null`), `salary_max` (int >= 0 or `null`, must be >= `salary_min` when both present), `source` (max 80), `notes` (max 5000).
   - Side effect (transactional): Inserts `job_applications` row AND initial `status_history` row (`from_status: null`, `to_status: application.status`, `note: 'Application created'`).
   - Response `201`: `{ "application": { ... } }`

3. **`GET /api/applications/:id`**
   - Response `200`: `{ "application": { ... }, "history": [ { "id", "application_id", "user_id", "from_status", "to_status", "note", "changed_at" } ] }` (history ordered newest first).
   - Errors: `400 VALIDATION_ERROR` (non-positive int ID), `404 NOT_FOUND`.

4. **`PATCH /api/applications/:id`**
   - Request JSON: Any subset of writable application fields.
   - Side effect (transactional): If `status` changes from previous status, appends a `status_history` row (`from_status: oldStatus`, `to_status: newStatus`, `note: req.body.status_note || 'Status updated'`). Updates `updated_at`.
   - Response `200`: `{ "application": { ... } }`

5. **`PATCH /api/applications/:id/status`**
   - Request JSON: `{ "status": "Interviewing", "note"?: "Technical round scheduled" }`
   - Side effect (transactional): Updates `status` (and sets `applied_date` to today if moving out of `Saved` while `applied_date` is null) + `updated_at`, and inserts `status_history` row. If status is unchanged, still allows updating or rejects/no-ops cleanly (let's record history only when status actually changed, or return `{ application, historyEntry: null }` if unchanged; recording when changed keeps timelines clean).
   - Response `200`: `{ "application": { ... }, "historyEntry": { ... } | null }`

6. **`DELETE /api/applications/:id`**
   - Deletes application scoped by `id` AND `user_id` (`status_history` cascades).
   - Response `200`: `{ "message": "Application deleted", "id": 1 }`

7. **`GET /api/applications/:id/history`**
   - Verifies application belongs to `req.user.id` (else `404 NOT_FOUND`).
   - Response `200`: `{ "history": [ ... ] }`

### 6.4 Analytics (`/api/analytics`) — All Require Auth

All analytics are computed dynamically from real SQL queries scoped by `WHERE user_id = ?` (`req.user.id`). Zero mock or fallback numbers.

1. **`GET /api/analytics/summary`**
   - Definitions:
     - `totalApplications`: total rows in `job_applications` for user.
     - `savedCount`, `appliedCount`, `interviewingCount`, `offerCount`, `rejectedCount`, `withdrawnCount`: exact counts per status.
     - `activeCount`: `appliedCount + interviewingCount`.
     - `submittedCount` (internal denominator): `totalApplications - savedCount` (applications actually submitted beyond `Saved`).
     - `respondedCount` (internal numerator): applications where `status IN ('Interviewing', 'Offer', 'Rejected')` OR that have reached `Interviewing`/`Offer`/`Rejected` in `status_history`.
     - `responseRate`: `submittedCount === 0 ? 0 : Number(((respondedCount / submittedCount) * 100).toFixed(1))`
     - `interviewRate`: `submittedCount === 0 ? 0 : Number(((interviewOrOfferReachedCount / submittedCount) * 100).toFixed(1))` (where `interviewOrOfferReachedCount` counts applications currently in `Interviewing`/`Offer` or with `status_history.to_status IN ('Interviewing', 'Offer')`).
     - `offerRate`: `submittedCount === 0 ? 0 : Number(((offerCount / submittedCount) * 100).toFixed(1))`
   - Response `200`:
     ```json
     {
       "summary": {
         "totalApplications": 12,
         "savedCount": 2,
         "activeCount": 6,
         "appliedCount": 3,
         "interviewingCount": 3,
         "offerCount": 1,
         "rejectedCount": 2,
         "withdrawnCount": 1,
         "responseRate": 60.0,
         "interviewRate": 40.0,
         "offerRate": 10.0
       }
     }
     ```

2. **`GET /api/analytics/distribution`**
   - Response `200`:
     ```json
     {
       "distribution": [
         { "status": "Saved", "count": 2, "percentage": 16.7 },
         { "status": "Applied", "count": 3, "percentage": 25.0 },
         { "status": "Interviewing", "count": 3, "percentage": 25.0 },
         { "status": "Offer", "count": 1, "percentage": 8.3 },
         { "status": "Rejected", "count": 2, "percentage": 16.7 },
         { "status": "Withdrawn", "count": 1, "percentage": 8.3 }
       ],
       "workModes": [
         { "work_mode": "Remote", "count": 7 },
         { "work_mode": "Hybrid", "count": 4 },
         { "work_mode": "Onsite", "count": 1 }
       ]
     }
     ```

3. **`GET /api/analytics/trends`**
   - Query Params: `months` (integer 1..24, default `6`).
   - Computes monthly buckets over the requested window (using `COALESCE(applied_date, substr(created_at, 1, 10))` grouped by `YYYY-MM`) plus `status_history` transitions into `Interviewing` and `Offer` per month, and returns the 10 most recent status transitions in `recentActivity`.
   - Response `200`:
     ```json
     {
       "trends": [
         { "period": "2026-11", "applications": 4, "interviews": 2, "offers": 0 },
         { "period": "2026-12", "applications": 8, "interviews": 3, "offers": 1 }
       ],
       "recentActivity": [
         {
           "id": 15,
           "application_id": 4,
           "company": "Acme Corp",
           "role_title": "Software Engineer",
           "from_status": "Applied",
           "to_status": "Interviewing",
           "note": "Technical screen invited",
           "changed_at": "2026-12-15T15:30:00.000Z"
         }
       ]
     }
     ```

---

## 7. Frontend Integration Contracts

### 7.1 Design Tokens & CSS Classes (`frontend/src/styles/`)
Agent 2 (`designer`) defines:
- `tokens.css`: Color palette (`--bg-app`, `--bg-surface`, `--bg-surface-muted`, `--text-primary`, `--text-secondary`, `--text-muted`, `--border-subtle`, `--border-strong`, `--color-primary`, `--color-primary-hover`, `--color-danger`, `--color-success`, `--color-warning`, `--status-saved-bg`, `--status-saved-fg`, `--status-applied-bg`, `--status-applied-fg`, `--status-interviewing-bg`, `--status-interviewing-fg`, `--status-offer-bg`, `--status-offer-fg`, `--status-rejected-bg`, `--status-rejected-fg`, `--status-withdrawn-bg`, `--status-withdrawn-fg`, `--chart-1`..`--chart-6`), typography (`--font-sans`, `--font-mono`), spacing (`--space-1`..`--space-12`), radii (`--radius-sm`, `--radius-md`, `--radius-lg`), shadows (`--shadow-sm`, `--shadow-md`).
- `global.css`: Reset, typography, responsive layout helpers, `.card`, `.btn`, `.btn-primary`, `.btn-secondary`, `.btn-danger`, `.btn-ghost`, `.input`, `.select`, `.textarea`, `.label`, `.form-error`, `.table-wrapper`, `.table`, `.badge`, `.badge-saved`, `.badge-applied`, `.badge-interviewing`, `.badge-offer`, `.badge-rejected`, `.badge-withdrawn`, `.kpi-grid`, `.kpi-card`.

### 7.2 Analytics Component Props (`frontend/src/components/analytics/`)
Agent 8 (`analytics`) exports named components consumed by Agent 3 (`frontend`) on `DashboardPage.jsx` and `AnalyticsPage.jsx`:
- `AnalyticsMetricsGrid({ summary, loading })`
- `StatusDistributionChart({ distribution, workModes, loading })`
- `ApplicationTrendsChart({ trends, recentActivity, loading })`

---

## 8. Security & Quality Rules

1. **Password Security**: Hash passwords with `bcryptjs.hash(password, 10)`. Never store plaintext passwords and never return `password_hash` in any API response or log.
2. **JWT Authentication**: Sign tokens with HS256 using `env.jwtSecret` and `env.jwtExpiresIn` (default `7d`). Payload contains `{ sub: user.id, email: user.email }`. `requireAuth` re-verifies the user exists in SQLite on every authenticated request.
3. **Strict User Scoping (`user_id`)**: Every `job_applications`, `status_history`, and analytics query MUST filter by `user_id = ?` bound to `req.user.id`. Never accept `user_id` from request body or query params.
4. **Parameterized SQL Only**: All SQL queries use `node:sqlite` prepared statements (`db.prepare(...).get(...)` / `.all(...)` / `.run(...)`). Dynamic `ORDER BY` columns MUST be mapped through an explicit allowlist dictionary.
5. **No Mock Data**: Production frontend and backend paths must never use seeded fake applications, hardcoded KPIs, or placeholder data. Empty accounts show clean empty states (`0` metrics / "No applications yet").
6. **Git Hygiene**: Do NOT run `git commit`, `git push`, or deploy commands.

---

## 9. Phase 1 — Interview Management Extension

Phase 1 extends Job Track Pro with full-stack Interview Management (scheduling, month/week/agenda calendar, prep checklists, interview questions, feedback, and dashboard/application integration) while keeping all Phase 0 schemas, endpoints, and tests backwards-compatible.

### 9.1 Database Table (`interviews`) & Non-Destructive Migration (`002_interviews`)

#### Valid Enums
- **Valid `interview_type` values**: `'phone'`, `'video'`, `'technical'`, `'behavioral'`, `'hr'`, `'final'`
- **Valid `status` values**: `'upcoming'`, `'completed'`, `'missed'`, `'cancelled'`

#### `interviews` Table DDL (`backend/src/db/schema.sql`)
```sql
CREATE TABLE IF NOT EXISTS interviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
  interview_type TEXT NOT NULL CHECK (interview_type IN ('phone', 'video', 'technical', 'behavioral', 'hr', 'final')),
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'completed', 'missed', 'cancelled')),
  scheduled_date TEXT NOT NULL,
  scheduled_time TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 45 CHECK (duration_minutes >= 5 AND duration_minutes <= 480),
  location_or_link TEXT NOT NULL DEFAULT '',
  interviewer_name TEXT NOT NULL DEFAULT '',
  prep_checklist TEXT NOT NULL DEFAULT '[]',
  questions TEXT NOT NULL DEFAULT '',
  feedback TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_interviews_user_date ON interviews(user_id, scheduled_date, scheduled_time);
CREATE INDEX IF NOT EXISTS idx_interviews_application_id ON interviews(application_id);
CREATE INDEX IF NOT EXISTS idx_interviews_user_status ON interviews(user_id, status);
```

#### Non-Destructive Migration (`002_interviews` in `backend/src/db/migrate.js`)
- `schema.sql` includes both Phase 0 tables and the `interviews` table + indexes (`CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`) so fresh databases initialize in full.
- `runMigrations(db)` MUST check `schema_migrations` sequentially for each migration version:
  1. `'001_initial_schema'`: if not present, apply initial schema (`schema.sql` or Phase 0 DDL) and record `'001_initial_schema'`.
  2. `'002_interviews'`: if not present, execute `CREATE TABLE IF NOT EXISTS interviews (...)` and the 3 `idx_interviews_*` indexes inside a transaction and record `'002_interviews'`.
- Existing Phase 0 databases that already have `'001_initial_schema'` recorded MUST upgrade cleanly without dropping, altering, or deleting existing `users`, `job_applications`, or `status_history` rows.
- Running `runMigrations(db)` or `initDatabase(dbPath)` repeatedly MUST remain idempotent.

---

### 9.2 REST API Contracts (`/api/interviews`) — All Require Auth

Mounted in `backend/src/app.js` at `/api/interviews` via `import interviewRoutes from './routes/interviewRoutes.js';`.
All routes in `interviewRoutes.js` MUST be protected by `requireAuth`.

#### Security, Scoping & Serialization Rules
- Every query MUST enforce `user_id = req.user.id`.
- Attempting to read, update, or delete an interview `:id` that does not exist or belongs to another user MUST return `404 NOT_FOUND`.
- Attempting `POST /api/interviews` or `PATCH /api/interviews/:id` with an `application_id` that does not exist or belongs to another user MUST return `404 NOT_FOUND`.
- `prep_checklist` is stored as JSON text in SQLite and MUST be parsed into an array of `{ id: string, label: string, done: boolean }` in every API response (safely defaulting to `[]` if empty).
- Every returned `interview` object includes joined application metadata (`company`, `role_title`, `application_status`) from `job_applications`:
  ```json
  {
    "id": 1,
    "user_id": 1,
    "application_id": 4,
    "company": "Acme Corp",
    "role_title": "Software Engineer",
    "application_status": "Interviewing",
    "interview_type": "technical",
    "status": "upcoming",
    "scheduled_date": "2026-12-28",
    "scheduled_time": "14:00",
    "duration_minutes": 60,
    "location_or_link": "https://meet.example.com/abc",
    "interviewer_name": "Jordan Lee",
    "prep_checklist": [
      { "id": "prep-1", "label": "Review system design notes", "done": true }
    ],
    "questions": "Ask about team deployment cadence",
    "feedback": "",
    "notes": "Focus on Node.js & SQLite concurrency",
    "created_at": "2026-12-21T19:00:00.000Z",
    "updated_at": "2026-12-21T19:00:00.000Z"
  }
  ```

#### Endpoints
1. **`GET /api/interviews`**
   - Query Params (`req.validatedQuery`):
     - `status?`: `'upcoming' | 'completed' | 'missed' | 'cancelled'`
     - `interview_type?`: `'phone' | 'video' | 'technical' | 'behavioral' | 'hr' | 'final'`
     - `application_id?`: positive integer
     - `from_date?`: `YYYY-MM-DD` (inclusive `scheduled_date >= from_date`)
     - `to_date?`: `YYYY-MM-DD` (inclusive `scheduled_date <= to_date`)
     - `search?`: optional string (case-insensitive `LIKE` across `company`, `role_title`, `interviewer_name`, `location_or_link`, `notes`, `questions`)
   - Ordering: `scheduled_date ASC, scheduled_time ASC, id ASC`.
   - Response `200`: `{ "interviews": [ ... ] }`

2. **`GET /api/interviews/upcoming`**
   - Register BEFORE `/:id` in `interviewRoutes.js`.
   - Query Params (`req.validatedQuery`): `limit?` (integer `1..20`, default `5`).
   - Filters: `i.user_id = ? AND i.status = 'upcoming' AND i.scheduled_date >= date('now')` (UTC `YYYY-MM-DD`).
   - Ordering: `scheduled_date ASC, scheduled_time ASC, id ASC`, limited to `limit`.
   - Response `200`: `{ "interviews": [ ... ] }`

3. **`POST /api/interviews`**
   - Request JSON:
     - Required:
       - `application_id`: positive integer (must belong to `req.user.id`)
       - `interview_type`: `'phone' | 'video' | 'technical' | 'behavioral' | 'hr' | 'final'`
       - `scheduled_date`: valid `YYYY-MM-DD` calendar date
       - `scheduled_time`: valid 24-hour `HH:MM` (`00:00`..`23:59`)
     - Optional:
       - `status`: `'upcoming' | 'completed' | 'missed' | 'cancelled'` (default `'upcoming'`)
       - `duration_minutes`: integer `5..480` (default `45`)
       - `location_or_link`: string max 500 (default `''`)
       - `interviewer_name`: string max 150 (default `''`)
       - `prep_checklist`: array (max 50 items) of `{ id: string (1..64), label: string (1..200), done: boolean }` (default `[]`)
       - `questions`: string max 5000 (default `''`)
       - `feedback`: string max 5000 (default `''`)
       - `notes`: string max 5000 (default `''`)
   - Response `201`: `{ "interview": { ... } }`
   - Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND` (missing/unowned `application_id`).

4. **`GET /api/interviews/:id`**
   - Response `200`: `{ "interview": { ... } }`
   - Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`.

5. **`PATCH /api/interviews/:id`**
   - Request JSON: Partial update (at least 1 writable field from `application_id`, `interview_type`, `status`, `scheduled_date`, `scheduled_time`, `duration_minutes`, `location_or_link`, `interviewer_name`, `prep_checklist`, `questions`, `feedback`, `notes`).
   - If `application_id` is included, verify ownership (`404 NOT_FOUND` if unowned/missing). Always refreshes `updated_at`.
   - Response `200`: `{ "interview": { ... } }`
   - Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`.

6. **`DELETE /api/interviews/:id`**
   - Deletes interview scoped by `id` AND `user_id`.
   - Response `200`: `{ "message": "Interview deleted", "id": 1 }`
   - Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`.

---

### 9.3 Frontend, Design System & API Client Contracts

1. **Design Tokens & CSS (`frontend/src/styles/tokens.css`, `frontend/src/styles/global.css`, `DESIGN_SYSTEM.md`) — Agent 2 (`designer`)**:
   - Interview status color tokens (WCAG AA):
     - `--interview-upcoming-bg` / `--interview-upcoming-fg` (blue)
     - `--interview-completed-bg` / `--interview-completed-fg` (green)
     - `--interview-missed-bg` / `--interview-missed-fg` (red)
     - `--interview-cancelled-bg` / `--interview-cancelled-fg` (gray)
   - Badge classes: `.badge-upcoming`, `.badge-completed`, `.badge-missed`, `.badge-cancelled`.
   - Calendar & checklist classes: `.calendar-toolbar`, `.calendar-view-tabs`, `.calendar-month-grid`, `.calendar-weekday-row`, `.calendar-day-cell`, `.calendar-day-outside`, `.calendar-day-today`, `.calendar-event-chip`, `.calendar-week-grid`, `.calendar-agenda-list`, `.checklist-list`, `.checklist-item`, `.checklist-item-done`.

2. **API Client (`frontend/src/api/client.js`) — Agent 3 (`frontend`)**:
   - Export `interviewsApi`:
     - `list(params)` -> `GET /api/interviews`
     - `upcoming(limit = 5)` -> `GET /api/interviews/upcoming?limit=...`
     - `getById(id)` -> `GET /api/interviews/:id`
     - `create(data)` -> `POST /api/interviews`
     - `update(id, data)` -> `PATCH /api/interviews/:id`
     - `remove(id)` -> `DELETE /api/interviews/:id`

3. **Components & Pages — Agent 3 (`frontend`)**:
   - `InterviewForm.jsx`: props `{ applications, initialValues, initialApplicationId, onSubmit, onCancel, submitLabel, serverError, fieldErrors, submitting }`. Supports all interview fields plus dynamic `prep_checklist` items (add/toggle/remove), `questions`, `feedback`, and `notes`.
   - `InterviewCalendar.jsx`: props `{ interviews, view, anchorDate, onViewChange, onAnchorDateChange, onSelectInterview }`. Renders `month`, `week`, and `agenda` views with color-coded status styling (`.badge-upcoming`, `.badge-completed`, `.badge-missed`, `.badge-cancelled`) and Prev / Today / Next navigation.
   - `InterviewsPage.jsx` (`/interviews`): integrates `InterviewCalendar`, filter bar (`status`, `interview_type`, `search`), schedule/edit modal (`InterviewForm`), inline prep checklist toggling (`interviewsApi.update`), questions/feedback inspection/edit, and delete confirmation.
   - `DashboardPage.jsx`: adds real-data **Upcoming Interviews** section fed by `interviewsApi.upcoming(5)` with quick link to `/interviews` and linked application detail page.
   - `ApplicationDetailPage.jsx`: adds **Interviews** section fed by `interviewsApi.list({ application_id: id })` with `+ Schedule Interview` button pre-bound to the application.
   - `App.jsx` & `AppLayout.jsx`: add `/interviews` protected route and sidebar navigation link.

---

## 10. Phase 2 — User Timezone, Reminders, Notifications, Scheduler & Email

Phase 2 resolves the Phase 1 UTC date boundary limitation by adding per-user IANA timezones, and introduces automated & custom reminders, persistent in-app notifications, `node-cron` scheduling, and candidate-only `nodemailer` email notifications without breaking any Phase 0 or Phase 1 contracts.

### 10.1 Resolving the Phase 1 UTC Date Boundary Limitation (`users.timezone` & `backend/src/utils/timezone.js`)

#### Root Cause in Phase 1
In Phase 1, `interviewService.getUpcomingInterviews` compared `i.scheduled_date >= date('now')` (UTC date in SQLite), and `applicationService` defaulted `applied_date` via `new Date().toISOString().slice(0, 10)` (UTC date). For users outside UTC (for example `Asia/Kolkata` at UTC+05:30), interviews or applications around midnight could be misclassified by a calendar day.

#### Phase 2 Fix
1. **User Timezone Column**:
   - Add `timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata'` to `users` via non-destructive migration `003_timezone_reminders_notifications`.
   - Existing Phase 0/1 users default to `'Asia/Kolkata'` seamlessly.
   - `authSchemas.js` & `authService.js` accept optional `timezone` in `POST /api/auth/register` (default `'Asia/Kolkata'`) and `PATCH /api/auth/profile`, validate it using `isValidTimeZone(tz)`, and include `timezone` in `sanitizeUser` (so `GET /api/auth/me`, login, register, profile update, and `req.user.timezone` always expose it).
2. **DST-Safe Timezone Utility (`backend/src/utils/timezone.js`)**:
   Zero external timezone libraries are required; all conversions use standard `Intl.DateTimeFormat`:
   - `export const DEFAULT_TIMEZONE = 'Asia/Kolkata';`
   - `export function isValidTimeZone(tz)` — returns `true` iff `tz` is a non-empty string accepted by `new Intl.DateTimeFormat('en-US', { timeZone: tz })`.
   - `export function getLocalDateInTimeZone(tz, nowDate = new Date())` — returns `'YYYY-MM-DD'` in `tz` (falling back to `DEFAULT_TIMEZONE` if `tz` is invalid/empty).
   - `export function getLocalDateTimeInTimeZone(tz, nowDate = new Date())` — returns `{ date: 'YYYY-MM-DD', time: 'HH:MM' }` (24-hour `00`–`23`) in `tz`.
   - `export function zonedDateTimeToUtcIso(dateStr, timeStr, tz)` — converts local `'YYYY-MM-DD'` + `'HH:MM'` in IANA timezone `tz` into an exact UTC ISO-8601 timestamp (`'YYYY-MM-DDTHH:MM:SS.sssZ'`) using iterative `Intl.DateTimeFormat` `formatToParts` offset resolution (DST-safe).
   - `export function addDaysToDateString(dateStr, days)` — pure calendar arithmetic returning `'YYYY-MM-DD'`.
3. **Service Updates (`applicationService.js` & `interviewService.js`)**:
   - Both services look up the user's `timezone` from `users` (`SELECT timezone FROM users WHERE id = ?`, fallback `DEFAULT_TIMEZONE`) so existing controller signatures remain unchanged.
   - `interviewService.getUpcomingInterviews(db, userId, { limit = 5, nowDate = new Date() })`: computes `{ date: localToday, time: localTime } = getLocalDateTimeInTimeZone(userTimezone, nowDate)` and filters `i.user_id = ? AND i.status = 'upcoming' AND (i.scheduled_date > ? OR (i.scheduled_date = ? AND i.scheduled_time >= ?))`, ordered `scheduled_date ASC, scheduled_time ASC, id ASC`.
   - `applicationService`: when auto-populating `applied_date` for non-`Saved` applications (when `applied_date` is omitted/null), uses `getLocalDateInTimeZone(userTimezone)` instead of UTC `date('now')` / `toISOString().slice(0, 10)`.

---

### 10.2 Database Schema & Non-Destructive Migration (`003_timezone_reminders_notifications`)

#### Schema Additions (`backend/src/db/schema.sql`)
1. **`users.timezone`**: `timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata'`
2. **`reminders` Table**:
   ```sql
   CREATE TABLE IF NOT EXISTS reminders (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     application_id INTEGER REFERENCES job_applications(id) ON DELETE CASCADE,
     interview_id INTEGER REFERENCES interviews(id) ON DELETE CASCADE,
     reminder_type TEXT NOT NULL CHECK (reminder_type IN ('follow_up', 'interview', 'thank_you', 'custom')),
     status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'triggered', 'completed', 'cancelled')),
     title TEXT NOT NULL,
     message TEXT NOT NULL DEFAULT '',
     due_at TEXT NOT NULL,
     dedupe_key TEXT,
     email_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'dev_logged', 'skipped', 'failed')),
     email_error TEXT NOT NULL DEFAULT '',
     triggered_at TEXT,
     created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
     updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
     UNIQUE(user_id, dedupe_key)
   );
   ```
3. **`notifications` Table**:
   ```sql
   CREATE TABLE IF NOT EXISTS notifications (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     reminder_id INTEGER REFERENCES reminders(id) ON DELETE SET NULL,
     application_id INTEGER REFERENCES job_applications(id) ON DELETE CASCADE,
     interview_id INTEGER REFERENCES interviews(id) ON DELETE CASCADE,
     type TEXT NOT NULL CHECK (type IN ('follow_up', 'interview', 'thank_you', 'custom', 'system')),
     title TEXT NOT NULL,
     message TEXT NOT NULL DEFAULT '',
     dedupe_key TEXT,
     is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
     read_at TEXT,
     created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
     UNIQUE(user_id, dedupe_key)
   );
   ```
4. **Indexes**:
   - `idx_reminders_user_status_due ON reminders(user_id, status, due_at)`
   - `idx_reminders_due_pending ON reminders(status, due_at)`
   - `idx_reminders_application_id ON reminders(application_id)`
   - `idx_reminders_interview_id ON reminders(interview_id)`
   - `idx_notifications_user_read_created ON notifications(user_id, is_read, created_at DESC)`
   - `idx_notifications_application_id ON notifications(application_id)`
   - `idx_notifications_interview_id ON notifications(interview_id)`

#### Non-Destructive Migration (`003_timezone_reminders_notifications` in `backend/src/db/migrate.js`)
Inside `runMigrations(db)` transaction:
1. Check `'001_initial_schema'` -> apply `schema.sql` if missing.
2. Check `'002_interviews'` -> create `interviews` + indexes if missing.
3. Check `'003_timezone_reminders_notifications'`:
   - Inspect `PRAGMA table_info(users)`. If `timezone` column is absent, run `ALTER TABLE users ADD COLUMN timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata';`.
   - Execute `CREATE TABLE IF NOT EXISTS reminders (...)`, `CREATE TABLE IF NOT EXISTS notifications (...)`, and all 7 Phase 2 indexes.
   - Record `'003_timezone_reminders_notifications'` in `schema_migrations`.
All existing `users`, `job_applications`, `status_history`, and `interviews` rows MUST be preserved intact.

---

### 10.3 Automatic Reminder Rules & Cancellation

`reminderService.js` exports synchronous transactional hooks invoked inside `applicationService.js` and `interviewService.js`:

1. **5-Day Applied Follow-Up (`follow_up`)**:
   - Hook: `syncApplicationFollowUpReminder(db, { userId, application, userTimezone })`
   - When `application.status === 'Applied'`:
     - `baseDate = application.applied_date || getLocalDateInTimeZone(userTimezone)`
     - `dueDate = addDaysToDateString(baseDate, 5)`
     - `dueAt = zonedDateTimeToUtcIso(dueDate, '09:00', userTimezone)`
     - `dedupeKey = 'follow_up:app:' + application.id + ':' + dueDate`
     - Cancel any existing `pending` `follow_up` reminders for `application.id` with a different `dedupe_key`.
     - If no row exists for `(userId, dedupeKey)`, insert a `pending` `follow_up` reminder (`title: 'Follow up on ' + application.company + ' (' + application.role_title + ')'`). If `(userId, dedupeKey)` already exists (including already `triggered`/`completed`), leave it untouched to prevent duplicate notifications.
   - When `application.status !== 'Applied'`:
     - Cancel all `pending` `follow_up` reminders for `application.id` (`status = 'cancelled'`).
   - Also when an interview is scheduled with `status === 'upcoming'`, cancel any `pending` `follow_up` reminders for its `application_id`.

2. **Interview Reminder (`interview`) & Thank-You Reminder (`thank_you`)**:
   - Constant: `INTERVIEW_REMINDER_LEAD_MINUTES = 120` (2 hours before scheduled interview start in `userTimezone`).
   - Hook: `syncInterviewReminders(db, { userId, interview, application, userTimezone })`
   - When `interview.status === 'upcoming'`:
     - Compute `startIso = zonedDateTimeToUtcIso(interview.scheduled_date, interview.scheduled_time, userTimezone)`.
     - Compute `leadMs = Date.parse(startIso) - INTERVIEW_REMINDER_LEAD_MINUTES * 60 * 1000`.
     - If `Date.parse(startIso) >= Date.now()` and `leadMs < Date.now()`, clamp `dueAt = new Date().toISOString()` so near-term upcoming interviews still trigger on the next cycle; otherwise `dueAt = new Date(leadMs).toISOString()`.
     - `dedupeKey = 'interview:' + interview.id + ':' + interview.scheduled_date + 'T' + interview.scheduled_time`
     - Cancel any other `pending` `interview` reminders for `interview.id` with a different `dedupe_key` (rescheduling support).
     - Insert `pending` `interview` reminder if `(userId, dedupeKey)` does not exist.
     - Cancel any `pending` `follow_up` reminders for `interview.application_id`.
   - When `interview.status === 'completed'`:
     - Cancel any `pending` `interview` reminders for `interview.id`.
     - Upsert (`INSERT OR IGNORE`) a `pending` `thank_you` reminder (`dedupe_key = 'thank_you:interview:' + interview.id`, `due_at = new Date().toISOString()`, `title: 'Send thank-you note for ' + company + ' interview'`).
   - When `interview.status === 'cancelled'` or `'missed'`:
     - Cancel any `pending` `interview` and `thank_you` reminders for `interview.id`.

3. **Candidate-Only Email Rule**:
   - Emails are dispatched **strictly to the authenticated candidate (`user.email`)**. The system MUST NEVER email `interviewer_name`, recruiters, or external addresses.

---

### 10.4 Email & Scheduler Architecture (`emailService.js`, `reminderScheduler.js`, `env.js`, `server.js`)

1. **Environment Configuration (`backend/src/config/env.js` & `.env.example`)**:
   - `smtpHost` (`SMTP_HOST`, default `''`)
   - `smtpPort` (`SMTP_PORT`, default `587`)
   - `smtpSecure` (`SMTP_SECURE === 'true'`, default `false`)
   - `smtpUser` (`SMTP_USER`, default `''`)
   - `smtpPass` (`SMTP_PASS`, default `''`)
   - `smtpFrom` (`SMTP_FROM`, default `'Job Track Pro <no-reply@jobtrack.local>'`)
   - `emailEnabled` (`EMAIL_ENABLED !== 'false'`, default `true`)
   - `reminderCronSchedule` (`REMINDER_CRON_SCHEDULE`, default `'*/1 * * * *'`)
   - `reminderSchedulerEnabled` (`nodeEnv !== 'test' && process.env.REMINDER_SCHEDULER_ENABLED !== 'false'`)

2. **Email Service (`backend/src/services/emailService.js`)**:
   - `export async function sendReminderEmail({ to, subject, text, html })`
   - Uses `nodemailer`:
     - If `!env.emailEnabled`: returns `{ status: 'skipped', messageId: null, error: '' }` without network I/O.
     - Else if `env.smtpHost`: creates SMTP transport (`host`, `port`, `secure`, optional `auth: { user, pass }`), sends mail to `to`, returns `{ status: 'sent', messageId, error: '' }`.
     - Else (safe local dev mode): creates `nodemailer.createTransport({ jsonTransport: true })`, sends to `to` locally, logs safe summary (`[email:dev_logged]`), and returns `{ status: 'dev_logged', messageId, error: '' }`.
     - On transport exception: catches error and returns `{ status: 'failed', messageId: null, error: err.message }` (never throws to crash the scheduler or roll back in-app notifications).

3. **Reminder Scheduler (`backend/src/services/reminderScheduler.js`)**:
   - `export async function runDueRemindersCycle(db, { now = new Date(), sendEmailFn = sendReminderEmail } = {})`
     - Queries `reminders` joined with `users` where `r.status = 'pending' AND r.due_at <= ?` (`now.toISOString()`).
     - For each due reminder inside `withTransaction(db, ...)`:
       1. Atomically claims it: `UPDATE reminders SET status = 'triggered', triggered_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'`.
       2. If `changes === 1`, inserts notification with `INSERT OR IGNORE INTO notifications (user_id, reminder_id, application_id, interview_id, type, title, message, dedupe_key, is_read, created_at)` using `dedupe_key = 'reminder:' + r.id + ':' + (r.dedupe_key || r.id)`.
     - After the DB transaction commits (so SMTP latency never locks SQLite), dispatches `sendEmailFn` to `user.email` for each newly claimed reminder and updates `email_status` (`'sent' | 'dev_logged' | 'skipped' | 'failed'`) and `email_error` on the reminder row.
     - Returns `{ processedCount, triggeredIds, notificationsCreated }`.
   - `export function startReminderScheduler(db)` — validates `cron.validate(env.reminderCronSchedule)`, prevents duplicate jobs, runs with an in-process overlap guard, and exposes `stopReminderScheduler()` called during `server.js` graceful shutdown (`SIGINT`/`SIGTERM`).

---

### 10.5 REST API Contracts (`/api/reminders`, `/api/notifications`) — All Require Auth

Mounted in `backend/src/app.js`:
- `app.use('/api/reminders', reminderRoutes);`
- `app.use('/api/notifications', notificationRoutes);`

Every endpoint requires `requireAuth`, scopes every query by `user_id = req.user.id`, and returns `404 NOT_FOUND` on unowned/missing IDs or unowned `application_id`/`interview_id`.

#### Reminders (`/api/reminders`)
1. **`GET /api/reminders`**
   - Query params: `status?` (`pending|triggered|completed|cancelled`), `reminder_type?` (`follow_up|interview|thank_you|custom`), `application_id?` (positive int), `interview_id?` (positive int).
   - Ordered `due_at ASC, id ASC`. Joined with optional `company`, `role_title`, `interview_type`, `scheduled_date`, `scheduled_time`.
   - Response `200`: `{ "reminders": [ ... ] }`
2. **`POST /api/reminders`**
   - Body: `{ title (1..200), message? (max 2000), reminder_type? ('custom'|'follow_up'|'interview'|'thank_you', default 'custom'), due_at? (ISO UTC datetime) OR due_date ('YYYY-MM-DD') + due_time? ('HH:MM', default '09:00'), application_id?, interview_id? }`.
   - Validates `due_at` or `due_date` is provided; converts `due_date`+`due_time` via `zonedDateTimeToUtcIso(..., userTimezone)`. Validates ownership of `application_id` and `interview_id` if provided (`404 NOT_FOUND` if unowned).
   - Response `201`: `{ "reminder": { ... } }`
3. **`PATCH /api/reminders/:id`**
   - Body (at least 1 field): `{ title?, message?, due_at?, due_date?, due_time?, status? ('pending'|'completed'|'cancelled') }`.
   - Response `200`: `{ "reminder": { ... } }`
4. **`DELETE /api/reminders/:id`**
   - Response `200`: `{ "message": "Reminder deleted", "id": 1 }`

#### Notifications (`/api/notifications`)
Route ordering: register `/unread-count` and `/read-all` BEFORE `/:id/read`.
1. **`GET /api/notifications`**
   - Query params: `unread_only?` (`'true'|'false'`), `limit?` (`1..100`, default `30`).
   - Ordered `created_at DESC, id DESC`.
   - Response `200`: `{ "notifications": [ ... ], "unreadCount": 2 }` (`is_read` mapped to boolean `true`/`false`).
2. **`GET /api/notifications/unread-count`**
   - Response `200`: `{ "unreadCount": 2 }`
3. **`PATCH /api/notifications/:id/read`**
   - Marks `is_read = 1`, `read_at = now` (idempotent if already read).
   - Response `200`: `{ "notification": { ... }, "unreadCount": 1 }`
4. **`POST /api/notifications/read-all`**
   - Marks all unread notifications for `req.user.id` as read.
   - Response `200`: `{ "updatedCount": 2, "unreadCount": 0 }`

---

### 10.6 Frontend & CSS Contracts (Phase 2)

1. **Design Tokens & CSS (`tokens.css`, `global.css`, `DESIGN_SYSTEM.md`) — Agent 2 (`designer`)**:
   - Notification badge & drawer/bell classes: `.notification-bell-btn`, `.notification-count-badge`, `.notification-dropdown`, `.notification-item`, `.notification-item-unread`, `.reminder-card`, `.reminder-status-pending`, `.reminder-status-triggered`, `.reminder-status-completed`, `.reminder-status-cancelled`.
2. **API Client (`frontend/src/api/client.js`) — Agent 3 (`frontend`)**:
   - Export `remindersApi` (`list`, `create`, `update`, `remove`) and `notificationsApi` (`list`, `unreadCount`, `markRead`, `markAllRead`).
3. **UI Components & Pages — Agent 3 (`frontend`)**:
   - `NotificationBell.jsx`: rendered in `AppLayout.jsx` topbar; fetches unread count / recent notifications, supports dropdown preview + mark-as-read + link to `/notifications`.
   - `NotificationsPage.jsx` (`/notifications`): displays in-app notifications (unread filter, mark read, mark all read) alongside Reminders management (list, filter by status/type, create custom reminder with local date/time, complete/cancel/delete reminder).
   - `ProfilePage.jsx`: adds `timezone` selector/input (e.g. `Asia/Kolkata`, `UTC`, `America/New_York`, `America/Los_Angeles`, `Europe/London`, `Asia/Singapore`, plus custom IANA input) saved via `PATCH /api/auth/profile`.
   - `App.jsx` & `AppLayout.jsx`: add `/notifications` protected route and sidebar link ("Notifications & Reminders").

---

## 11. Phase 3 — Resume & Cover Letter Management

Phase 3 extends Job Track Pro with secure document upload (`multer`), file magic-byte + MIME + extension validation, document versioning, default resume selection, application-document linking, and a dedicated `/documents` management page while keeping all Phases 0–2 contracts, files, and tests intact.

### 11.1 Non-Destructive Database Migration (`004_documents`)

#### Valid Enums
- **Valid `document_type` values**: `'resume'`, `'cover_letter'`

#### Schema Additions (`backend/src/db/schema.sql`)
1. **`documents` Table**:
   ```sql
   CREATE TABLE IF NOT EXISTS documents (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     document_type TEXT NOT NULL CHECK (document_type IN ('resume', 'cover_letter')),
     is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
     current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version >= 1),
     created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
     updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
     CHECK (document_type = 'resume' OR is_default = 0)
   );
   ```
2. **`document_versions` Table**:
   ```sql
   CREATE TABLE IF NOT EXISTS document_versions (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     version_number INTEGER NOT NULL CHECK (version_number >= 1),
     original_filename TEXT NOT NULL,
     stored_filename TEXT NOT NULL,
     mime_type TEXT NOT NULL,
     file_size INTEGER NOT NULL CHECK (file_size > 0),
     version_note TEXT NOT NULL DEFAULT '',
     created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
     UNIQUE(document_id, version_number)
   );
   ```
3. **`application_documents` Junction Table**:
   ```sql
   CREATE TABLE IF NOT EXISTS application_documents (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
     document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
     linked_version INTEGER,
     created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
     UNIQUE(application_id, document_id)
   );
   ```
4. **Indexes**:
   - `idx_documents_user_type_updated ON documents(user_id, document_type, updated_at DESC)`
   - `idx_documents_user_default_resume ON documents(user_id) WHERE document_type = 'resume' AND is_default = 1` (partial unique index guaranteeing at most one default resume per user)
   - `idx_document_versions_doc_ver ON document_versions(document_id, version_number DESC)`
   - `idx_application_documents_app_id ON application_documents(application_id)`
   - `idx_application_documents_doc_id ON application_documents(document_id)`
   - `idx_application_documents_user_id ON application_documents(user_id)`

#### Migration & Cascade Guarantees (`backend/src/db/migrate.js`)
- `runMigrations(db)` sequentially checks `'001_initial_schema'`, `'002_interviews'`, `'003_timezone_reminders_notifications'`, and `'004_documents'`.
- Existing Phases 0–2 databases upgrade non-destructively with zero data loss.
- Deleting a document cascades `document_versions` and `application_documents` rows cleanly without altering or corrupting any `job_applications` rows.
- Uploading a new version increments `documents.current_version` without breaking existing `application_documents` links.

---

### 11.2 File Upload Validation, Storage & Security (`upload.js`, `ownership.js`, `env.js`, `errorHandler.js`)

1. **Environment & App Locals (`backend/src/config/env.js`, `backend/src/app.js`, `.env.example`)**:
   - `UPLOAD_DIR=./data/uploads` -> `env.uploadDir` resolved relative to `backend/` root (`backend/data/uploads` by default).
   - `MAX_DOCUMENT_SIZE_MB=5` -> `env.maxDocumentSizeMb` (default `5`) and `env.maxDocumentSizeBytes` (`maxDocumentSizeMb * 1024 * 1024`).
   - `createApp({ db, uploadDir } = {})` sets `app.locals.uploadDir = uploadDir || env.uploadDir` so automated tests and integration scripts can inject isolated temp upload directories cleanly.

2. **Shared Ownership Helper (`backend/src/utils/ownership.js`)**:
   - `export function assertOwnedApplication(db, userId, applicationId)` -> returns row or throws `404 NOT_FOUND` (`'Job application not found'`).
   - `export function assertOwnedDocument(db, userId, documentId)` -> returns row or throws `404 NOT_FOUND` (`'Document not found'`).
   - `export function assertOwnedApplicationIds(db, userId, documentIds)` -> verifies every ID in `documentIds` belongs to `userId` (or throws `404 NOT_FOUND`).
   - `export function resolveSafeUploadPath(uploadDir, storedFilename)` -> resolves `storedFilename` (`path.basename` / no `..` or separators) strictly within `path.resolve(uploadDir)` and throws `400 VALIDATION_ERROR` / `404` on any traversal attempt.

3. **Allowed File Types, Magic Bytes & Limits (`backend/src/middleware/upload.js`)**:
   - Uses `multer` `diskStorage` writing directly into `req.app.locals.uploadDir || env.uploadDir` (ensuring directory exists via `fs.mkdirSync(..., { recursive: true })`) with filename `crypto.randomUUID() + safeExt`.
   - Allowed `(extension, mimeType)` pairs:
     - `.pdf` <-> `application/pdf` -> magic bytes MUST start with `%PDF-` (`0x25 0x50 0x44 0x46 0x2D`)
     - `.docx` <-> `application/vnd.openxmlformats-officedocument.wordprocessingml.document` -> magic bytes MUST start with ZIP signature `PK\x03\x04` (or `PK\x05\x06` / `PK\x07\x08`)
     - `.txt` <-> `text/plain` -> reject binary null-byte payloads (`0x00`)
     - `.md` <-> `text/markdown` or `text/plain` -> reject binary null-byte payloads (`0x00`)
   - **Spoofing & Orphan Cleanup**: After `multer` stores the file, middleware/controller inspects the file header bytes on disk; if extension/MIME mismatch, magic bytes fail, or Zod/DB validation fails later in the request, the uploaded file MUST be unlinked from disk (`fs.promises.unlink` / `fs.unlinkSync` ignoring `ENOENT`) before forwarding `AppError(400, 'VALIDATION_ERROR', ..., [{ field: 'file', message }])`.
   - **`MulterError` Handling (`backend/src/middleware/errorHandler.js`)**:
     - `MulterError` (`LIMIT_FILE_SIZE`, `LIMIT_UNEXPECTED_FILE`, etc.) MUST map to HTTP `400` with standard `{ error: { code: 'VALIDATION_ERROR', message, details: [{ field: 'file', message }] } }`.

---

### 11.3 REST API Contracts (All `requireAuth`, `user_id`-scoped, `404` on unowned)

#### Documents (`/api/documents`, mounted in `backend/src/app.js`)
1. **`GET /api/documents`**
   - Query params: `document_type?` (`'resume' | 'cover_letter'`), `search?` (case-insensitive `LIKE` on `name` or latest `original_filename`), `is_default?` (`'true' | 'false'`).
   - Ordered `is_default DESC, updated_at DESC, id DESC`.
   - Response `200`:
     ```json
     {
       "documents": [
         {
           "id": 1,
           "user_id": 1,
           "name": "Backend SWE Resume",
           "document_type": "resume",
           "is_default": true,
           "current_version": 2,
           "versionsCount": 2,
           "linkedApplicationsCount": 1,
           "latestVersion": {
             "id": 2,
             "version_number": 2,
             "original_filename": "resume-v2.pdf",
             "mime_type": "application/pdf",
             "file_size": 48120,
             "version_note": "Added Node 24 metrics",
             "created_at": "2026-12-21T20:00:00.000Z"
           },
           "created_at": "2026-12-21T19:50:00.000Z",
           "updated_at": "2026-12-21T20:00:00.000Z"
         }
       ]
     }
     ```
2. **`POST /api/documents`** (`multipart/form-data`)
   - Form fields: `file` (required), `document_type` (`'resume' | 'cover_letter'`, required), `name?` (1..150, defaults to sanitized original filename stem), `is_default?` (`'true'|'false'|boolean`, only allowed when `document_type === 'resume'`, returns `400 VALIDATION_ERROR` if set true on `cover_letter`), `version_note?` (max 500).
   - If `is_default === true` for a resume, atomically clears `is_default = 0` on the user's other resumes inside `withTransaction`.
   - Response `201`: `{ "document": { ... }, "versions": [ ... ] }`
3. **`GET /api/documents/:id`**
   - Response `200`: `{ "document": { ... }, "versions": [ ... ], "linkedApplications": [ { "id", "company", "role_title", "status", "linked_version", "linked_at" } ] }`
4. **`PATCH /api/documents/:id`**
   - Body (at least 1 field): `{ "name"?: string (1..150), "is_default"?: boolean }`
   - Setting `is_default: true` on a `cover_letter` returns `400 VALIDATION_ERROR`.
   - Response `200`: `{ "document": { ... } }`
5. **`POST /api/documents/:id/default`**
   - Sets `is_default = 1` for a `resume` (clearing any previous default resume for `req.user.id`).
   - Returns `400 VALIDATION_ERROR` if `document_type !== 'resume'`.
   - Response `200`: `{ "document": { ... } }`
6. **`POST /api/documents/:id/versions`** (`multipart/form-data`)
   - Form fields: `file` (required), `version_note?` (max 500).
   - Transactionally inserts `version_number = current_version + 1` in `document_versions` and updates `documents.current_version` & `updated_at`, preserving all `application_documents` rows.
   - Response `201`: `{ "document": { ... }, "version": { ... }, "versions": [ ... ] }`
7. **`GET /api/documents/:id/download`**
   - Query params: `version?` (positive integer, defaults to `document.current_version`).
   - Verifies ownership (`404` if unowned/missing document or version or missing file on disk).
   - Streams file safely from `resolveSafeUploadPath(uploadDir, version.stored_filename)` with headers:
     - `Content-Type`: `version.mime_type`
     - `Content-Disposition`: `attachment; filename="<sanitized original_filename>"`
     - `X-Content-Type-Options`: `nosniff`
8. **`DELETE /api/documents/:id`**
   - Transactionally removes document (cascading `document_versions` and `application_documents` without touching `job_applications`), then deletes all stored version files from disk.
   - Response `200`: `{ "message": "Document deleted", "id": 1 }`

#### Application-Document Associations (`/api/applications`)
1. **`GET /api/applications/:id/documents`** -> `200 { "documents": [ ... ] }` (each item includes document fields + `linked_version`, `linked_at`, `latestVersion`).
2. **`POST /api/applications/:id/documents`** -> Body `{ "document_id": number }`. Verifies both application & document belong to `req.user.id` (`404 NOT_FOUND` otherwise). Inserts/upserts into `application_documents` with `linked_version = document.current_version`. Returns `201 { "documents": [ ... ] }`.
3. **`DELETE /api/applications/:id/documents/:documentId`** -> Removes link scoped by `user_id` (`404` if app or link not found). Returns `200 { "message": "Document association removed", "documents": [ ... ] }`.
4. **Backwards-Compatible Application Detail/Create/Update Extensions**:
   - `GET /api/applications/:id`: keeps `{ application, history }` and adds `documents: [ ... ]`.
   - `POST /api/applications` & `PATCH /api/applications/:id`: accept optional `document_ids?: number[]` (deduplicated positive integers). When omitted (`undefined`), existing behavior is 100% unchanged. When provided, verifies all `document_ids` belong to `req.user.id` (`404 NOT_FOUND` if any unowned/missing) and syncs `application_documents` inside the transaction. `application` response object shape remains intact (optionally `documents` may be queried via `GET /api/applications/:id` or `GET /api/applications/:id/documents`).

---

### 11.4 Frontend & CSS Contracts (Phase 3)

1. **Design System (`DESIGN_SYSTEM.md`, `tokens.css`, `global.css`) — Agent 2 (`designer`)**:
   - Document & version styles: `.document-grid`, `.document-card`, `.document-type-badge`, `.document-default-badge`, `.document-dropzone`, `.version-list`, `.version-item`, `.doc-chip-list`, `.doc-chip`.
2. **API Client (`frontend/src/api/client.js`) — Agent 3 (`frontend`)**:
   - Export `documentsApi`:
     - `list(params)` -> `GET /api/documents`
     - `getById(id)` -> `GET /api/documents/:id`
     - `upload(formData)` -> `POST /api/documents` (`FormData`)
     - `update(id, data)` -> `PATCH /api/documents/:id`
     - `setDefault(id)` -> `POST /api/documents/:id/default`
     - `uploadVersion(id, formData)` -> `POST /api/documents/:id/versions` (`FormData`)
     - `downloadUrl(id, version)` / `downloadBlob(id, version)` (authenticated fetch using `Authorization: Bearer <token>` and `Blob` object URL trigger so protected downloads work cleanly!)
     - `remove(id)` -> `DELETE /api/documents/:id`
   - Extend `applicationsApi`:
     - `listDocuments(id)` -> `GET /api/applications/:id/documents`
     - `attachDocument(id, documentId)` -> `POST /api/applications/:id/documents`
     - `detachDocument(id, documentId)` -> `DELETE /api/applications/:id/documents/:documentId`
3. **Pages & Components — Agent 3 (`frontend`)**:
   - `DocumentUploadModal.jsx` & `DocumentVersionModal.jsx`: validated upload forms (accepting `.pdf,.docx,.txt,.md`, max 5 MB client check + server error display).
   - `DocumentsPage.jsx` (`/documents`): type filter (`All | Resume | Cover Letter`), search input, upload modal, default resume badge + `Set Default` action, version history drawer/panel + upload new version + authenticated download + delete confirmation, plus linked applications list.
   - `ApplicationForm.jsx`: optional document multi-select checkboxes (`document_ids`) when documents exist (keeping all existing Phase 0 form tests unaffected when omitted).
   - `ApplicationDetailPage.jsx`: **Documents** section displaying linked resumes/cover letters, attach existing document selector, detach button, and authenticated download.
   - `DashboardPage.jsx`: adds real-data **Documents** summary card / quick panel (`documentsApi.list()`, showing total resumes, cover letters, default resume name, and quick link to `/documents`; resilient if unmocked in existing Phase 0/1 tests).
   - `ProfilePage.jsx`: displays default resume summary with quick link to manage in `/documents` (while preserving all Phase 0/2 profile & timezone behavior).
   - `App.jsx` & `AppLayout.jsx`: add `/documents` protected route and sidebar navigation link (`Documents`).

### 11.5 Locked Phase 0/1/2 Files
All Phase 0/1/2 files not listed in the Phase 3 Exclusive Ownership Matrix (`authService.js`, `authRoutes.js`, `auth.js`, `analyticsService.js`, `analyticsRoutes.js`, `interviewService.js`, `interviewRoutes.js`, `reminderService.js`, `notificationService.js`, `reminderScheduler.js`, `emailService.js`, `timezone.js`, etc.) remain **locked and untouched**.

---

## 12. Phase 4 — Recruiter CRM

Phase 4 adds a full-stack **Recruiter CRM** (recruiter/hiring contacts, interaction logs, application-contact linking, and automated follow-up reminders in the user's timezone) while preserving all Phases 0–3 schemas, endpoints, files, and tests.

### 12.1 Non-Destructive Database Migration (`005_recruiter_contacts`)

#### Valid Enums
- **Valid `recruiter_contacts.status` values**: `'active'`, `'waiting_reply'`, `'in_touch'`, `'cold'`, `'archived'`
- **Valid `recruiter_interactions.interaction_type` values**: `'call'`, `'email'`, `'meeting'`, `'message'`, `'follow_up'`

#### Schema Additions (`backend/src/db/schema.sql`)
1. **`recruiter_contacts` Table**:
   ```sql
   CREATE TABLE IF NOT EXISTS recruiter_contacts (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     company TEXT NOT NULL,
     designation TEXT NOT NULL DEFAULT '',
     email TEXT NOT NULL DEFAULT '',
     phone TEXT NOT NULL DEFAULT '',
     linkedin_url TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'waiting_reply', 'in_touch', 'cold', 'archived')),
     next_follow_up_date TEXT,
     last_contacted_at TEXT,
     notes TEXT NOT NULL DEFAULT '',
     created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
     updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
   );
   ```
2. **`recruiter_interactions` Table**:
   ```sql
   CREATE TABLE IF NOT EXISTS recruiter_interactions (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     contact_id INTEGER NOT NULL REFERENCES recruiter_contacts(id) ON DELETE CASCADE,
     application_id INTEGER REFERENCES job_applications(id) ON DELETE SET NULL,
     interaction_type TEXT NOT NULL CHECK (interaction_type IN ('call', 'email', 'meeting', 'message', 'follow_up')),
     summary TEXT NOT NULL,
     notes TEXT NOT NULL DEFAULT '',
     interaction_date TEXT NOT NULL,
     created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
   );
   ```
3. **`application_contacts` Junction Table**:
   ```sql
   CREATE TABLE IF NOT EXISTS application_contacts (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
     contact_id INTEGER NOT NULL REFERENCES recruiter_contacts(id) ON DELETE CASCADE,
     created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
     UNIQUE(application_id, contact_id)
   );
   ```
4. **Non-Destructive Columns on `reminders` & `notifications`**:
   - Add `contact_id INTEGER REFERENCES recruiter_contacts(id) ON DELETE CASCADE` (or `contact_id INTEGER` via `ALTER TABLE` on existing DBs, with explicit cleanup in `cancelContactReminders` + `DELETE` on contact delete) to `reminders` and `notifications` when absent via `PRAGMA table_info(...)` check in `migrate.js`. (Note: in SQLite `ALTER TABLE ... ADD COLUMN` does not permit `REFERENCES ... ON DELETE CASCADE` if any constraint restricts it, or `contact_id INTEGER REFERENCES recruiter_contacts(id) ON DELETE CASCADE` works cleanly when nullable; additionally `contactService.deleteContact` MUST explicitly delete/cancel reminders for `contact_id` inside its transaction so cleanup is guaranteed on both fresh and migrated DBs!).
5. **Indexes**:
   - `idx_recruiter_contacts_user_status ON recruiter_contacts(user_id, status, updated_at DESC)`
   - `idx_recruiter_contacts_user_followup ON recruiter_contacts(user_id, next_follow_up_date)`
   - `idx_recruiter_interactions_contact_date ON recruiter_interactions(contact_id, interaction_date DESC, id DESC)`
   - `idx_application_contacts_app_id ON application_contacts(application_id)`
   - `idx_application_contacts_contact_id ON application_contacts(contact_id)`
   - `idx_reminders_contact_id ON reminders(contact_id)`
   - `idx_notifications_contact_id ON notifications(contact_id)`

#### Migration & Cascade Guarantees (`backend/src/db/migrate.js`)
- `runMigrations(db)` sequentially applies `'001_initial_schema'`, `'002_interviews'`, `'003_timezone_reminders_notifications'`, `'004_documents'`, and `'005_recruiter_contacts'`.
- Existing Phases 0–3 databases upgrade non-destructively with zero data loss.
- Deleting a recruiter contact cascades `recruiter_interactions` and `application_contacts` and cancels/removes its `contact_id` reminders without ever deleting or corrupting any `job_applications` rows.

---

### 12.2 Reminder & Notification Integration (`reminderService.js`)

1. **`syncContactFollowUpReminder(db, { userId, contact, userTimezone })`**:
   - When `contact.next_follow_up_date` is non-null and `contact.status !== 'archived'`:
     - `tz = resolveUserTimezone(db, userId, userTimezone)`
     - `dueAt = zonedDateTimeToUtcIso(contact.next_follow_up_date, '09:00', tz)`
     - `dedupeKey = 'follow_up:contact:' + contact.id + ':' + contact.next_follow_up_date`
     - Cancel any `pending` `follow_up` reminders for `contact_id = contact.id` with a different `dedupe_key`.
     - `INSERT OR IGNORE` a `pending` `follow_up` reminder (`user_id = userId`, `contact_id = contact.id`, `reminder_type = 'follow_up'`, `title = 'Follow up with ' + contact.name + ' (' + contact.company + ')'`, `due_at = dueAt`, `dedupe_key = dedupeKey`). If `(userId, dedupeKey)` already exists (including `triggered`/`completed`), do not duplicate!
   - When `contact.next_follow_up_date` is null or `contact.status === 'archived'`:
     - Cancel all `pending` `follow_up` reminders where `user_id = ? AND contact_id = ? AND reminder_type = 'follow_up' AND status = 'pending'`.
2. **`cancelContactReminders(db, userId, contactId)`**:
   - Invoked inside `contactService.deleteContact` transaction to cancel/remove pending/associated reminders for `contactId` (and clean up `contact_id` reminders cleanly so no orphaned pending reminder fires after contact deletion).
3. **Candidate-Only Email Safety**:
   - Scheduled reminder emails continue going strictly to `user.email` (the candidate) — NEVER to `contact.email`.
4. **`reminderService` / `notificationService` `contact_id` awareness**:
   - `reminderService.js` includes `contact_id` in mapped reminder objects (`contact_id: row.contact_id ?? null`) and supports `contact_id` when creating/updating/listing reminders if present.

---

### 12.3 Ownership Helpers (`backend/src/utils/ownership.js`)
- Export `assertOwnedContact(db, userId, contactId)` -> `SELECT * FROM recruiter_contacts WHERE id = ? AND user_id = ?`, throws `404 NOT_FOUND` (`'Recruiter contact not found'`) if missing/unowned.
- Export `assertOwnedContactIds(db, userId, contactIds)` -> validates, deduplicates positive integers (`400 VALIDATION_ERROR` on non-positive int), verifies all belong to `userId` (`404 NOT_FOUND` otherwise).

---

### 12.4 REST API Contracts (`/api/contacts` & `/api/applications/:id/contacts`) — All Require Auth

Mounted in `backend/src/app.js` at `/api/contacts`. Every endpoint requires `requireAuth`, scopes every query by `user_id = req.user.id`, and returns `404 NOT_FOUND` on unowned/missing contacts, applications, or interactions.

#### Recruiter Contacts (`/api/contacts`)
1. **`GET /api/contacts`**
   - Query params: `search?` (LIKE across `name`, `company`, `designation`, `email`, `notes`), `status?` (`active|waiting_reply|in_touch|cold|archived`), `upcoming_follow_up?` (`'true'|'false'`), `company?`.
   - When `upcoming_follow_up === 'true'`: filters `next_follow_up_date IS NOT NULL AND next_follow_up_date >= localToday AND status != 'archived'` using user's timezone.
   - Ordered by `CASE WHEN next_follow_up_date IS NULL THEN 1 ELSE 0 END ASC, next_follow_up_date ASC, updated_at DESC, id DESC`.
   - Response `200`: `{ "contacts": [ { ...contactFields, "interactionsCount": 2, "linkedApplicationsCount": 1 } ] }`
2. **`GET /api/contacts/upcoming`** (register BEFORE `/:id`)
   - Query params: `limit?` (`1..20`, default `5`).
   - Filters `user_id = ? AND status != 'archived' AND next_follow_up_date IS NOT NULL AND next_follow_up_date >= localToday` (using `getLocalDateInTimeZone(userTimezone)`).
   - Ordered `next_follow_up_date ASC, updated_at DESC, id ASC`, limited to `limit`.
   - Response `200`: `{ "contacts": [ ... ] }`
3. **`POST /api/contacts`**
   - Body:
     - Required: `name` (1..150), `company` (1..150)
     - Optional: `designation` (max 120), `email` (valid email or `''`), `phone` (max 40), `linkedin_url` (valid `http`/`https` URL or `''`), `status` (`active|waiting_reply|in_touch|cold|archived`, default `'active'`), `next_follow_up_date` (`YYYY-MM-DD` or `null`), `last_contacted_at` (`YYYY-MM-DD` or ISO datetime or `null`), `notes` (max 5000), `application_ids?` (optional array of owned application IDs).
   - Transactionally inserts contact, links `application_ids` if provided, and invokes `syncContactFollowUpReminder`.
   - Response `201`: `{ "contact": { ... } }`
4. **`GET /api/contacts/:id`**
   - Response `200`:
     `{ "contact": { ... }, "interactions": [ ... ], "linkedApplications": [ { "id", "company", "role_title", "status", "linked_at" } ] }`
5. **`PATCH /api/contacts/:id`**
   - Body: partial update (`>= 1` field of `name`, `company`, `designation`, `email`, `phone`, `linkedin_url`, `status`, `next_follow_up_date`, `last_contacted_at`, `notes`, `application_ids?`).
   - Transactionally updates contact, syncs `application_contacts` if `application_ids !== undefined`, and invokes `syncContactFollowUpReminder`.
   - Response `200`: `{ "contact": { ... } }`
6. **`DELETE /api/contacts/:id`**
   - Transactionally calls `cancelContactReminders` and deletes `recruiter_contacts` row (`recruiter_interactions` & `application_contacts` cascade; `job_applications` untouched).
   - Response `200`: `{ "message": "Recruiter contact deleted", "id": 1 }`
7. **`POST /api/contacts/:id/interactions`**
   - Body: `{ "interaction_type": 'call'|'email'|'meeting'|'message'|'follow_up', "summary": string (1..200), "notes"?: string (max 5000), "interaction_date"?: 'YYYY-MM-DD' (defaults to `getLocalDateInTimeZone(userTimezone)`), "application_id"?: positive int | null }`.
   - If `application_id` is provided, verifies ownership via `assertOwnedApplication`.
   - Transactionally inserts interaction AND updates `recruiter_contacts.last_contacted_at` if null or earlier than `interaction_date` (plus `updated_at`).
   - Response `201`: `{ "interaction": { ... }, "contact": { ... } }`
8. **`DELETE /api/contacts/:id/interactions/:interactionId`**
   - Scoped by `user_id` AND `contact_id` (`404 NOT_FOUND` if missing/unowned).
   - Response `200`: `{ "message": "Interaction deleted", "id": interactionId }`

#### Application-Contact Associations (`/api/applications`)
1. **`GET /api/applications/:id/contacts`** -> `200 { "contacts": [ ... ] }`
2. **`POST /api/applications/:id/contacts`** -> Body `{ "contact_id": number }`. Verifies both owned (`404` otherwise). Inserts/ignores in `application_contacts`. Returns `201 { "contacts": [ ... ] }`.
3. **`DELETE /api/applications/:id/contacts/:contactId`** -> Removes link scoped by `user_id` (`404` if app or link missing). Returns `200 { "message": "Contact association removed", "contacts": [ ... ] }`.
4. **Backwards-Compatible Application Detail/Create/Update Extensions**:
   - `GET /api/applications/:id`: keeps `{ application, history, documents }` and adds `contacts: [ ... ]`.
   - `POST /api/applications` & `PATCH /api/applications/:id`: accept optional `contact_ids?: number[]` (deduplicated positive integers). When omitted (`undefined`), existing behavior is 100% preserved. When provided, verifies all via `assertOwnedContactIds` (`404 NOT_FOUND` if unowned) and syncs `application_contacts` inside the transaction.

---

### 12.5 Frontend & CSS Contracts (Phase 4)

1. **Design System (`DESIGN_SYSTEM.md`, `tokens.css`, `global.css`) — Agent 2 (`designer`)**:
   - Contact status tokens & badge classes: `.badge-contact-active`, `.badge-contact-waiting_reply`, `.badge-contact-in_touch`, `.badge-contact-cold`, `.badge-contact-archived`.
   - CRM layout & timeline classes: `.contacts-grid`, `.contact-card`, `.interaction-list`, `.interaction-item`, `.follow-up-banner`.
2. **API Client (`frontend/src/api/client.js`) — Agent 3 (`frontend`)**:
   - Export `contactsApi`: `list(params)`, `upcoming(limit = 5)`, `getById(id)`, `create(data)`, `update(id, data)`, `remove(id)`, `addInteraction(id, data)`, `removeInteraction(id, interactionId)`.
   - Extend `applicationsApi`: `listContacts(id)`, `attachContact(id, contactId)`, `detachContact(id, contactId)`.
3. **Components & Pages — Agent 3 (`frontend`)**:
   - `ContactForm.jsx`: validated form for creating/editing recruiter contacts (`name`, `company`, `designation`, `email`, `phone`, `linkedin_url`, `status`, `next_follow_up_date`, `notes`, optional linked `application_ids`).
   - `ContactsPage.jsx` (`/contacts`): search, status filter, `Upcoming Follow-ups` toggle, `+ Add Contact` modal, contact cards with company/designation/status badge/next follow-up/last contacted/linked apps count, quick link to `/contacts/:id`, edit & delete confirmation.
   - `ContactDetailPage.jsx` (`/contacts/:id`): contact info, edit/delete actions, linked applications, **Log Interaction** form (`interaction_type`, `summary`, `interaction_date`, optional `application_id`, `notes`) + interaction timeline with delete.
   - `ApplicationForm.jsx`: optional **Linked Recruiter Contacts** checkboxes (`contact_ids`) when contacts exist (fetching `applicationsApi.listContacts` on edit; silently handling 404/empty in existing tests).
   - `ApplicationDetailPage.jsx`: **Recruiter Contacts** section (`res.contacts`) with attach dropdown, detach, and link to `/contacts/:id`.
   - `DashboardPage.jsx`: **Upcoming Follow-Ups** summary card (`contactsApi.upcoming(5)`) with link to `/contacts` and `/contacts/:id` (silently resilient if unmocked in existing tests).
   - `App.jsx` & `AppLayout.jsx`: add `/contacts` & `/contacts/:id` protected routes and sidebar link (`Contacts`).

---

## 13. Phase 5 — Role-Based Access Control (RBAC) & Admin Dashboard

Phase 5 adds non-destructive Role-Based Access Control (`candidate` vs `admin`), account suspension enforcement, an explicit local CLI admin provisioning utility, an admin audit log, and a protected `/api/admin` API + `/admin` UI while keeping all Phases 0–4 candidate data, APIs, and tests intact.

### 13.1 Non-Destructive Database Migration (`006_admin_rbac`)

#### Valid Enums
- **Valid `users.role` values**: `'candidate'`, `'admin'`
- **Valid `users.account_status` values**: `'active'`, `'suspended'`
- **Valid `admin_audit_logs.action` values**: `'PROVISION_ADMIN'`, `'ACTIVATE_USER'`, `'SUSPEND_USER'`, `'PROMOTE_USER'`, `'DEMOTE_USER'`, `'DELETE_USER'`

#### Schema Additions (`backend/src/db/schema.sql` & `backend/src/db/migrate.js`)
1. **`users` Columns** (added safely via `PRAGMA table_info(users)` + `ALTER TABLE` on existing DBs; included in `schema.sql` for fresh DBs):
   - `role TEXT NOT NULL DEFAULT 'candidate' CHECK (role IN ('candidate', 'admin'))`
   - `account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended'))`
   - All pre-existing users automatically default to `role = 'candidate'` and `account_status = 'active'`.
2. **`admin_audit_logs` Table**:
   ```sql
   CREATE TABLE IF NOT EXISTS admin_audit_logs (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     admin_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
     target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
     target_email TEXT NOT NULL DEFAULT '',
     action TEXT NOT NULL CHECK (action IN ('PROVISION_ADMIN', 'ACTIVATE_USER', 'SUSPEND_USER', 'PROMOTE_USER', 'DEMOTE_USER', 'DELETE_USER')),
     details TEXT NOT NULL DEFAULT '',
     created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
   );
   ```
3. **Indexes**:
   - `idx_users_role_status ON users(role, account_status)`
   - `idx_admin_audit_logs_created ON admin_audit_logs(created_at DESC, id DESC)`

#### Migration Guarantees (`006_admin_rbac`)
- `runMigrations(db)` sequentially checks `'001_initial_schema'` through `'006_admin_rbac'`.
- Existing Phases 0–4 databases upgrade non-destructively with zero data loss.

---

### 13.2 Security, RBAC & Admin Provisioning Rules

1. **Public Registration Locked to Candidate**:
   - `POST /api/auth/register` ALWAYS creates `role = 'candidate'` and `account_status = 'active'`. Any caller-supplied `role` or `account_status` is ignored/stripped and never elevates privileges.
2. **User Serialization (`sanitizeUser` in `authService.js`)**:
   - `USER_SELECT_COLUMNS` includes `role` and `account_status`.
   - `sanitizeUser(row)` returns `role: String(row.role || 'candidate')` and `account_status: String(row.account_status || 'active')` on `/register`, `/login`, `/me`, `/profile`, and `req.user` (still never returning `password_hash`).
3. **Suspended Account Enforcement (`loginUser` & `requireAuth`)**:
   - `loginUser` (`authService.js`) and `requireAuth` (`backend/src/middleware/auth.js`) MUST reject any user whose `account_status !== 'active'` with HTTP `403` (`AppError(403, 'ACCOUNT_SUSPENDED', 'Your account has been suspended. Contact an administrator.')`).
4. **Admin Authorization Middleware (`backend/src/middleware/admin.js`)**:
   - `export function requireAdmin(req, res, next)` checks `req.user?.role === 'admin'`; if not, forwards `new AppError(403, 'FORBIDDEN', 'Administrator access required')`.
5. **Self-Action & Last-Active-Admin Protection**:
   - An administrator MUST NOT suspend, demote, or delete their own account (`targetUserId === req.user.id` -> `409 CONFLICT` `'Administrators cannot suspend, demote, or delete their own account'`).
   - Before suspending an active admin (`active -> suspended`), demoting an active admin (`admin -> candidate`), or deleting an active admin, query `SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND account_status = 'active' AND id != ?`. If `count === 0`, reject with `409 CONFLICT` (`'Cannot suspend, demote, or delete the last active administrator'`).
6. **Explicit Local Admin Provisioning (`backend/src/db/provisionAdmin.js`)**:
   - Runnable via `npm run admin:provision -- --email admin@example.com --password StrongPassword123 [--name "System Admin"]`.
   - Exports `export async function provisionAdminUser(db, { email, password, name })` returning `{ user, created, auditLog }` so automated tests can invoke it directly.
   - Behavior:
     - Validates `email` and `password` (`>= 8` chars).
     - Inside `withTransaction`: if a user with `email` exists, promotes `role = 'admin'`, `account_status = 'active'`, updates `password_hash` (hashed with `bcryptjs` cost 10) and `name` (if provided); otherwise inserts a new user with `role = 'admin'`, `account_status = 'active'`.
     - Records a `'PROVISION_ADMIN'` row in `admin_audit_logs`.
7. **Admin Privacy Boundaries**:
   - Admin endpoints MUST NEVER expose `password_hash`, private uploaded `documents` or files, application `notes`, interview `questions`/`feedback`, or recruiter `contact` emails/phones. Admin endpoints expose only aggregate platform counts, user metadata, activity counts, and `admin_audit_logs`.

---

### 13.3 REST API Contracts (`/api/admin`) — All Require `requireAuth` + `requireAdmin`

Mounted in `backend/src/app.js` via `app.use('/api/admin', adminRoutes);`.

1. **`GET /api/admin/stats`**
   - Response `200`:
     ```json
     {
       "stats": {
         "totalUsers": 10,
         "activeUsers": 9,
         "suspendedUsers": 1,
         "adminUsers": 1,
         "candidateUsers": 9,
         "totalApplications": 42,
         "applicationsByStatus": {
           "Saved": 5,
           "Applied": 15,
           "Interviewing": 10,
           "Offer": 3,
           "Rejected": 7,
           "Withdrawn": 2
         },
         "totalInterviews": 14,
         "totalDocuments": 18,
         "totalContacts": 12,
         "totalReminders": 20
       }
     }
     ```
2. **`GET /api/admin/users`**
   - Query params: `search?` (LIKE on `name`, `email`), `role?` (`'candidate'|'admin'`), `account_status?` (`'active'|'suspended'`), `page?` (int >= 1, default `1`), `limit?` (int 1..100, default `20`).
   - Ordered `created_at DESC, id DESC`.
   - Response `200`:
     ```json
     {
       "users": [
         {
           "id": 2,
           "name": "Alex Rivera",
           "email": "alex@example.com",
           "role": "candidate",
           "account_status": "active",
           "timezone": "Asia/Kolkata",
           "created_at": "2026-12-21T19:00:00.000Z",
           "updated_at": "2026-12-21T19:00:00.000Z",
           "applicationsCount": 6,
           "interviewsCount": 2,
           "contactsCount": 3,
           "lastActivityAt": "2026-12-21T20:10:00.000Z"
         }
       ],
       "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
     }
     ```
3. **`PATCH /api/admin/users/:id/status`**
   - Body: `{ "account_status": "active" | "suspended", "reason"?: string (max 300) }`.
   - Enforces self-protection & last-active-admin protection (`409 CONFLICT`), `404 NOT_FOUND` if user missing.
   - Transactionally updates `users.account_status` + `updated_at` and writes `'SUSPEND_USER'` or `'ACTIVATE_USER'` to `admin_audit_logs`.
   - Response `200`: `{ "user": { ... }, "auditLog": { ... } }`
4. **`PATCH /api/admin/users/:id/role`**
   - Body: `{ "role": "candidate" | "admin", "reason"?: string (max 300) }`.
   - Enforces self-protection & last-active-admin protection (`409 CONFLICT`), `404 NOT_FOUND` if user missing.
   - Transactionally updates `users.role` + `updated_at` and writes `'PROMOTE_USER'` or `'DEMOTE_USER'` to `admin_audit_logs`.
   - Response `200`: `{ "user": { ... }, "auditLog": { ... } }`
5. **`DELETE /api/admin/users/:id`**
   - Enforces self-protection & last-active-admin protection (`409 CONFLICT`), `404 NOT_FOUND` if user missing.
   - Also cleans up any stored document files on disk for that user's `document_versions` in `uploadDir` (via `resolveSafeUploadPath`) after DB cascade delete!
   - Transactionally inserts `'DELETE_USER'` audit log (capturing `target_email`, `target_user_id: null` after delete or preserving `target_email` cleanly via `ON DELETE SET NULL`) and deletes the user row (cascading all user-owned data).
   - Response `200`: `{ "message": "User account deleted", "id": 2, "auditLog": { ... } }`
6. **`GET /api/admin/audit-logs`**
   - Query params: `action?` (`PROVISION_ADMIN|ACTIVATE_USER|SUSPEND_USER|PROMOTE_USER|DEMOTE_USER|DELETE_USER`), `page?` (default `1`), `limit?` (1..100, default `25`).
   - Joined with `admin.email` / `admin.name` (`LEFT JOIN users admin ON admin.id = l.admin_user_id`).
   - Ordered `l.created_at DESC, l.id DESC`.
   - Response `200`: `{ "logs": [ ... ], "pagination": { "page": 1, "limit": 25, "total": 1, "totalPages": 1 } }`

---

### 13.4 Frontend & CSS Contracts (Phase 5)

1. **Design System (`DESIGN_SYSTEM.md`, `tokens.css`, `global.css`) — Agent 2 (`designer`)**:
   - Role & account status badge tokens/classes: `.badge-role-admin`, `.badge-role-candidate`, `.badge-account-active`, `.badge-account-suspended`, `.admin-stats-grid`, `.audit-log-table`, `.admin-actions-cell`.
2. **API Client (`frontend/src/api/client.js`) — Agent 3 (`frontend`)**:
   - Export `adminApi`: `stats()`, `users(params)`, `updateUserStatus(id, data)`, `updateUserRole(id, data)`, `deleteUser(id)`, `auditLogs(params)`.
3. **Admin Route, Sidebar & Page (`App.jsx`, `AppLayout.jsx`, `AdminPage.jsx`) — Agent 3 (`frontend`)**:
   - `AppLayout.jsx`: Show `"Admin"` link (`to: '/admin'`) in sidebar ONLY when `user?.role === 'admin'`.
   - `App.jsx`: Add `<AdminRoute />` guard checking `user?.role === 'admin'` (redirecting non-admins cleanly to `/dashboard`) around `/admin` (`<AdminPage />`).
   - `AdminPage.jsx` (`/admin`):
     - Platform overview KPI cards (`totalUsers`, `activeUsers`, `suspendedUsers`, `totalApplications`, `totalInterviews`, `totalDocuments`, `totalContacts`, `totalReminders`) + applications-by-status breakdown.
     - Users management table: search, role filter, account status filter, pagination, role toggle (`Promote to Admin` / `Demote to Candidate`), status toggle (`Suspend` / `Activate`), and `Delete User` with confirmation modal (self-row actions disabled cleanly).
     - Recent Admin Audit Logs table with action filter and pagination.

---

## 14. Phase 6 — CSV & PDF Report Exports

Phase 6 adds RFC 4180 formula-injection-safe CSV exports and executive `pdfkit` PDF reports for job applications, interviews, and analytics, strictly scoped to the authenticated user (`WHERE user_id = req.user.id`), with zero database schema changes and zero impact on Phases 0–5 endpoints or tests.

### 14.1 Dependencies & Core Export Utilities

1. **`pdfkit` Dependency (`backend/package.json`)**:
   - Add `"pdfkit": "^0.15.0"` (pure-JS PDF generation, zero native C++ build tools required on Windows).
2. **Formula-Injection-Safe CSV Utility (`backend/src/utils/csv.js` — owned by `auth`)**:
   - `export function sanitizeCsvCell(value)`
     - Converts `null`/`undefined` to `''`. For arrays/objects, serializes cleanly; for booleans/numbers/strings, converts to string.
     - **Formula Injection Neutralization**: If the string matches `/^[\t\r ]*[=+\-@\t\r]/`, prefix a single quote `'` before the value (`"'" + str`) so Excel / LibreOffice / Google Sheets cannot execute formulas (`=cmd|...`, `=SUM(...)`, `+1+1`, `-1+1`, `@SUM(...)`, `\t=`, `\r=`).
   - `export function escapeCsvField(value)`
     - Applies `sanitizeCsvCell(value)`, then wraps in double quotes `"..."` (doubling internal `"` as `""`) whenever the sanitized value contains `,`, `"`, `\r`, `\n`, or `'`.
   - `export function toCsv(columns, rows)`
     - `columns`: array of `{ key: string, header: string }` (or header strings + row arrays).
     - Always outputs the UTF-8 header row (`\r\n` CRLF line endings per RFC 4180), even when `rows` is empty (`0` data rows).
3. **PDF Generation (`backend/src/services/exportService.js` — owned by `analytics`)**:
   - Uses `pdfkit` (`PDFDocument`) buffering into a `Promise<Buffer>` so controllers send clean HTTP responses with exact `Content-Length` / headers and clean error forwarding.
   - Standard layout for every PDF report:
     - Header banner: `"Job Track Pro — <Report Title>"`
     - Metadata block: Candidate `name`, `email`, `timezone`, generated timestamp in user's timezone (`YYYY-MM-DD HH:MM`), and active filter summary (`from_date`, `to_date`, `status`, `interview_type`, `company`, `months`).
     - Executive KPI summary strip (totals & rates/counts for the filtered dataset).
     - Structured multi-row sections/tables with automatic page-break handling (`doc.addPage()`) and page numbers.
     - Graceful empty-dataset notice (`"No records matched the selected filters."`) when 0 rows match.
   - **Privacy & Security**: Exported CSVs and PDFs MUST NEVER include `password_hash`, JWTs, or other users' data.

---

### 14.2 REST API Contracts (`/api/exports`) — All Require `requireAuth`

Mounted in `backend/src/app.js` at `/api/exports` via `app.use('/api/exports', exportRoutes);`.
All endpoints scope every query strictly by `WHERE user_id = req.user.id` and use `getLocalDateInTimeZone(req.user.timezone)` for default report filename dates (`YYYY-MM-DD`).

#### Common Optional Query Filters (`backend/src/validators/exportSchemas.js`)
- `from_date?`: valid `YYYY-MM-DD` calendar date
- `to_date?`: valid `YYYY-MM-DD` calendar date (superRefine validates `from_date <= to_date` when both provided, else `400 VALIDATION_ERROR`)
- `company?`: optional trimmed string (max 150, case-insensitive `LIKE` escaped)
- `status?`:
  - For applications exports: `'Saved' | 'Applied' | 'Interviewing' | 'Offer' | 'Rejected' | 'Withdrawn'`
  - For interviews exports: `'upcoming' | 'completed' | 'missed' | 'cancelled'`
- `interview_type?` (interviews exports only): `'phone' | 'video' | 'technical' | 'behavioral' | 'hr' | 'final'`
- `months?` (analytics exports only): integer `1..24` (default `6`)

#### Endpoints
1. **`GET /api/exports/applications.csv`**
   - Filters `job_applications` by `user_id = ?`, `status?`, `company?`, and `COALESCE(applied_date, substr(created_at, 1, 10))` between `from_date` and `to_date`.
   - Headers: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="jobtrack-applications-<YYYY-MM-DD>.csv"`, `X-Content-Type-Options: nosniff`.
   - Columns: `ID`, `Company`, `Role Title`, `Status`, `Applied Date`, `Work Mode`, `Location`, `Salary Min`, `Salary Max`, `Source`, `Job URL`, `Notes`, `Created At`, `Updated At`.
2. **`GET /api/exports/applications.pdf`**
   - Same filters as `.csv`.
   - Headers: `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="jobtrack-applications-report-<YYYY-MM-DD>.pdf"`, `X-Content-Type-Options: nosniff`.
   - Content: Candidate & filter summary, status breakdown for filtered applications, and structured application table.
3. **`GET /api/exports/interviews.csv`**
   - Filters `interviews` joined with `job_applications` by `i.user_id = ?`, `i.status?`, `i.interview_type?`, `ja.company LIKE ?`, and `i.scheduled_date` between `from_date` and `to_date`.
   - Headers: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="jobtrack-interviews-<YYYY-MM-DD>.csv"`, `X-Content-Type-Options: nosniff`.
   - Columns: `ID`, `Company`, `Role Title`, `Interview Type`, `Status`, `Scheduled Date`, `Scheduled Time`, `Duration (Min)`, `Interviewer`, `Location / Link`, `Checklist Progress`, `Questions`, `Feedback`, `Notes`. (`Checklist Progress` formats as `"<done>/<total> (<labels>)"` or `"0/0"`.)
4. **`GET /api/exports/interviews.pdf`**
   - Same filters as `interviews.csv`.
   - Headers: `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="jobtrack-interviews-report-<YYYY-MM-DD>.pdf"`, `X-Content-Type-Options: nosniff`.
5. **`GET /api/exports/analytics.csv`**
   - Reuses `getAnalyticsSummary`, `getAnalyticsDistribution`, and `getAnalyticsTrends(db, userId, { months })` (keeping `analyticsService.js` untouched!).
   - Headers: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="jobtrack-analytics-<YYYY-MM-DD>.csv"`, `X-Content-Type-Options: nosniff`.
   - Structured multi-section CSV (`Section,Category,Metric / Period,Count / Value,Extra`) covering Summary KPIs, Status Distribution, Work Modes, and Monthly Trends (all cells formula-sanitized).
6. **`GET /api/exports/analytics.pdf`**
   - Same analytics data (`months` window).
   - Headers: `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="jobtrack-analytics-report-<YYYY-MM-DD>.pdf"`, `X-Content-Type-Options: nosniff`.
   - Content: Executive Analytics Report covering KPIs, conversion rates, status distribution, work modes, and monthly trend table.

---

### 14.3 Frontend & CSS Contracts (Phase 6)

1. **CSS Styles (`frontend/src/styles/global.css`, `DESIGN_SYSTEM.md`) — Agent 2 (`designer`)**:
   - `.export-actions` (clean flex row of export buttons with wrap on mobile `<= 640px`) and `.export-filter-dates` (compact inline `From` / `To` date inputs in toolbars).
2. **API Client (`frontend/src/api/client.js`) — Agent 3 (`frontend`)**:
   - Export `exportsApi` using authenticated `fetch` + `Authorization: Bearer <token>` and `Content-Disposition` filename extraction (`downloadBlob` helper):
     - `downloadApplicationsCsv(params)` -> `/api/exports/applications.csv`
     - `downloadApplicationsPdf(params)` -> `/api/exports/applications.pdf`
     - `downloadInterviewsCsv(params)` -> `/api/exports/interviews.csv`
     - `downloadInterviewsPdf(params)` -> `/api/exports/interviews.pdf`
     - `downloadAnalyticsCsv(params)` -> `/api/exports/analytics.csv`
     - `downloadAnalyticsPdf(params)` -> `/api/exports/analytics.pdf`
   - Trigger browser download cleanly via `URL.createObjectURL(blob)` + anchor click + `URL.revokeObjectURL`.
3. **Pages — Agent 3 (`frontend`)**:
   - `ApplicationsPage.jsx`: Add optional `from_date` / `to_date` filter inputs (`.export-filter-dates`) and `Export CSV` / `Export PDF` buttons forwarding active `status`, `search` (as `company` if non-empty or keep `company` filter clear—wait: if `debouncedSearch` is typed, only forward `company` if explicitly filtering by company OR pass `company: debouncedSearch` if user wants filtered export? Wait: `ApplicationsPage` searches across company/role/location/notes, whereas `exportSchemas` has `company?`! Even better: forward `status`, `from_date`, `to_date`, and if `debouncedSearch` is set, either pass `company: debouncedSearch` or let `exportSchemas` accept `search?` too! Wait: let's check `#210`: `ApplicationsPage.jsx`: "forwarding active `status`, `search`/`company`, and optional date-range filters `from_date` / `to_date` in toolbar!". Adding optional `search?` alongside `company?` in `exportSchemas.js` / `exportService.js` makes `ApplicationsPage` and `InterviewsPage` search boxes 100% consistent with exports!).
   - `InterviewsPage.jsx`: Add optional `from_date` / `to_date` inputs and `Export CSV` / `Export PDF` buttons forwarding active `status`, `interview_type`, `search`, `from_date`, `to_date`.
   - `AnalyticsPage.jsx`: Add `Export CSV` / `Export PDF` buttons forwarding `months`.
   - `DashboardPage.jsx`: Add quick export buttons (`Export Analytics PDF`, `Export Applications CSV`) in header or quick-actions bar.
   - All export actions show loading/disabled state while downloading and display clear error banners on failure.

### 14.4 Locked Phase 0–5 Files
No database schema changes (`database` untouched) and no changes to `applications` backend modules (`applicationService.js`, `interviewService.js`, `analyticsService.js`, `authService.js`, `adminService.js`, etc. remain locked).
