# Phase 3 & 4 Implementation Plan: Persistent Storage & Auth Edge-Case Hardening

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent SQLite database and uploaded resume loss across Render container restarts while preserving local development workflows, and harden authentication registration/verification/resend concurrency and compensating cleanup guarantees.

**Architecture:** Extract shared storage path resolution (`DATA_DIR`, `DB_PATH`, `UPLOAD_DIR`) into `backend/src/config/storage.js`, flush SQLite WAL checkpoints cleanly on shutdown, provide a tested WAL-safe `VACUUM INTO` + upload-directory backup/restore utility (`backend/src/db/backup.js`), and configure `render.yaml` for a Render Persistent Disk (`/var/data` on `starter` plan). In `authService.js`, make `verifyEmailCode` and `resendVerificationCode` atomic inside synchronous SQLite transactions, re-read user verification status after async `bcrypt.compare` in `loginUser`, restore unexpired superseded OTPs if a resend email fails delivery, and strictly guard compensating deletion so verified users can never be deleted.

**Tech Stack:** Node.js `node:sqlite`, Express 4, Render Blueprint (`render.yaml`), `node:test`, Supertest, Vitest

**Spec / Source Findings:**
- `docs/audit/12_TECHNICAL_DEBT.md` (`TD-06`)
- `docs/audit/09_INFRASTRUCTURE_AUDIT.md` (Render ephemeral disk & path resolution risks)

## Global Constraints

- Follow strict TDD (`test-driven-development` skill): failing tests first (observe RED), minimal fix (observe GREEN), refactor if needed.
- Never modify existing real user data (`backend/data/jobtrack.db` or `backend/data/uploads/`).
- Preserve local development defaults (`backend/data/jobtrack.db` and `backend/data/uploads`) when `DATA_DIR` is unset.
- Never expose credentials, tokens, or secrets in files, tests, plans, or reports.
- Do not commit, push, merge, or deploy.

## Review Focus

1. Relative `DATA_DIR`, `DB_PATH`, and `UPLOAD_DIR` resolution in both `env.js` and `connection.js` without altering default local paths or `:memory:` behavior.
2. Startup storage readiness check (`ensureStorageReady`) fails loudly if a mount point is unwritable, and `closeDb()` runs `PRAGMA wal_checkpoint(TRUNCATE)` cleanly on file-backed DBs.
3. WAL-safe SQLite snapshot (`VACUUM INTO`) + uploaded resume file backup/restore verified across simulated server restarts in isolated temp directories.
4. Concurrent `registerUser`, `loginUser` (post-`bcrypt.compare` verification race), `verifyEmailCode` (double-consume / parallel wrong attempts), and `resendVerificationCode` (duplicate clicks) serialize cleanly without corrupting OTPs or losing attempt counters.
5. Failed SMTP delivery compensating cleanup never deletes a user whose `email_verified` became `1`, and restores unexpired superseded OTPs if resend fails.

---

### Task 1: Storage Path Resolution, WAL Checkpoint, and Backup/Restore Tests (Phase 3 — RED)

**Files:**
- Create: `backend/tests/storage.test.js`

**Interfaces:**
- Consumes from `backend/src/config/storage.js` (to be implemented in Task 2):
  - `resolveDataDir(dataDir?) -> string`
  - `resolveDbPath(dbPath?, dataDir?) -> string`
  - `resolveUploadDir(uploadDir?, dataDir?) -> string`
  - `ensureStorageReady({ dbPath, uploadDir }) -> { dbPath, uploadDir }`
- Consumes from `backend/src/db/backup.js` (to be implemented in Task 2):
  - `createStorageBackup({ dbPath, uploadDir, backupDir }) -> { backupDir, dbBackupPath, manifestPath, copiedFiles, integrityCheck }`
  - `restoreStorageBackup({ backupDir, dbPath, uploadDir }) -> { restoredDbPath, uploadDir, restoredFiles }`

- [ ] **Step 1: Write failing tests in `backend/tests/storage.test.js`**

