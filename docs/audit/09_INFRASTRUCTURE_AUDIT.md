# 09 — Infrastructure, DevOps & Deployment Audit

---

## 1. Local Development & Production Architectures

### 1.1 Local Development Architecture
- **Backend (`npm run dev:backend`):** Runs `node --watch-path=src src/server.js` on `http://0.0.0.0:4000`, reading `backend/.env` then root `.env`. Initializes `backend/data/jobtrack.db` (SQLite WAL) and `backend/data/uploads/`.
- **Frontend (`npm run dev:frontend`):** Runs Vite dev server (`frontend/vite.config.js`) on `http://localhost:5173`, proxying `/api/*` to `http://localhost:4000`.
- **Local Single-Service Presentation (`npm run start:presentation`):** Runs `npm run db:init && npm run demo:seed && npm run start:backend`. If `SERVE_FRONTEND=true` (default when `NODE_ENV=production`), Express serves `frontend/dist/`.

### 1.2 Build & Deployment Pipeline
- **CI/CD (`gh` CLI check):** **None configured.** Zero `.github/workflows/*.yml` files, zero GitHub Actions runs, zero PRs/Issues on `shreyaa1212aly/JOBTRACK-PRO`.
- **Split Cloud Deployment (`render.yaml` + `frontend/vercel.json`, commit `fdcb986`):**
  - **Frontend (Vercel):** Uses `frontend/vercel.json` SPA rewrite (`/(.*) -> /index.html`). Requires `VITE_API_BASE_URL` env var pointing to Render backend `/api`.
  - **Backend (Render Free Tier via `render.yaml`):**
    - `runtime: node`, `NODE_VERSION: 24.13.1` (also `.node-version` at root)
    - `buildCommand: npm --prefix backend ci --omit=dev`
    - `startCommand: npm run start:presentation`
    - `healthCheckPath: /api/health`
    - `CORS_ORIGIN: https://jobtrackpro-xi.vercel.app`, `SERVE_FRONTEND: "false"`

```mermaid
flowchart LR
  Dev["Local Repo (No CI/CD)"] -->|"Git Push (Manual)"| GH["GitHub (main)"]
  GH -->|"Auto-Deploy Static SPA"| Vercel["Vercel CDN (frontend/dist)"]
  GH -->|"Auto-Deploy Web Service"| Render["Render Free Tier (Node 24.13.1)"]
  Render --> Disk["Ephemeral Local Disk (jobtrack.db + uploads)"]
```

---

## 2. Environment Variable Reference (Names & Purposes Only)

| Variable | Scope | Purpose |
|---|---|---|
| `HOST`, `PORT`, `NODE_ENV` | Backend | Bind host (`0.0.0.0`), HTTP port (`4000`), runtime mode (`development`/`production`/`test`) |
| `CORS_ORIGIN` | Backend | Comma-separated allowed frontend origin(s) (wildcard `*` rejected) |
| `SERVE_FRONTEND` | Backend | Serve `frontend/dist` from Express (`true` in production unless explicitly `false`) |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Backend | HS256 signing secret (required in `production`) & TTL (`7d`) |
| `DB_PATH` | Backend | SQLite path resolved relative to `backend/` (or `:memory:`) |
| `UPLOAD_DIR`, `MAX_DOCUMENT_SIZE_MB` | Backend | Document upload storage path & size limit (`5` MB) |
| `VITE_API_BASE_URL` | Frontend | Build-time API base URL baked into Vite bundle (`/api` locally) |
| `EMAIL_ENABLED`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Backend | SMTP delivery toggle & credentials for OTP & reminder emails |
| `EMAIL_VERIFICATION_OTP_EXPIRY_MINUTES`, `EMAIL_VERIFICATION_COOLDOWN_SECONDS`, `EMAIL_VERIFICATION_MAX_ATTEMPTS`, `APP_BASE_URL` | Backend | OTP verification lifecycle parameters & app URL |
| `REMINDER_CRON_SCHEDULE`, `REMINDER_SCHEDULER_ENABLED` | Backend | `node-cron` cadence (`*/1 * * * *`) & enable flag |
| `AI_PROVIDER`, `AI_MODEL`, `GEMINI_API_KEY`, `AI_TIMEOUT_MS`, `AI_MAX_OUTPUT_TOKENS`, `AI_RATE_LIMIT_WINDOW_MS`, `AI_RATE_LIMIT_MAX_REQUESTS` | Backend | Google Gemini provider config, timeouts, token cap, per-user rate limits |
| `GNANI_API_KEY`, `GNANI_API_BASE_URL`, `GNANI_STT_WS_URL`, `GNANI_STT_TRANSPORT`, `GNANI_STT_MODEL`, `GNANI_STT_LANGUAGE`, `GNANI_STT_SAMPLE_RATE`, `GNANI_STT_FORMAT` | Backend | Gnani.ai Vachana Speech-to-Text WebSocket & REST config |
| `GNANI_TTS_MODEL`, `GNANI_TTS_VOICE`, `GNANI_TTS_LANGUAGE`, `GNANI_TTS_SPEED`, `GNANI_TTS_SAMPLE_RATE` | Backend | Gnani.ai Vachana Text-to-Speech config |
| `STT_TIMEOUT_MS`, `TTS_TIMEOUT_MS`, `STT_MAX_AUDIO_MB`, `STT_MAX_DURATION_SECONDS`, `STT_RATE_LIMIT_WINDOW_MS`, `STT_RATE_LIMIT_MAX_REQUESTS` | Backend | Voice timeouts, payload caps (`2` MB / `30`s), and per-user rate limits |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | CLI | Optional env inputs for `provisionAdmin.js` |
| `DEMO_CANDIDATE_PASSWORD`, `DEMO_ADMIN_PASSWORD` | CLI | Optional password overrides for `seedDemo.js` |

*(Observed in `backend/.env` locally without reading values: contains `GEMINI_API_KEY`, `AI_*`, `GNANI_*`, and `SMTP_*` keys; lacks `JWT_SECRET`, `DB_PATH`, `PORT`, `CORS_ORIGIN`, `EMAIL_ENABLED`, relying on `env.js` defaults in dev.)*

---

## 3. Infrastructure Risks & Bottlenecks

1. **Data Loss on Render Free Tier (`render.yaml`):** Render Free web services do not persist local disk across restarts/deploys. Both `jobtrack.db` and `data/uploads/` are wiped on redeploy or spin-down eviction, and `start:presentation` re-runs `demo:seed` every boot.
2. **Registration Broken in `render.yaml`:** `EMAIL_ENABLED: "false"` disables email verification, blocking new signups (`503`). Additionally, `GEMINI_API_KEY` and `GNANI_API_KEY` are absent from `render.yaml` (must be added manually in Render dashboard).
3. **No Containerization / Health-Deep Checks / Backups:** No `Dockerfile`, no automated SQLite backup (`VACUUM INTO` / S3 snapshot), no log aggregation (relies on `morgan('dev')` stdout), and no error monitoring (e.g., Sentry).
4. **No CI/CD Quality Gates:** Zero GitHub Actions workflows run tests or builds on push/PR; `feat/ai-interview-trainer` contains extensive uncommitted changes locally.
5. **Relative Path Footgun (`DB_PATH`):** `resolveDbPath` resolves relative to `backend/`. Passing `DB_PATH=./backend/data/jobtrack.db` previously created `backend/backend/data/jobtrack.db` (still present on disk).
