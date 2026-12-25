# 05 — Backend Deep Audit

**Runtime:** Node.js `v24.13.1` (ESM `"type": "module"`)  
**Framework:** Express `^4.21.2` (`backend/src/`)  
**Entry Points:** `backend/src/server.js` (HTTP server + `node-cron` + graceful `SIGINT`/`SIGTERM` shutdown) and `backend/src/app.js` (`createApp()` factory used by `server.js`, tests, and integration script).

---

## 1. Server Initialization & Middleware Pipeline (`app.js`, `server.js`)

1. `server.js` calls `initDatabase(env.dbPath)` → runs migrations `001`–`010` synchronously → passes `db` to `createApp({ db })` → listens on `env.host:env.port` (`0.0.0.0:4000`) → starts `startReminderScheduler(db)` if `env.reminderSchedulerEnabled`.
2. Global middleware order in `app.js`:
   - `helmet()` (CSP with `upgrade-insecure-requests: null` to allow HTTP localhost dev)
   - `cors({ origin, credentials: true, exposedHeaders: ['Content-Disposition'] })` (strips trailing slashes, blocks `*`)
   - `express.json({ limit: '1mb' })`
   - `morgan('dev')` (when `NODE_ENV !== 'test'`)
   - `GET /api/health`
   - 13 `/api/*` routers
   - Optional static `frontend/dist` SPA fallback when `SERVE_FRONTEND=true`
   - `notFoundHandler` (`404 NOT_FOUND`) → `errorHandler` (normalizes `AppError`, `SyntaxError`, `ZodError`, `MulterError`, `JsonWebTokenError`/`TokenExpiredError`, and unhandled 500s into `{ error: { code, message, details } }`).

---

## 2. Complete API Endpoint Inventory (85 Endpoints)

### 2.1 Health & Auth (`/api/health`, `/api/auth`)

| Method | Route | Purpose | Input | Auth | Authz | Validation | DB Tables | Output | Errors | Tests |
|---|---|---|---|---|---|---|---|---|---|---|
| `GET` | `/api/health` | Liveness & DB check | None | No | Public | None | `SELECT 1` | `{ status, database, timestamp }` | `500` | `auth.test.js` |
| `GET` | `/api/auth/email-status` | Check SMTP readiness | None | No | Public | None | None | `{ configured, reason }` | `500` | `auth.test.js` |
| `POST` | `/api/auth/register` | Create unverified user & email 6-digit OTP | `{ name, email, password, target_role?, location?, timezone? }` | No | Public (locked `candidate`) | `authLimiter`, `registerSchema.strip()` | `users` (R/W), `email_verifications` (W) | `201 { requiresVerification, emailSent, message, expiresInMinutes, resendCooldownSeconds, user }` | `400`, `409`, `429`, `502`, `503` | `auth.test.js` |
| `POST` | `/api/auth/login` | Authenticate & issue JWT (or resend OTP if unverified) | `{ email, password }` | No | Public | `authLimiter`, `loginSchema` | `users` (R), `email_verifications` (R/W) | `200 { user, token }` | `400`, `401`, `403 ACCOUNT_SUSPENDED`, `403 EMAIL_NOT_VERIFIED`, `429` | `auth.test.js` |
| `POST` | `/api/auth/verify-email` | Verify 6-digit OTP & issue JWT | `{ email, code }` | No | Public | `verifyLimiter`, `verifyEmailSchema` | `users` (R/W), `email_verifications` (R/W) | `200 { message, token, user }` | `400`, `403`, `410`, `429` | `auth.test.js` |
| `POST` | `/api/auth/resend-verification` | Send fresh OTP with cooldown | `{ email }` | No | Public | `verifyLimiter`, `resendVerificationSchema` | `users` (R), `email_verifications` (R/W) | `200 { emailSent, message, expiresInMinutes, resendCooldownSeconds }` | `400`, `403`, `404`, `429`, `502`, `503` | `auth.test.js` |
| `POST` | `/api/auth/logout` | Acknowledge stateless logout | None | `requireAuth` | Self | None | None | `200 { message }` | `401`, `403` | `auth.test.js` |
| `GET` | `/api/auth/me` | Get current user profile | None | `requireAuth` | Self | None | `users` (R via `requireAuth`) | `200 { user }` | `401`, `403` | `auth.test.js` |
| `PATCH` | `/api/auth/profile` | Update name/role/location/timezone | `{ name?, target_role?, location?, timezone? }` | `requireAuth` | Self | `updateProfileSchema` | `users` (W/R) | `200 { user }` | `400`, `401`, `403`, `404` | `auth.test.js`, `reminders.test.js` |
| `PATCH` | `/api/auth/password` | Change password | `{ current_password, new_password }` | `requireAuth` | Self | `changePasswordSchema` | `users` (R/W) | `200 { message }` | `400`, `401`, `403` | `auth.test.js` |