Test cases (all in isolated `os.tmpdir()` directories):
1. `resolveDbPath` & `resolveUploadDir` respect `DATA_DIR` when explicit `DB_PATH`/`UPLOAD_DIR` are unset, allow explicit `DB_PATH`/`UPLOAD_DIR` overrides, keep `:memory:` unchanged, and preserve local `./data` defaults when `DATA_DIR` is unset.
2. `ensureStorageReady` creates missing DB/upload directories and throws descriptive error when upload path points to an existing regular file (not writable directory).
3. Simulated restart persistence & backup/restore: boot `createApp` with temp file `DB_PATH` + `UPLOAD_DIR`, register + verify a user, create an application and upload a resume file, close app & `closeDb()` (verifying WAL checkpoint), re-open a fresh `initDatabase` + `createApp` on the same `DATA_DIR` paths and verify the user, application, and uploaded resume bytes persist identically; then run `createStorageBackup`, delete original DB & uploads, run `restoreStorageBackup`, and verify restored DB + resume download match byte-for-byte.
4. `render.yaml` attaches a Render persistent disk (`mountPath: /var/data`), sets `plan: starter`, and points `DATA_DIR`, `DB_PATH`, and `UPLOAD_DIR` at `/var/data`.

- [ ] **Step 2: Run storage tests to verify RED failure**

Run: `node --test backend/tests/storage.test.js`
Expected: FAIL (`ERR_MODULE_NOT_FOUND` for `storage.js` / `backup.js` and `render.yaml` still on `plan: free` without persistent disk).

---

### Task 2: Implement Shared Storage Config, WAL Flush, Backup/Restore, Render Blueprint & Docs (Phase 3 — GREEN)

**Files:**
- Create: `backend/src/config/storage.js`
- Create: `backend/src/db/backup.js`
- Modify: `backend/src/config/env.js`
- Modify: `backend/src/db/connection.js`
- Modify: `backend/src/server.js`
- Modify: `package.json`
- Modify: `backend/package.json`
- Modify: `render.yaml`
- Modify: `.env.example`
- Modify: `DEPLOYMENT.md`
- Create: `docs/STORAGE_AND_BACKUP.md`

- [ ] **Step 1: Implement `backend/src/config/storage.js`**

- Export `BACKEND_ROOT`, `resolveDataDir`, `resolveDbPath`, `resolveUploadDir`, and `ensureStorageReady({ dbPath, uploadDir })` (creates directory hierarchy and validates write capability via temp probe file unlink).

- [ ] **Step 2: Update `backend/src/config/env.js`, `backend/src/db/connection.js`, and `backend/src/server.js`**

- Wire `env.js` (`dataDir`, `dbPath`, `uploadDir`) and `connection.js` (`resolveDbPath`) through `storage.js` so `DATA_DIR` works uniformly without altering local dev defaults.
- In `closeDb()`, checkpoint non-memory WAL files (`PRAGMA wal_checkpoint(TRUNCATE)`) cleanly before closing.
- In `server.js`, call `ensureStorageReady({ dbPath: env.dbPath, uploadDir: env.uploadDir })` before starting HTTP traffic.

- [ ] **Step 3: Implement `backend/src/db/backup.js` and wire npm scripts**

- Export `createStorageBackup` (uses `VACUUM INTO` for atomic WAL-safe snapshot + copies `uploadDir` files + writes `manifest.json` + runs `PRAGMA integrity_check`) and `restoreStorageBackup` (verifies `manifest.json` & backup DB integrity, closes active pool if matching, removes target `-wal`/`-shm` sidecars safely, copies DB + upload files into target paths).
- Add CLI entrypoint support (`db:backup`, `db:restore`) and add `db:backup` / `db:restore` scripts to root `package.json` and `backend/package.json`.

- [ ] **Step 4: Update `render.yaml`, `.env.example`, `DEPLOYMENT.md`, and create `docs/STORAGE_AND_BACKUP.md`**

- Update `render.yaml` to `plan: starter` with `disk: { name: jobtrack-data, mountPath: /var/data, sizeGB: 1 }` and `DATA_DIR=/var/data`, `DB_PATH=/var/data/jobtrack.db`, `UPLOAD_DIR=/var/data/uploads` (single-service or split API mode documented clearly).
- Document optional `DATA_DIR` in `.env.example`.
- Document Render persistent disk vs PostgreSQL + S3/R2 trade-offs, backup/restore commands, and ephemeral-to-persistent migration runbooks in `docs/STORAGE_AND_BACKUP.md` and link it in `DEPLOYMENT.md`.

- [ ] **Step 5: Run `node --test backend/tests/storage.test.js` to verify GREEN**

Run: `node --test backend/tests/storage.test.js`
Expected: PASS

---

### Task 3: Auth Concurrency & Verified-User Protection Regression Tests (Phase 4 — RED)

