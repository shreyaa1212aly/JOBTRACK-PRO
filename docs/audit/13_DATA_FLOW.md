# 13 — Complete System Data Flow

This document traces how data enters, validates, transforms, persists, triggers side effects, and returns to the UI across the system's core workflows, using exact function names, modules, endpoints, and database tables.

---

## 1. End-to-End Registration & Email Ownership Verification Flow

```mermaid
sequenceDiagram
  actor U as User
  participant Reg as RegisterPage.jsx
  participant AuthCtx as AuthContext.jsx
  participant API as client.js
  participant R as authRoutes.js
  participant Svc as authService.js
  participant Mail as emailService.js
  participant DB as SQLite (users, email_verifications)

  U->>Reg: Submit name, email, password, target_role, location
  Reg->>Reg: Client validate lengths & email regex
  Reg->>AuthCtx: register(payload)
  AuthCtx->>API: authApi.register(payload)
  API->>R: POST /api/auth/register
  R->>R: authLimiter -> validateBody(registerSchema.strip())
  R->>Svc: registerUser(db, req.body, { transport })
  Svc->>DB: SELECT id FROM users WHERE email = ?
  Svc->>Svc: bcrypt.hash(password, 10)
  Svc->>DB: BEGIN TRANSACTION
  Svc->>DB: INSERT INTO users (..., role='candidate', email_verified=0)
  Svc->>Svc: generateOtpCode() + hashOtpCode() (HMAC-SHA256)
  Svc->>DB: UPDATE email_verifications SET consumed_at=...; INSERT INTO email_verifications
  Svc->>Mail: sendVerificationEmail({ to, name, code })
  alt SMTP unconfigured or fails
    Mail-->>Svc: throws 503 EMAIL_SERVICE_NOT_CONFIGURED / 502 EMAIL_DELIVERY_FAILED
    Svc->>DB: ROLLBACK
    Svc-->>API: 503 / 502 AppError JSON
    API-->>Reg: Displays formError
  else SMTP succeeds
    Mail-->>Svc: { status: 'sent', messageId }
    Svc->>DB: COMMIT
    Svc-->>API: 201 { requiresVerification: true, emailSent: true, user }
    API-->>Reg: Navigate to /verify-email
  end
  U->>API: Enter 6-digit OTP -> authApi.verifyEmail({ email, code })
  API->>R: POST /api/auth/verify-email
  R->>Svc: verifyEmailCode(db, { email, code })
  Svc->>DB: Fetch latest unconsumed OTP, check attempts (<5) & expiry, timingSafeEqual()
  Svc->>DB: BEGIN -> consume OTPs -> UPDATE users SET email_verified = 1 -> COMMIT
  Svc->>Svc: signToken(verifiedUser) (HS256 JWT)
  Svc-->>AuthCtx: 200 { token, user } -> localStorage.setItem('jobtrack_token', token)
```

---

## 2. Application Lifecycle, Status History & Auto-Reminder Flow

1. **Origin:** User clicks `+ Add Application` (`DashboardPage.jsx` or `ApplicationsPage.jsx`) and fills `ApplicationForm.jsx`.
2. **Frontend Validation & Construction:** `ApplicationForm.jsx:validate()` checks `company`, `role_title`, `YYYY-MM-DD`, `http/https` URL, integer `salary_min <= salary_max`, optional `document_ids` & `contact_ids`. Calls `applicationsApi.create(payload)` (`POST /api/applications`).
3. **Middleware:** `requireAuth` (`auth.js`) verifies Bearer JWT and checks `account_status === 'active'` & `email_verified === true`. `validateBody(createApplicationSchema)` strips/normalizes inputs.
4. **Business Logic & Persistence (`applicationService.js:createApplication`):**
   - Opens `withTransaction(db, txDb => ...)`.
   - Resolves `userTimezone` (`users.timezone`, default `'Asia/Kolkata'`). If `status !== 'Saved'` and `applied_date` is omitted, auto-fills `getLocalDateInTimeZone(userTimezone)`.
   - `INSERT INTO job_applications` + `INSERT INTO status_history (from_status=NULL, to_status=status, note='Application created')`.
   - Syncs `application_documents` and `application_contacts` after `assertOwnedDocumentIds` / `assertOwnedContactIds`.
   - Calls `syncApplicationFollowUpReminder(txDb, { userId, application, userTimezone })`: if `status === 'Applied'`, inserts a pending `follow_up` reminder for `applied_date + 5 days` at `09:00` local time converted via `zonedDateTimeToUtcIso()`.
5. **UI Update:** Returns `201 { application }`; Toast updates from loading to success; page re-fetches `/api/applications` and analytics.

---

## 3. Background Reminder Scheduler & Notification Delivery Flow

```mermaid
flowchart TD
  Tick["node-cron tick (*/1 * * * *) in reminderScheduler.js"] --> Lock{"cycleRunning?"}
  Lock -->|"true"| Skip["Skip overlapping tick"]
  Lock -->|"false"| Query["SELECT due pending reminders JOIN users WHERE due_at <= nowIso"]
  Query --> Tx["withTransaction(): UPDATE reminders SET status='triggered' WHERE id=? AND status='pending'"]
  Tx --> Notif["createNotificationIdempotent(): INSERT OR IGNORE INTO notifications (dedupe_key)"]
  Notif --> EmailLoop["For each claimed reminder (outside transaction)"]
  EmailLoop --> Send["sendReminderEmail({ to: user.email, subject, text })"]
  Send --> UpdateEmail["UPDATE reminders SET email_status=('sent'|'dev_logged'|'skipped'|'failed'), email_error=?"]
  UpdateEmail --> UIPoll["NotificationBell.jsx polls GET /api/notifications/unread-count every 60s"]
```