### 2.2 Applications (`/api/applications`) — All `requireAuth` + `user_id` Scoped

| Method | Route | Purpose | Input | Validation | DB Tables | Output | Errors | Tests |
|---|---|---|---|---|---|---|---|---|
| `GET` | `/api/applications` | Search, filter, sort, paginate apps | Query: `search, status, work_mode, sort_by, sort_order, page, limit` | `listApplicationsQuerySchema` | `job_applications` (R) | `200 { applications, pagination }` | `400`, `401`, `403` | `applications.test.js` |
| `POST` | `/api/applications` | Create app + initial history + optional links + follow-up reminder | Body: `createApplicationSchema` | `createApplicationSchema` | `job_applications`, `status_history`, `application_documents`, `application_contacts`, `reminders` | `201 { application }` | `400`, `401`, `404` | `applications.test.js`, `documents.test.js`, `contacts.test.js` |
| `GET` | `/api/applications/:id` | Get app + history + linked docs + linked contacts | Param: `id` | `applicationIdParamSchema` | `job_applications`, `status_history`, `application_documents`, `documents`, `document_versions`, `application_contacts`, `recruiter_contacts` | `200 { application, history, documents, contacts }` | `400`, `401`, `404` | `applications.test.js` |
| `PATCH` | `/api/applications/:id` | Partial update + history/links/reminder sync | Param: `id`, Body: `updateApplicationSchema` | `updateApplicationSchema` + merged salary check | `job_applications`, `status_history`, `application_documents`, `application_contacts`, `reminders` | `200 { application }` | `400`, `401`, `404` | `applications.test.js` |
| `PATCH` | `/api/applications/:id/status` | Transition status + note + reminder sync | Param: `id`, Body: `{ status, note? }` | `updateStatusSchema` | `job_applications`, `status_history`, `reminders` | `200 { application, historyEntry }` | `400`, `401`, `404` | `applications.test.js` |
| `DELETE` | `/api/applications/:id` | Delete app (cascades history, interviews, links) | Param: `id` | `applicationIdParamSchema` | `job_applications` (D) | `200 { message, id }` | `400`, `401`, `404` | `applications.test.js` |
| `GET` | `/api/applications/:id/history` | List status history | Param: `id` | `applicationIdParamSchema` | `job_applications`, `status_history` | `200 { history }` | `400`, `401`, `404` | `applications.test.js` |
| `GET` | `/api/applications/:id/documents` | List linked docs | Param: `id` | `applicationIdParamSchema` | `application_documents`, `documents`, `document_versions` | `200 { documents }` | `400`, `401`, `404` | `documents.test.js` |
| `POST` | `/api/applications/:id/documents` | Attach owned doc | Param: `id`, Body: `{ document_id }` | `attachApplicationDocumentSchema` | `job_applications`, `documents`, `application_documents` | `201 { documents }` | `400`, `401`, `404` | `documents.test.js` |
| `DELETE` | `/api/applications/:id/documents/:documentId` | Detach doc | Params: `id, documentId` | `applicationDocumentParamSchema` | `application_documents` (D) | `200 { message, documents }` | `400`, `401`, `404` | `documents.test.js` |
| `GET` | `/api/applications/:id/contacts` | List linked contacts | Param: `id` | `applicationIdParamSchema` | `application_contacts`, `recruiter_contacts` | `200 { contacts }` | `400`, `401`, `404` | `contacts.test.js` |
| `POST` | `/api/applications/:id/contacts` | Attach owned contact | Param: `id`, Body: `{ contact_id }` | `attachApplicationContactSchema` | `job_applications`, `recruiter_contacts`, `application_contacts` | `201 { contacts }` | `400`, `401`, `404` | `contacts.test.js` |
| `DELETE` | `/api/applications/:id/contacts/:contactId` | Detach contact | Params: `id, contactId` | `applicationContactParamSchema` | `application_contacts` (D) | `200 { message, contacts }` | `400`, `401`, `404` | `contacts.test.js` |

