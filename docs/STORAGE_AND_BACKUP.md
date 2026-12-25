# Persistent Storage, Backup, Restore & Migration Guide

This document addresses **TD-06** from `docs/audit/12_TECHNICAL_DEBT.md` and `docs/audit/09_INFRASTRUCTURE_AUDIT.md`: preventing SQLite database and uploaded resume loss across container restarts/redeploys on Render without breaking local development.

---

## 1. Storage Architecture Overview

Job Track Pro uses:
1. **SQLite (`node:sqlite` in WAL mode)** for relational state (`users`, `email_verifications`, `job_applications`, `interviews`, `reminders`, `documents`, `document_versions`, `recruiter_contacts`, `copilot_interactions`, `interview_sessions`, `resume_matches`, `admin_audit_logs`).
2. **Disk-backed Document Storage** (`multer.diskStorage` + UUID filenames referenced by `document_versions.stored_filename`).

Path resolution lives in `backend/src/config/storage.js` (shared by `env.js` and `db/connection.js`):

| Environment Variable | Local Development Default | Production / Render Default | Precedence |
|---|---|---|---|
| `DATA_DIR` | Unset (`backend/data`) | `/var/data` (Render Persistent Disk mount) | Base directory for both DB and uploads when `DB_PATH`/`UPLOAD_DIR` are unset |
| `DB_PATH` | `backend/data/jobtrack.db` | `/var/data/jobtrack.db` | Explicit path (or `:memory:` in tests) overrides `DATA_DIR` |
| `UPLOAD_DIR` | `backend/data/uploads` | `/var/data/uploads` | Explicit path overrides `DATA_DIR` |

At server startup (`backend/src/server.js`), `ensureStorageReady()` creates parent/upload directories and performs a non-destructive write probe so a missing or read-only volume fails fast with an explicit error. On `SIGINT`/`SIGTERM`, `closeDb()` executes `PRAGMA wal_checkpoint(TRUNCATE)` before closing SQLite so WAL frames flush cleanly to the `.db` file.

---

## 2. Evaluation: Render Persistent Disks vs. External Storage

| Option | Fit with Current Stack | Cost / Plan Requirement | Scaling & Zero-Downtime Behavior | Data Loss Risk |
|---|---|---|---|---|
| **Render Persistent Disk (`/var/data`) + SQLite WAL** *(Selected for Blueprint)* | **Direct fit** — zero rewrite of synchronous `node:sqlite` queries, transactions, or `fs` document streaming | Requires **Render Starter** plan (`plan: starter`) + `$0.25/GB/mo` disk (`1 GB` configured in `render.yaml`) | **Single instance only** (`numInstances: 1`). Render detaches/reattaches the disk during deploy (brief downtime, zero data loss). Cannot horizontally scale across multiple web containers. | **Low** (persists across restarts/redeploys; requires scheduled external backups against disk corruption) |
| **Render Free Tier Ephemeral Disk** *(Previous state — unsafe)* | Works only for ephemeral demos | Free (`$0/mo`) | Ephemeral root filesystem wiped on every redeploy, sleep/eviction, or host rotation | **Critical** — wipes all registered users, applications, and uploaded resumes |
| **Managed PostgreSQL (Neon / Supabase / Render Postgres) + Object Storage (S3 / Cloudflare R2 / Supabase Storage)** *(Future Scale Target)* | Requires replacing synchronous `node:sqlite` queries with async `pg` / ORM + streaming uploads/downloads to S3/R2 | Free tiers available (with connection/egress limits) | Supports **multiple web instances**, zero-downtime rolling deploys, and independent DB point-in-time recovery | **Lowest** — decouples compute containers completely from state |

### Why Render Persistent Disk Was Chosen Now
- Preserves 100% compatibility with existing local development (`backend/data/`) and synchronous `node:sqlite` transactions with minimal deployment blast radius.
- Immediately eliminates data loss across Render restarts and redeploys via `render.yaml` (`plan: starter`, `disk.mountPath: /var/data`).
- Does **not** preclude migrating to PostgreSQL + S3/R2 later if multi-instance horizontal scaling becomes necessary.

---

## 3. Backup & Restore Procedures