**Files:**
- Modify: `backend/tests/auth.test.js`

- [ ] **Step 1: Add Phase 4 regression tests to `backend/tests/auth.test.js`**

Test cases:
1. **Verified user protection on late SMTP failure:** Start `registerUser` with a slow/failing SMTP transport; verify the user via `verifyEmailCode` (setting `email_verified = 1`) while `sendMail` is suspended, then reject `sendMail`; assert the verified user still exists in `users` with `email_verified = 1`, can log in normally, and `cleanupFailedRegistration` deletes 0 rows.
2. **Failed resend SMTP preserves prior active unexpired OTP:** Register & receive OTP #1, expire cooldown (`created_at` backdated), call `resendVerificationCode` with failing SMTP (`502`); assert OTP #1 remains usable for `verifyEmailCode` (not left consumed while OTP #2 failed delivery!).
3. **Concurrent `registerUser` for same email:** Dispatch two parallel `POST /api/auth/register` calls for the same email; assert exactly one returns `201` and the other returns `409 CONFLICT` with one user row in DB.
4. **Concurrent `resendVerificationCode` double-click:** Dispatch two parallel `POST /api/auth/resend-verification` calls for an unverified user after cooldown elapsed; assert one returns `200`, the duplicate returns `429 VERIFICATION_COOLDOWN`, and only one email is sent.
5. **Concurrent `verifyEmailCode` + wrong-code atomicity:** Dispatch two parallel `POST /api/auth/verify-email` calls with the valid OTP -> one succeeds (`200`), the other gets `400 ALREADY_VERIFIED`; also dispatch parallel wrong-code requests and confirm `attempts` increments without lost updates down to `429 VERIFICATION_ATTEMPTS_EXCEEDED`.
6. **`loginUser` verification race during password check:** When an unverified user's `loginUser` call passes `bcrypt` while `verifyEmailCode` completes concurrently, `loginUser` re-reads fresh DB state and returns `200` with token instead of `403 EMAIL_NOT_VERIFIED`.

- [ ] **Step 2: Run auth tests to verify RED failure**

Run: `node --test backend/tests/auth.test.js`
Expected: FAIL on at least failed-resend prior OTP preservation and post-`bcrypt` login verification race.

---

### Task 4: Harden `authService.js` Concurrency & Compensating Cleanup (Phase 4 — GREEN)

**Files:**
- Modify: `backend/src/services/authService.js`

- [ ] **Step 1: Harden `createVerificationChallenge`, `cleanupFailedChallenge`, and `cleanupFailedRegistration`**

- Capture `supersededIds` of unconsumed prior OTP rows marked `consumed_at` inside `createVerificationChallenge`.
- Update `cleanupFailedChallenge(db, { verificationId, userId, supersededIds })` to run inside a synchronous `withTransaction`: delete the unsent OTP (`WHERE id = ? AND consumed_at IS NULL`), and if the user still has `email_verified = 0` and zero active unconsumed OTPs, restore `consumed_at = NULL` for unexpired `supersededIds`.
- Extract `cleanupFailedRegistration(db, userId)` using `withTransaction`: only delete `WHERE id = ? AND email_verified = 0`, returning `{ deleted: result.changes > 0 }`; log or throw cleanly without ever deleting a verified user (`email_verified = 1`).
- Also wrap `verifyEmailCode` completely inside synchronous `withTransaction(db, (conn) => ...)` with `AND consumed_at IS NULL` check on OTP consumption, wrap `resendVerificationCode`'s DB lookup + cooldown + insert inside a single `withTransaction`, and in `loginUser`, re-read the `users` row inside `withTransaction` after `await bcrypt.compare` so concurrent email verification logs in cleanly (`200`).

- [ ] **Step 2: Run `node --test backend/tests/auth.test.js` to verify GREEN**

Run: `node --test backend/tests/auth.test.js`
Expected: PASS (all auth tests including concurrency & verified-user protection tests).

---

### Task 5: Full Verification Suite & Restart Persistence Check

- [ ] **Step 1: Run complete test, integration, and build suites**
  - `npm run test:backend`
  - `npm run test:frontend`
  - `npm run verify:integration`
  - `npm run build:frontend`
- [ ] **Step 2: Verify zero real-data modifications, zero secrets exposed, and clean git boundary**
  - Confirm `git status` shows no commits/pushes and `backend/data/jobtrack.db` / `backend/.env` were untouched.