### 2.3 Analytics, Interviews, Reminders & Notifications — All `requireAuth` + `user_id` Scoped

| Domain | Method | Route | Purpose | Validation | DB Tables | Output | Tests |
|---|---|---|---|---|---|---|---|
| Analytics | `GET` | `/api/analytics/summary` | KPI counts & conversion rates | None | `job_applications`, `status_history` | `200 { summary }` | `analytics.test.js` |
| Analytics | `GET` | `/api/analytics/distribution` | Status % & work-mode counts | None | `job_applications` | `200 { distribution, workModes }` | `analytics.test.js` |
| Analytics | `GET` | `/api/analytics/trends` | Monthly counts + 10 recent transitions | `trendsQuerySchema` (`months` 1..24) | `job_applications`, `status_history` | `200 { trends, recentActivity }` | `analytics.test.js` |
| Interviews | `GET` | `/api/interviews` | List filtered interviews | `listInterviewsQuerySchema` | `interviews`, `job_applications` | `200 { interviews }` | `interviews.test.js` |
| Interviews | `GET` | `/api/interviews/upcoming` | Upcoming rounds in user timezone | `upcomingInterviewsQuerySchema` (`limit` 1..20) | `interviews`, `job_applications`, `users` | `200 { interviews }` | `interviews.test.js`, `reminders.test.js` |
| Interviews | `POST` | `/api/interviews` | Schedule round + sync reminders | `createInterviewSchema` | `interviews`, `job_applications`, `reminders` | `201 { interview }` | `interviews.test.js` |
| Interviews | `GET` | `/api/interviews/:id` | Get single interview | `interviewIdParamSchema` | `interviews`, `job_applications` | `200 { interview }` | `interviews.test.js` |
| Interviews | `PATCH` | `/api/interviews/:id` | Update interview/checklist/feedback + sync reminders | `updateInterviewSchema` | `interviews`, `job_applications`, `reminders` | `200 { interview }` | `interviews.test.js` |
| Interviews | `DELETE` | `/api/interviews/:id` | Delete interview (cascades reminders) | `interviewIdParamSchema` | `interviews` | `200 { message, id }` | `interviews.test.js` |
| Reminders | `GET` | `/api/reminders` | List reminders | `listRemindersQuerySchema` | `reminders`, `job_applications`, `interviews` | `200 { reminders }` | `reminders.test.js` |
| Reminders | `POST` | `/api/reminders` | Create custom reminder | `createReminderSchema` | `reminders`, `job_applications`, `interviews`, `users` | `201 { reminder }` | `reminders.test.js` |
| Reminders | `PATCH` | `/api/reminders/:id` | Update title/message/due/status | `updateReminderSchema` | `reminders`, `users` | `200 { reminder }` | `reminders.test.js` |
| Reminders | `DELETE` | `/api/reminders/:id` | Delete reminder | `reminderIdParamSchema` | `reminders` | `200 { message, id }` | `reminders.test.js` |
| Notifications | `GET` | `/api/notifications` | List notifications + unread count | `listNotificationsQuerySchema` | `notifications` | `200 { notifications, unreadCount }` | `reminders.test.js` |
| Notifications | `GET` | `/api/notifications/unread-count` | Unread badge count | None | `notifications` | `200 { unreadCount }` | `reminders.test.js` |
| Notifications | `POST` | `/api/notifications/read-all` | Mark all notifications read | None | `notifications` | `200 { updatedCount, unreadCount }` | `reminders.test.js` |
| Notifications | `PATCH` | `/api/notifications/:id/read` | Mark single notification read | `notificationIdParamSchema` | `notifications` | `200 { notification, unreadCount }` | `reminders.test.js` |

### 2.4 Documents, Contacts, Admin & Exports