---

## 4. Document Upload, Storage & Text Extraction Flow

1. **Upload (`DocumentsPage.jsx` → `DocumentUploadModal.jsx`):** Client validates extension (`.pdf`, `.docx`, `.txt`, `.md`) and size (`> 0` and `<= 5 MB`), builds `FormData`, calls `documentsApi.upload(formData)` (`POST /api/documents`).
2. **Backend Validation (`upload.js`):**
   - `uploadSingleDocument` (`multer.diskStorage`) writes file to `UPLOAD_DIR/<uuid><ext>`, verifying extension + MIME + `5 MB` cap.
   - `validateUploadedFileContent` reads buffer and verifies magic bytes (`%PDF-`, `PK\x03\x04` for DOCX, zero `0x00` bytes for TXT/MD). On failure, calls `cleanupUploadedFile(filePath)` immediately.
3. **Persistence (`documentService.js:createDocument`):** `withTransaction()` clears previous `is_default=1` if setting default resume, inserts `documents` + `document_versions`. If Zod field validation in `documentController.js` fails, `cleanupUploadedFile()` deletes the file.
4. **AI Text Extraction (`copilotContextService.js:extractOwnedDocumentText` → `documentTextService.js:extractTextFromDocumentFile`):**
   - Resolves path safely via `resolveSafeUploadPath(uploadDir, stored_filename)`.
   - Reads file (`<= 5 MB`), parses via `pdf-parse` (`first: 15` pages, `8s` timeout) or `mammoth` (`extractRawText`, `8s` timeout) or UTF-8 decode, normalizes whitespace, and truncates to `6000` chars (`4000` chars in Interview Trainer).
   - Errors (`PasswordException`, `InvalidPDFException`, `ExtractionTimeoutError`, empty text) map cleanly to `422 DOCUMENT_EXTRACTION_FAILED`.

---

## 5. AI Career Copilot & Gnani Voice Flow

```mermaid
sequenceDiagram
  actor U as User
  participant Panel as CopilotPanel.jsx
  participant Rec as audioRecorder.js
  participant API as copilotRoutes.js
  participant STT as sttProviderService.js
  participant Ctx as copilotContextService.js
  participant AI as aiProviderService.js

  opt Voice Input
    U->>Panel: Click Voice Input -> Speak -> Stop & Transcribe
    Panel->>Rec: stop() -> 16kHz Mono PCM WAV Blob
    Panel->>API: POST /api/copilot/transcribe (FormData)
    API->>API: sttRateLimiter -> handleAudioUpload (memoryStorage + WAV duration check)
    API->>STT: transcribeAudioWithGnani() -> WSS wss://api.vachana.ai/stt/v3/stream
    STT-->>Panel: 200 { transcript } -> Populates editable textarea (never auto-sends)
  end

  U->>Panel: Click Send
  Panel->>API: POST /api/copilot/chat ({ message, focusApplicationId, documentId, jobDescription, history<=6 })
  API->>API: chatRateLimiter -> validateBody(copilotChatSchema)
  API->>Ctx: buildCareerContext() -> Queries user-owned SQLite rows + extracts resume text
  API->>AI: generateGeminiResponse() -> POST Gemini generateContent (x-goog-api-key)
  AI-->>API: { reply, provider, model }
  API-->>Panel: 200 { reply, suggestions, contextSummary } -> CopilotMessageContent renders Markdown & copyable EmailDraftBlock
```

---

## 6. AI Interview Trainer & AI Resume Matcher Flows

- **AI Interview Trainer (`InterviewTrainerPage.jsx` → `interviewTrainerService.js`):**
  1. `POST /api/interview-trainer/sessions` validates config, extracts optional owned resume (`<=4000` chars) & application context, calls Gemini JSON mode (`aiQuestionSchema`) for Question #1, inserts `interview_trainer_sessions` + turn #1 inside `withTransaction()`.
  2. In Voice Mode (`InterviewSessionView.jsx`), `POST /api/interview-trainer/voice/speak` proxies `synthesizeSpeechWithGnani` (`POST /api/v1/tts/inference`) returning `audio/wav` bytes (falling back to browser `speechSynthesis` if unconfigured). Spoken answers record via `audioRecorder.js` → `POST /api/interview-trainer/voice/transcribe`.
  3. `POST /api/interview-trainer/sessions/:id/answer` acquires in-memory `inFlightSessionSubmissions` lock, calls Gemini JSON mode (`aiAnswerWithNextSchema` or `aiTurnEvaluationSchema` on final turn), updates turn row (`WHERE user_answer IS NULL`), inserts next turn (or triggers `generateAndPersistFinalReport()` computing averages and calling Gemini for `aiFinalReportSchema`), and updates session status to `'completed'`.
- **AI Resume & Job Matcher (`ResumeMatcherPage.jsx` → `resumeMatcherService.js`):**
  - `POST /api/resume-matcher/analyze` extracts resume text (`extractOwnedDocumentText`), sends `<RESUME_EXCERPT>` + `<UNTRUSTED_JOB_DESCRIPTION>` to Gemini JSON mode (`aiResumeMatchSchema`), persists to `resume_match_analyses` with `SCORE_DISCLAIMER`, and renders `MatchScoreCard`, `KeywordBreakdownCard`, and `BulletImprovementsCard` (with handoff navigation state to `/copilot` and `/interview-trainer`).
  - *Current Defect:* `ResumeMatcherPage.jsx` fails to display document filenames and application companies properly from live `/api/documents` and `/api/applications` payloads due to property-name mismatches (`TD-01`).
