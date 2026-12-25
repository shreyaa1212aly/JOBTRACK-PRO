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
   - `DB_PATH=/var/data/jobtrack.db` *(persisted on the attached Render disk mounted at `/var/data`)*
   - `UPLOAD_DIR=/var/data/uploads`
   - `DATA_DIR=/var/data`
   - `EMAIL_ENABLED=true` *(set to `true` and configure real SMTP credentials below for live user registration & email ownership verification; demo `.local` accounts seeded by `start:presentation` are pre-seeded for offline presentation only)*
   - `SMTP_HOST=<e.g. smtp.resend.com or smtp.gmail.com>`
   - `SMTP_PORT=<465 for SSL or 587 for STARTTLS>`
   - `SMTP_SECURE=<true for port 465, false for port 587>`
   - `SMTP_USER=<SMTP username or 'resend'>`
   - `SMTP_PASS=<SMTP password / App Password / provider API key>`
   - `SMTP_FROM=Job Track Pro <no-reply@yourdomain.com>`
   - `EMAIL_VERIFICATION_OTP_EXPIRY_MINUTES=10`
   - `EMAIL_VERIFICATION_COOLDOWN_SECONDS=60`
   - `EMAIL_VERIFICATION_MAX_ATTEMPTS=5`
   - `REMINDER_SCHEDULER_ENABLED=true`
   - `AI_PROVIDER=gemini` *(required for AI Career Copilot & AI Interview Trainer)*
   - `AI_MODEL=gemini-3.5-flash-lite`
   - `GEMINI_API_KEY=<your Google Gemini API key>`
   - `GNANI_API_KEY=<your Gnani.ai Vachana API key for Voice STT/TTS>`
   - `GNANI_API_BASE_URL=https://api.vachana.ai`
   - `GNANI_STT_WS_URL=wss://api.vachana.ai/stt/v3/stream`
   - `GNANI_STT_TRANSPORT=stream`
   - `GNANI_STT_MODEL=prisma-v3.0`
   - `GNANI_STT_SAMPLE_RATE=16000`
   - `GNANI_TTS_MODEL=timbre-v3.0`
   - `GNANI_TTS_VOICE=Shivani`
   - `GNANI_TTS_SPEED=1`

### Persistent Storage, Backup & External Storage Trade-Offs
- [`render.yaml`](render.yaml) is configured for a **Render Starter Web Service (`plan: starter`) with a persistent disk mounted at `/var/data`** (`DATA_DIR=/var/data`, `DB_PATH=/var/data/jobtrack.db`, `UPLOAD_DIR=/var/data/uploads`). This prevents user accounts, OTP state, job applications, and uploaded resumes from being wiped on redeploys or restarts.
- Note: Render **Free** tier services do not support persistent disks and wipe local container filesystems on restarts.
- See **[docs/STORAGE_AND_BACKUP.md](docs/STORAGE_AND_BACKUP.md)** for full evaluation of Render persistent disks vs PostgreSQL + S3/R2 external storage, plus WAL-safe backup (`npm run db:backup`), restore (`npm run db:restore`), and migration instructions.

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