Because SQLite runs in **WAL mode (`PRAGMA journal_mode = WAL`)**, simply copying `jobtrack.db` while the server is running can miss uncommitted pages in `jobtrack.db-wal`. Always use the provided WAL-safe backup utility (`backend/src/db/backup.js`).

### Creating a Consistent Backup (Local or Render Shell)

```bash
# Default target: <dirname(DB_PATH)>/backups/jobtrack-backup-<timestamp>/
npm run db:backup

# Explicit backup destination directory:
npm run db:backup -- /tmp/jobtrack-snapshot-2026-12-25
```

What `createStorageBackup` does:
1. Opens the SQLite DB with `busy_timeout = 5000` and checkpoints WAL (`PRAGMA wal_checkpoint(TRUNCATE)`).
2. Runs `VACUUM INTO '<backup>/jobtrack.db'` to produce an atomic, self-contained SQLite snapshot.
3. Verifies the snapshot with `PRAGMA integrity_check`.
4. Copies all files from `UPLOAD_DIR` into `<backup>/uploads/` and writes `manifest.json`.

> **Render Production Tip:** Because `/var/data` backups on the same disk do not protect against underlying volume failure, periodically download backup bundles from Render SSH or upload compressed archives from a cron/Render Shell session to off-site object storage (e.g., S3/R2):
> `tar -czf /tmp/jobtrack-backup.tar.gz -C /tmp jobtrack-snapshot && aws s3 cp /tmp/jobtrack-backup.tar.gz s3://<your-backup-bucket>/`

### Restoring from a Backup

Stop the running API process (or run `restoreStorageBackup` cleanly while no other connections hold locks), then run:

```bash
npm run db:restore -- /path/to/jobtrack-snapshot-dir
```

What `restoreStorageBackup` does:
1. Validates `manifest.json` exists and runs `PRAGMA integrity_check` on the backup DB **before** modifying target files.
2. Removes stale `-wal` / `-shm` sidecars for the target `DB_PATH`.
3. Atomically copies the verified snapshot into `DB_PATH` and syncs uploaded documents back into `UPLOAD_DIR`.

---

## 4. Migration Runbooks

### A. Migrating an Existing Local Database to Render Persistent Disk (`/var/data`)

1. Ensure the target Render service has `plan: starter` and the `jobtrack-data` disk mounted at `/var/data` (configured in `render.yaml`).
2. Create a clean local snapshot (never copy open `.db-wal`/`.db-shm` files directly):
   ```bash
   npm run db:backup -- ./tmp-render-migration
   ```
3. Archive `./tmp-render-migration`, upload it to your Render service (or pull via secure temporary URL / Render Shell), then run inside Render Shell after pausing traffic or before first seed:
   ```bash
   DATA_DIR=/var/data npm run db:restore -- /tmp/tmp-render-migration
   npm --prefix backend run db:init
   ```
4. Remove temporary snapshot archives and restart the Render service so Express starts cleanly against `/var/data/jobtrack.db` and `/var/data/uploads`.

### B. Future Migration Path: SQLite + Disk → PostgreSQL + S3 / Cloudflare R2

If Job Track Pro grows beyond a single Render instance or needs zero-downtime rolling deploys:
1. **Database Layer:** Migrate `backend/src/db/schema.sql` and `backend/src/db/migrate.js` types (`INTEGER PRIMARY KEY AUTOINCREMENT` → `GENERATED ALWAYS AS IDENTITY`, SQLite `strftime` → `NOW()` / `TIMESTAMPTZ`, `conn.prepare()` → parameterized `pg` queries) and await repository/service DB calls.
2. **Document Storage:** Replace `multer.diskStorage` (`backend/src/middleware/upload.js`) and local filesystem reads (`backend/src/services/documentService.js`, `aiExtractionService.js`) with an object-storage adapter (S3/R2 SDK) keyed by `user_id/uuid.ext` and pre-signed/streamed downloads.
3. **Data Transfer:** Export users, applications, interviews, reminders, documents, contacts, and AI history per table via a one-off ETL script (`node:sqlite` reader → `pg` batch writer) while uploading files from `UPLOAD_DIR` to the target bucket under matching `stored_filename` keys.