| Domain | Method | Route | Purpose | Validation / Middleware | DB Tables | Output | Tests |
|---|---|---|---|---|---|---|---|
| Documents | `GET` | `/api/documents` | List docs with counts & latest version | `listDocumentsQuerySchema` | `documents`, `document_versions`, `application_documents` | `200 { documents }` | `documents.test.js` |
| Documents | `POST` | `/api/documents` | Upload PDF/DOCX/TXT/MD (<=5 MB) | `uploadSingleDocument`, `validateUploadedFileContent`, `createDocumentFieldsSchema` | `documents`, `document_versions` | `201 { document, versions }` | `documents.test.js` |
| Documents | `GET` | `/api/documents/:id` | Get doc + versions + linked apps | `documentIdParamSchema` | `documents`, `document_versions`, `application_documents`, `job_applications` | `200 { document, versions, linkedApplications }` | `documents.test.js` |
| Documents | `PATCH` | `/api/documents/:id` | Rename or toggle `is_default` | `updateDocumentSchema` | `documents` | `200 { document }` | `documents.test.js` |
| Documents | `POST` | `/api/documents/:id/default` | Atomically set default resume | `documentIdParamSchema` | `documents` | `200 { document }` | `documents.test.js` |
| Documents | `POST` | `/api/documents/:id/versions` | Upload new version | `uploadSingleDocument`, `validateUploadedFileContent`, `uploadVersionFieldsSchema` | `documents`, `document_versions` | `201 { document, version, versions }` | `documents.test.js` |
| Documents | `GET` | `/api/documents/:id/download` | Download file (`?version=N`) | `downloadDocumentQuerySchema` | `documents`, `document_versions` | `200` file stream (`nosniff`) | `documents.test.js` |
| Documents | `DELETE` | `/api/documents/:id` | Delete DB rows + disk files | `documentIdParamSchema` | `documents`, `document_versions` | `200 { message, id }` | `documents.test.js` |
| Contacts | `GET` | `/api/contacts` | List contacts + interaction/app counts | `listContactsQuerySchema` | `recruiter_contacts`, `recruiter_interactions`, `application_contacts` | `200 { contacts }` | `contacts.test.js` |
| Contacts | `GET` | `/api/contacts/upcoming` | Upcoming follow-ups in user tz | `upcomingContactsQuerySchema` | `recruiter_contacts`, `users` | `200 { contacts }` | `contacts.test.js` |
| Contacts | `POST` | `/api/contacts` | Create contact + links + reminder | `createContactSchema` | `recruiter_contacts`, `application_contacts`, `reminders` | `201 { contact }` | `contacts.test.js` |
| Contacts | `GET` | `/api/contacts/:id` | Get contact + interactions + linked apps | `contactIdParamSchema` | `recruiter_contacts`, `recruiter_interactions`, `application_contacts`, `job_applications` | `200 { contact, interactions, linkedApplications }` | `contacts.test.js` |
| Contacts | `PATCH` | `/api/contacts/:id` | Update contact + sync links & reminder | `updateContactSchema` | `recruiter_contacts`, `application_contacts`, `reminders` | `200 { contact }` | `contacts.test.js` |
| Contacts | `DELETE` | `/api/contacts/:id` | Delete contact + reminders | `contactIdParamSchema` | `recruiter_contacts`, `reminders` | `200 { message, id }` | `contacts.test.js` |
| Contacts | `POST` | `/api/contacts/:id/interactions` | Log interaction + update `last_contacted_at` | `createInteractionSchema` | `recruiter_interactions`, `recruiter_contacts` | `201 { interaction, contact }` | `contacts.test.js` |
| Contacts | `DELETE` | `/api/contacts/:id/interactions/:interactionId` | Delete interaction | `contactInteractionParamSchema` | `recruiter_interactions` | `200 { message, id }` | `contacts.test.js` |
| Admin | `GET` | `/api/admin/stats` | Global counts (`requireAdmin`) | `requireAdmin` | `users`, `job_applications`, `interviews`, `documents`, `recruiter_contacts`, `reminders` | `200 { stats }` | `admin.test.js` |
| Admin | `GET` | `/api/admin/users` | Paginated user directory (`requireAdmin`) | `listAdminUsersQuerySchema` | `users`, `job_applications`, `interviews`, `recruiter_contacts` | `200 { users, pagination }` | `admin.test.js` |
| Admin | `PATCH` | `/api/admin/users/:id/status` | Activate/suspend user (`409` self/last-admin) | `updateUserStatusSchema` | `users`, `admin_audit_logs` | `200 { user, auditLog }` | `admin.test.js` |
| Admin | `PATCH` | `/api/admin/users/:id/role` | Promote/demote user (`409` self/last-admin) | `updateUserRoleSchema` | `users`, `admin_audit_logs` | `200 { user, auditLog }` | `admin.test.js` |
| Admin | `DELETE` | `/api/admin/users/:id` | Delete user + disk files + audit log | `adminUserIdParamSchema` | `users`, `document_versions`, `admin_audit_logs` | `200 { message, id, auditLog }` | `admin.test.js` |
| Admin | `GET` | `/api/admin/audit-logs` | Paginated audit logs (`requireAdmin`) | `listAuditLogsQuerySchema` | `admin_audit_logs`, `users` | `200 { logs, pagination }` | `admin.test.js` |
| Exports | `GET` | `/api/exports/applications.csv` | Formula-safe CSV export | `applicationExportQuerySchema` | `job_applications` | `200` `text/csv` | `exports.test.js` |
| Exports | `GET` | `/api/exports/applications.pdf` | `pdfkit` applications report | `applicationExportQuerySchema` | `job_applications` | `200` `application/pdf` | `exports.test.js` |
| Exports | `GET` | `/api/exports/interviews.csv` | Formula-safe interviews CSV | `interviewExportQuerySchema` | `interviews`, `job_applications` | `200` `text/csv` | `exports.test.js` |
| Exports | `GET` | `/api/exports/interviews.pdf` | `pdfkit` interviews report | `interviewExportQuerySchema` | `interviews`, `job_applications` | `200` `application/pdf` | `exports.test.js` |
| Exports | `GET` | `/api/exports/analytics.csv` | Multi-section analytics CSV | `analyticsExportQuerySchema` | `job_applications`, `status_history` | `200` `text/csv` | `exports.test.js` |
| Exports | `GET` | `/api/exports/analytics.pdf` | `pdfkit` executive analytics PDF | `analyticsExportQuerySchema` | `job_applications`, `status_history` | `200` `application/pdf` | `exports.test.js` |

