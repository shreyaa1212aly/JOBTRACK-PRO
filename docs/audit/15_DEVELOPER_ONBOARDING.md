# 15 — Developer Onboarding Guide

Welcome to **Job Track Pro**. This guide teaches you how the codebase is organized, how data flows, how to run and test it locally, and how to safely add features.

---

## 1. What the Project Does

Job Track Pro is a full-stack career workspace for job seekers (plus an Admin oversight panel). Candidates track job applications across Table and Kanban views, schedule interviews with prep checklists, manage versioned resumes/cover letters, log recruiter interactions, receive timezone-aware reminders (in-app & email), export CSV/PDF reports, and use AI Career Copilot, AI Interview Trainer (Text & Voice), and AI Resume & Job Matcher.

---

## 2. How the System Is Structured

```text
JOBTRACK/
├── package.json        # Root scripts: install:all, db:init, dev:backend, dev:frontend, test:*, verify:integration
├── .env.example        # Environment variable template
├── backend/            # Node.js 24 ESM + Express + node:sqlite API
│   └── src/
│       ├── server.js   # Starts HTTP server + node-cron scheduler
│       ├── app.js      # Express createApp() factory + mounts 13 /api/* routers
│       ├── config/     # env.js (loads backend/.env then root .env)
│       ├── db/         # connection.js, schema.sql, migrate.js (001–010), seedDemo.js, provisionAdmin.js
│       ├── middleware/ # auth, admin, validate (Zod), upload, audioUpload, rateLimit, errorHandler
│       ├── routes/     # URL -> middleware -> controller wiring
│       ├── validators/ # Zod input & AI-output schemas
│       ├── controllers/# Thin HTTP adapters calling services
│       ├── services/   # All business logic, SQLite queries, AI/STT/TTS/SMTP clients
│       └── utils/      # ownership.js, timezone.js, csv.js
└── frontend/           # React 18 + React Router 6 + Vite 6 SPA
    └── src/
        ├── main.jsx    # Imports styles (tokens.css, global.css, glass.css) & mounts <App />
        ├── App.jsx     # Route table + ProtectedRoute + AdminRoute
        ├── api/        # client.js (all fetch calls + Bearer JWT + ApiError)
        ├── context/    # AuthContext.jsx, ToastContext.jsx
        ├── components/ # AppLayout, NotificationBell, GlowCard, Modal, feature modules
        ├── pages/      # 18 route pages
        └── utils/      # audioRecorder.js (16kHz mono PCM WAV recorder)
```

---

## 3. Where to Start Reading Code (Recommended Order)

1. `package.json` & `.env.example` — Understand scripts and configuration knobs.
2. `backend/src/server.js` → `backend/src/app.js` — See how the DB initializes, middleware stacks, and routers mount.
3. `backend/src/db/connection.js` & `backend/src/db/schema.sql` — Understand `DatabaseSync`, `withTransaction`, and all 18 tables.
4. `backend/src/middleware/auth.js` & `backend/src/middleware/errorHandler.js` — Understand JWT verification and standard `{ error: { code, message, details } }` responses.
5. One vertical slice end-to-end: `applicationRoutes.js` → `applicationSchemas.js` → `applicationController.js` → `applicationService.js`.
6. `frontend/src/App.jsx` → `frontend/src/context/AuthContext.jsx` → `frontend/src/api/client.js` → `frontend/src/pages/ApplicationsPage.jsx`.

---

## 4. How to Run Locally

**Prerequisites:** Node.js `v24.0.0+` (for built-in `node:sqlite`) and npm `v10+`.

```powershell
# 1. Install dependencies
npm run install:all

# 2. Configure backend/.env (copy from .env.example; SMTP required for real registration)
# Ensure DB_PATH=./data/jobtrack.db (resolved relative to backend/)

# 3. Initialize/migrate SQLite DB (backend/data/jobtrack.db)
npm run db:init

# 4. (Optional) Seed demo accounts (demo.candidate@jobtrack.local / demo.admin@jobtrack.local)
npm run demo:seed

# 5. Start backend (port 4000) and frontend (port 5173) in separate terminals
npm run dev:backend
npm run dev:frontend
```
Vite (`frontend/vite.config.js`) automatically proxies `/api/*` to `http://localhost:4000`.

### How to Debug
- **Backend:** Inspect `morgan` HTTP logs in Terminal 1. Set breakpoints with `node --inspect src/server.js` inside `backend/`. Inspect SQLite with a read-only Node snippet or SQLite viewer against `backend/data/jobtrack.db` (never `backend/backend/data/jobtrack.db`, which is an old artifact).
- **Frontend:** Use browser DevTools Network tab for `/api/*` responses and React DevTools for `AuthContext` / `ToastContext`. Check `localStorage.getItem('jobtrack_token')` and `sessionStorage` (`jobtrack_copilot_messages_<id>`).

---

## 5. How to Add a New Feature Safely

1. **Database (`backend/src/db/`):** Add a new idempotent migration constant & block (`011_<feature>`) in `migrate.js` AND update `schema.sql` to stay in sync.
2. **Backend Vertical Slice:**
   - Validator in `backend/src/validators/<feature>Schemas.js`
   - Service in `backend/src/services/<feature>Service.js` — always scope queries by `WHERE user_id = ?`, return `404 NOT_FOUND` on unowned IDs, and use `withTransaction(db, ...)` for multi-statement writes (never perform network I/O inside `withTransaction`).
   - Controller in `backend/src/controllers/<feature>Controller.js`
   - Router in `backend/src/routes/<feature>Routes.js` with `router.use(requireAuth)` and mount in `backend/src/app.js`.
3. **Frontend:**
   - Add API methods in `frontend/src/api/client.js` matching the exact backend JSON property names.
   - Add page/components using CSS tokens from `tokens.css` (`--text-primary`, `--text-secondary`, `--text-muted`, etc.), `GlowCard`, `Modal`, and `useToast()`.
   - Register route in `frontend/src/App.jsx` and sidebar link in `AppLayout.jsx`.

---

## 6. How to Write & Run Tests

- **Backend Tests (`npm run test:backend`):** Add `backend/tests/<feature>.test.js` using `node:test`, `supertest`, `initDatabase(':memory:')`, and injected test doubles (`emailTransport`, `providerOptions`, `sttOptions`). Never hit live external APIs or `backend/data/jobtrack.db` in tests.
- **Frontend Tests (`npm run test:frontend`):** Add tests in `frontend/tests/` using `vitest` + `@testing-library/react`. **Crucial rule:** Ensure `fetch` mocks use the exact JSON field names returned by real backend services (e.g., `company`, not `company_name`; `name` + `latestVersion.original_filename` on document lists).
- **Integration & Build Verification:**
  ```powershell
  npm run test:backend
  npm run test:frontend
  npm run verify:integration
  npm run build:frontend
  ```

---

## 7. Deployment Overview

- **Split Production (`render.yaml` + `frontend/vercel.json`):**
  - Frontend deploys from `frontend/` to Vercel (`VITE_API_BASE_URL=https://<render-app>/api`).
  - Backend deploys to Render (`SERVE_FRONTEND=false`, `CORS_ORIGIN=https://<vercel-app>`). Ensure `JWT_SECRET`, `EMAIL_ENABLED=true`, SMTP variables, `GEMINI_API_KEY`, and `GNANI_API_KEY` are set in Render.
- **Single-Service Local/Cloud Presentation:** Set `NODE_ENV=production`, `SERVE_FRONTEND=true`, run `npm run build:frontend`, then `npm run start:presentation` (serves SPA + API on port `4000`).
