# Job Track Pro — Presentation Deployment Guide

This guide covers the simplest free deployment options for **Job Track Pro** (Phases 0–6 complete: Auth/RBAC, Job Applications CRUD + Kanban/Table, Analytics, Interviews Calendar, Reminders & Notifications, Document Library, Recruiter CRM, Admin Dashboard, and CSV/PDF Exports).

---

## 1. Demo Credentials (Non-Sensitive Sample Data)

Created idempotently by `npm run demo:seed` (or automatically on startup with `npm run start:presentation`):

| Role | Email | Password | Notes |
|---|---|---|---|
| **Candidate (Demo)** | `demo.candidate@jobtrack.local` | `DemoTrack#2026` | Preloaded with 5 sample applications, 2 interviews, 2 sample documents (PDF/TXT), 1 recruiter contact + interaction, and an unread notification (`Asia/Kolkata`). |
| **Administrator (Demo)** | `demo.admin@jobtrack.local` | `AdminTrack#2026` | Grants access to `/admin` (platform stats, user management, audit logs). |

> You can override these defaults with `DEMO_CANDIDATE_PASSWORD` and `DEMO_ADMIN_PASSWORD` environment variables before running `npm run demo:seed`. Never delete or overwrite existing user accounts—`seedDemo.js` skips seeding if `demo.candidate@jobtrack.local` already exists.

---

## 2. Simplest Free Cloud Deployment (Single Service on Render Free Tier)

Express is configured (`SERVE_FRONTEND=true` in production) to serve the built React bundle (`frontend/dist`) directly alongside `/api/*`, eliminating CORS complexity and requiring only **one free web service**.

### Blueprint / Manual Render Settings
A ready-to-use [`render.yaml`](render.yaml) and [`.node-version`](.node-version) (`24.13.1`, required for built-in `node:sqlite`) are included at the repository root.

1. **Push to GitHub** *(only after you approve creating/pushing a git repo)*.
2. In **Render Dashboard** → **New +** → **Web Service** (or **Blueprint** using `render.yaml`), connect your repository and select the **Free** instance type:
   - **Runtime:** Node (`24.13.1` via `.node-version`)
   - **Build Command:** `npm run build`
   - **Start Command:** `npm run start:presentation` *(runs `db:init`, idempotently seeds demo accounts, and starts Express serving `frontend/dist`)*
   - **Health Check Path:** `/api/health`
3. **Required Environment Variables (Render Dashboard):**
   - `NODE_ENV=production`
   - `NODE_VERSION=24.13.1`
   - `SERVE_FRONTEND=true`
   - `JWT_SECRET=<generate a 32+ character random string>` *(required; server refuses to boot in production without it)*
   - `JWT_EXPIRES_IN=7d`
   - `DB_PATH=./data/jobtrack.db`
   - `UPLOAD_DIR=./data/uploads`
   - `EMAIL_ENABLED=false` *(recommended for presentation unless SMTP credentials are configured)*
   - `REMINDER_SCHEDULER_ENABLED=true`

### Important Free-Tier Persistence Caveat
- Render's **Free** web service tier uses an **ephemeral filesystem** (persistent disks require a paid plan). Data created during a live demo remains persisted while the instance is running, and `npm run start:presentation` automatically restores the demo dataset if the container restarts, **but live user-created registrations/uploads will reset across free-tier container restarts or redeploys**.
- If you want 100% persistent SQLite storage across restarts for free during your college presentation, run locally via **Section 3** below.

---

## 3. Instant Local Presentation Mode (Single Command, Persistent Disk)

From `c:\Users\Shreya\OneDrive\Desktop\JOBTRACK`:

```powershell
# 1. Build frontend production bundle (already built; re-run if edited)
npm run build:frontend

# 2. Initialize DB, seed demo accounts (non-destructive), and start production server
$env:NODE_ENV = "production"
$env:SERVE_FRONTEND = "true"
$env:JWT_SECRET = "local-presentation-secret-at-least-32-chars"
npm run start:presentation
```

Then open **`http://localhost:4000`** in your browser. Both the React SPA and all `/api/*` endpoints run from `http://localhost:4000`, persisted in `backend/data/jobtrack.db` and `backend/data/uploads/`.

*(For local dev mode with Vite hot-reload instead, run `npm run db:init`, then `npm run dev:backend` in terminal 1 and `npm run dev:frontend` in terminal 2, and open `http://localhost:5173`.)*

---

## 4. Alternative Split Deployment (Vercel Frontend + Render Backend)

If you prefer hosting `frontend/` on Vercel and `backend/` on Render separately:
- **Backend (Render):**
  - Root/Build: `npm --prefix backend install`
  - Start: `npm --prefix backend run db:init && npm --prefix backend run demo:seed && npm --prefix backend run start`
  - Env vars: `NODE_ENV=production`, `SERVE_FRONTEND=false`, `JWT_SECRET=<secret>`, `CORS_ORIGIN=https://<your-vercel-domain>.vercel.app`, `NODE_VERSION=24.13.1`
- **Frontend (Vercel):**
  - Root Directory: `frontend`
  - Build Command: `npm run build`
  - Output Directory: `dist`
  - Env var: `VITE_API_BASE_URL=https://<your-render-backend>.onrender.com/api`