### 2.5 AI & Voice Endpoints (`/api/copilot`, `/api/interview-trainer`, `/api/resume-matcher`)

| Domain | Method | Route | Purpose | Middleware / Validation | External / DB | Output | Tests |
|---|---|---|---|---|---|---|---|
| Copilot | `GET` | `/api/copilot/suggestions` | Deterministic starter prompts | `requireAuth` | Reads apps/interviews/contacts/docs | `200 { suggestions }` | `copilot.test.js` |
| Copilot | `POST` | `/api/copilot/chat` | Grounded career chat via Gemini | `chatRateLimiter`, `copilotChatSchema` | Reads career data + resume text + Gemini REST | `200 { reply, provider, model, suggestions, contextSummary }` | `copilot.test.js` |
| Copilot | `POST` | `/api/copilot/transcribe` | Voice STT via Gnani | `sttRateLimiter`, `handleAudioUpload`, `copilotTranscribeSchema` | Gnani WS/REST STT (in-memory) | `200 { transcript, provider, model, languageCode, detectedLanguageCode, durationSeconds, requestId }` | `copilot.test.js` |
| Trainer | `GET` | `/api/interview-trainer/status` | AI + Gnani voice readiness | `requireAuth` | None | `200 { configured, provider, model, reason, voice }` | `interview-trainer.test.js` |
| Trainer | `POST` | `/api/interview-trainer/voice/transcribe` | Voice answer STT | `voiceLimiter`, `handleAudioUpload`, `trainerVoiceTranscribeSchema` | `interview_trainer_sessions` (if `sessionId`), Gnani STT | `200` transcript payload | `interview-trainer.test.js` |
| Trainer | `POST` | `/api/interview-trainer/voice/speak` | Synthesize question audio via Gnani TTS | `voiceLimiter`, `speakQuestionSchema` | `interview_trainer_sessions` (if `sessionId`), Gnani TTS REST | `200` binary `audio/wav` | `interview-trainer.test.js` |
| Trainer | `GET` | `/api/interview-trainer/sessions` | Paginated sessions + score trend | `listTrainerSessionsQuerySchema` | `interview_trainer_sessions`, `interview_trainer_turns` | `200 { sessions, summary, pagination }` | `interview-trainer.test.js` |
| Trainer | `POST` | `/api/interview-trainer/sessions` | Start session + generate Q1 via Gemini | `aiTrainerLimiter`, `createTrainerSessionSchema` | `job_applications`, `documents`, `interview_trainer_sessions`, `interview_trainer_turns`, Gemini | `201 { session, turns, currentTurn }` | `interview-trainer.test.js` |
| Trainer | `GET` | `/api/interview-trainer/sessions/:id` | Get session + turns | `sessionIdParamSchema` | `interview_trainer_sessions`, `interview_trainer_turns` | `200 { session, turns, currentTurn }` | `interview-trainer.test.js` |
| Trainer | `POST` | `/api/interview-trainer/sessions/:id/answer` | Evaluate answer + next Q (or finalize) | `aiTrainerLimiter`, `submitTrainerAnswerSchema`, `inFlightSessionSubmissions` | `interview_trainer_*`, Gemini JSON | `200 { session, turns, currentTurn, latestTurnEvaluation }` | `interview-trainer.test.js` |
| Trainer | `POST` | `/api/interview-trainer/sessions/:id/finish` | Finish early + generate final report | `aiTrainerLimiter`, `sessionIdParamSchema` | `interview_trainer_*`, Gemini JSON | `200 { session, turns, currentTurn }` | `interview-trainer.test.js` |
| Trainer | `DELETE` | `/api/interview-trainer/sessions/:id` | Delete session (cascades turns) | `sessionIdParamSchema` | `interview_trainer_sessions` | `200 { message }` | `interview-trainer.test.js` |
| Matcher | `GET` | `/api/resume-matcher/status` | Gemini readiness | `requireAuth` | None | `200 { configured, provider, model, reason }` | `resume-matcher.test.js` |
| Matcher | `GET` | `/api/resume-matcher/analyses` | List past match analyses | `listMatchesQuerySchema` | `resume_match_analyses` | `200 { analyses, pagination }` | `resume-matcher.test.js` |
| Matcher | `POST` | `/api/resume-matcher/analyze` | Parse resume + score against JD | `matcherLimiter`, `analyzeResumeMatchSchema` | `documents`, `job_applications`, `resume_match_analyses`, Gemini JSON | `201 { analysis }` | `resume-matcher.test.js` |
| Matcher | `GET` | `/api/resume-matcher/analyses/:id` | Get single match analysis | `matchIdParamSchema` | `resume_match_analyses` | `200 { analysis }` | `resume-matcher.test.js` |
| Matcher | `DELETE` | `/api/resume-matcher/analyses/:id` | Delete match analysis | `matchIdParamSchema` | `resume_match_analyses` | `200 { message }` | `resume-matcher.test.js` |

