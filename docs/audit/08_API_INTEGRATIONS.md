# 08 — API & Integration Architecture

---

## 1. Internal & External Integration Inventory

| Integration | Type | Provider / Library | Config Location | Auth Method | Data Exchanged | Timeout / Retry / Rate Limit | Fallback / Error Handling | Status |
|---|---|---|---|---|---|---|---|---|
| **Internal REST API** | Internal HTTP/JSON + Multipart + Blob | Express 4 + React `fetch` (`client.js`) | `VITE_API_BASE_URL`, `vite.config.js` proxy `/api` → `:4000` | `Authorization: Bearer <HS256 JWT>` | JSON DTOs, `FormData` uploads, CSV/PDF/WAV blobs | No client retry/timeout; server rate limits Auth/AI/STT | `ApiError` + `unauthorizedHandler` on `401`/`403 EMAIL_NOT_VERIFIED` | **Verified** |
| **Google Gemini LLM API** | External HTTPS REST | Google Generative Language API (`v1beta/models/{model}:generateContent`) | `backend/src/config/env.js`, `aiProviderService.js` | `x-goog-api-key: GEMINI_API_KEY` header | User career snapshot, extracted resume text (<=6000 chars), JD, Q&A prompts → text or `application/json` | `AI_TIMEOUT_MS` (25s), no auto-retry, `AI_RATE_LIMIT_MAX_REQUESTS` (15/60s/user) | Fails cleanly with `503 AI_UNAVAILABLE`, `429`, `502`, `504`; **zero fabricated AI fallbacks** | **Verified (Mocked in tests; live key in `backend/.env`)** |
| **Gnani.ai Vachana STT** | External WebSocket + HTTPS REST | `api.vachana.ai` (`prisma-v3.0`) | `env.js`, `sttProviderService.js` | `x-api-key-id` header (WS) / `X-API-Key-ID` (REST) | 16kHz mono PCM WAV frames (`wss://.../stt/v3/stream`) or multipart audio (`POST /stt/v3`) → transcript JSON | `STT_TIMEOUT_MS` (15s), max 2 MB / 30s audio, 10 req/60s/user | Falls back from WS to REST for non-WAV containers; errors `503`/`504`/`502`/`422`; user can type instead | **Verified (Mocked in tests)** |
| **Gnani.ai Vachana TTS** | External HTTPS REST | `api.vachana.ai` (`timbre-v3.0`, voice `Shivani`) | `env.js`, `sttProviderService.js` | `X-API-Key-ID` header | Question text + voice/lang/speed → WAV audio bytes (`POST /api/v1/tts/inference`) | `TTS_TIMEOUT_MS` (20s), shares `voiceLimiter` (10 req/60s/user) | Frontend (`InterviewSessionView.jsx:150-169`) falls back to browser `window.speechSynthesis` | **Verified (Mocked in tests)** |
| **Transactional Email (OTP & Reminders)** | External SMTP | `nodemailer` (`^6.9.16`) | `env.js`, `emailService.js` | SMTP `user`/`pass` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`) | 6-digit OTP HTML/text emails; reminder notification emails | `connectionTimeout: 10s`, `greetingTimeout: 10s`, `socketTimeout: 15s`, no retry | **OTP:** Fails closed `503`/`502`. **Reminders:** Falls back to `jsonTransport` (`dev_logged`) when `SMTP_HOST` empty, or records `email_status='failed'` | **Verified (Mocked in tests; disabled in `render.yaml`)** |
| **Background Reminder Cron** | Internal Scheduler | `node-cron` (`^3.0.3`) | `REMINDER_CRON_SCHEDULE` (`*/1 * * * *`), `server.js`, `reminderScheduler.js` | Internal DB access | Queries due `pending` reminders → creates `notifications` → calls `sendReminderEmail` | Overlapping tick guard (`cycleRunning`), invalid cron fallback to `*/1 * * * *` | Errors logged, cycle releases lock; DB unique constraint `(user_id, dedupe_key)` prevents duplicates | **Verified** |
| **Document Parsing & PDF Export** | In-Process Libraries | `pdf-parse`, `mammoth`, `pdfkit` | `documentTextService.js`, `exportService.js` | N/A | Local files in `UPLOAD_DIR` → plain text (<=15 PDF pages, <=6000 chars, 8s timeout); SQLite rows → A4 PDF buffer | `DEFAULT_EXTRACTION_TIMEOUT_MS` (8s) | Maps encrypted/corrupted/empty PDFs & DOCXs to `422 DOCUMENT_EXTRACTION_FAILED` | **Verified** |

---

## 2. API & Service Dependency Graph

```mermaid
flowchart LR
  SPA["React SPA (client.js)"] --> API["Express API (/api/*)"]
  API --> SQLite[("SQLite (node:sqlite)")]
  API --> FS[("Local Disk (data/uploads)")]
  API -->|"POST generateContent"| Gemini["Google Gemini v1beta"]
  API -->|"WSS /stt/v3/stream"| GnaniWS["Gnani Vachana WS STT"]
  API -->|"POST /stt/v3 & /tts/inference"| GnaniREST["Gnani Vachana REST"]
  API -->|"SMTP OTP"| SMTP["SMTP Relay"]
  Cron["reminderScheduler (node-cron)"] --> SQLite
  Cron -->|"SMTP Reminders"| SMTP
```

---

## 3. Integration Risks & Gaps

1. **Broken Registration on Render (`render.yaml`):** `EMAIL_ENABLED: "false"` disables SMTP, causing `sendVerificationEmail()` to reject all registrations (`503`).
2. **Untested Live External Contracts in `verify-integration.mjs`:** The integration verification script (`scripts/verify-integration.mjs`) tests Phases 0–6 + email verification, but does not test `/api/copilot`, `/api/interview-trainer`, or `/api/resume-matcher` endpoints or contract shapes.
3. **Frontend–Backend DTO Drift on Resume Matcher:** `ResumeMatcherPage.jsx` consumes `doc.original_filename` and `app.company_name` instead of `doc.name`/`doc.latestVersion.original_filename` and `app.company`, breaking the document/application selectors against the real backend API.
4. **Hardcoded Gemini Default Model (`gemini-3.5-flash-lite`):** Both `env.js:97`, `aiProviderService.js:41`, and `CopilotPanel.jsx:144` default to `gemini-3.5-flash-lite`. If Google deprecates or renames that model ID, `AI_MODEL` env var must be updated (and `CopilotPanel.jsx` initial badge text displays `gemini-3.5-flash-lite` until the first response returns `res.model`).
5. **No Retry / Circuit-Breaker on External Providers:** Transient 502/504 errors from Gemini, Gnani, or SMTP fail immediately without backoff retry (users must click Retry manually in UI).
6. **Unused Client Endpoint:** `authApi.emailStatus` (`GET /api/auth/email-status`) is implemented in both backend and `client.js`, but unused by `RegisterPage.jsx` or `VerifyEmailPage.jsx`.