---

## 3. Backend Architectural Findings & Duplication

1. **Network I/O Inside DB Transaction (`authService.js:158-193`):** `registerUser` wraps `await issueAndSendVerificationCode(...)` inside `withTransaction(db, async (conn) => ...)`, locking the entire SQLite DB during an external SMTP roundtrip (up to 10–15s).
2. **Duplicated Logic Across Services & Validators:**
   - `escapeLikePattern()` is duplicated in 5 services (`adminService`, `applicationService`, `contactService`, `documentService`, `exportService`, `interviewService` — 6 files!).
   - `getUserTimezone()` / `resolveUserTimezone()` is duplicated in 5 files (`applicationService`, `contactService`, `exportService`, `interviewService`, `reminderService`).
   - `assertOwnedApplication()` is defined in `ownership.js`, `interviewService.js`, and `reminderService.js`; `assertOwnedJobApplicationIds()` is in `contactService.js` while `ownership.js:98` exports a broken alias `assertOwnedApplicationIds = assertOwnedDocumentIds`.
   - `resolveDb(req)` / `resolveUploadDir(req)` are repeated in 11 controllers.
   - `isValidIsoDate` / `positiveIntId` / `VALID_STATUSES` are duplicated across 7 validator files.
3. **Oversized Service Modules:** `sttProviderService.js` (879 lines), `exportService.js` (775 lines), `interviewTrainerService.js` (753 lines), `applicationService.js` (711 lines), `authService.js` (554 lines), `reminderService.js` (540 lines).
4. **Audio Middleware Cross-Coupling (`audioUpload.js:77`):** Reads `req.app?.locals?.copilotSttOptions` even when mounted on `/api/interview-trainer/voice/transcribe` (ignoring `interviewTrainerSttOptions` overrides).
5. **Missing `emptyToUndefined` in Pagination Queries:** `listTrainerSessionsQuerySchema` (`interviewTrainerSchemas.js:132`) and `listMatchesQuerySchema` (`resumeMatcherSchemas.js:43`) omit `emptyToUndefined` on `page`/`limit`, causing `?page=` to coerce to `0` and fail `400 VALIDATION_ERROR`.
