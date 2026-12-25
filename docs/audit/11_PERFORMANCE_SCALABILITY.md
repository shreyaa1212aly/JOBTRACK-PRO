# 11 — Performance, Scalability & Reliability Audit

*Note: No load tests were executed; observations below separate measured build/test outputs from architectural estimates derived from inspected code.*

---

## 1. Measured Observations
- **Frontend Production Bundle:** `vite build` outputs `479.24 kB` JS (`128.50 kB` gzip) + `93.27 kB` CSS (`16.29 kB` gzip) + `1,270.19 kB` PNG (`hero-sculpture.png`). No lazy-loaded route chunks exist (`App.jsx` statically imports all 18 pages).
- **Test Execution Speed:** 87 backend tests run in `16.0s` (primarily `bcryptjs` hashing + `pdf-parse`/`pdfkit` + HTTP loopback); 31 frontend tests run in `14.7s`.

---

## 2. Backend & Database Scalability Bottlenecks

1. **Synchronous SQLite (`DatabaseSync`) on Main Event Loop:**
   - Every DB read/write blocks Node.js's single event loop thread (`connection.js`).
   - `registerUser()` (`authService.js:158`) holds an open SQLite write transaction (`BEGIN ... COMMIT`) across an async SMTP `sendMail()` network call (up to 15s socket timeout). Under concurrent registrations, other writers block up to `busy_timeout = 5000` ms and then fail with `SQLITE_BUSY`.
2. **Single-Process Constraints (Cannot Scale Horizontally):**
   - `rateLimit.js`: In-memory `Map` per limiter instance; does not share counts across processes.
   - `interviewTrainerService.js:15`: `inFlightSessionSubmissions` `Set` only guards concurrency within one Node process.
   - `reminderScheduler.js`: `node-cron` runs inside the web server process; running `>1` replica creates duplicate scheduler ticks (mitigated partially by `UNIQUE(user_id, dedupe_key)`, but emails could still double-send if both claim different rows or race before commit—actually `UPDATE ... WHERE status = 'pending'` in SQLite serializes claims, so duplicate emails only occur if `REMINDER_SCHEDULER_ENABLED=true` across separate SQLite files).
   - `backend/data/uploads/`: Local disk storage prevents stateless horizontal scaling across containers.
3. **Unbounded Export & PDF Memory Buffering (`exportService.js`):**
   - `fetchFilteredApplications()` and `fetchFilteredInterviews()` have no `LIMIT`. `buildPdfBuffer()` buffers the entire `pdfkit` PDF (`bufferPages: true`) in memory before calling `res.send(buffer)`. Large datasets could spike heap usage or block the event loop.
4. **PDF/DOCX Parsing Memory & CPU (`documentTextService.js`):**
   - `fs.readFileSync(filePath)` loads up to `5 MB` synchronously into memory, then runs `pdf-parse` or `mammoth` on the Node thread (capped at `15` pages and `8000ms` timeout, which helps bound latency).
5. **Admin Stats & User Directory Correlated Subqueries (`adminService.js`):**
   - `getPlatformStats` runs 6 separate full-table count/group queries; `listAdminUsers` executes 6 correlated subqueries per returned user row.
6. **In-Memory Audio Buffering (`audioUpload.js`):**
   - Uses `multer.memoryStorage()` capped at `2 MB` per upload and `10 req/min/user` — safe for small concurrency, though `paceMs = 15` over `2048`-byte chunks in `sttProviderService.js` streams ~16s per 2 MB PCM clip inside a single HTTP request.

---

## 3. Frontend Performance & Reliability

1. **Full-Tree Page Remount on Navigation (`AppLayout.jsx:148`):** `<div key={location.pathname} className="jt-page-transition">` forces React to unmount/remount the entire page component on every route change to replay CSS entrance animation.
2. **Eager Bundle Loading:** All 18 pages (including `AdminPage`, `ResumeMatcherPage`, `InterviewTrainerPage`, `CopilotPage`, and `HeroPage`) load upfront. `hero-sculpture.png` (`1.27 MB`) is large for mobile networks.
3. **Redundant Client Fetches:** `ApplicationForm.jsx` fetches `/api/documents` and `/api/contacts` when opened as a modal from `DashboardPage` / `ApplicationsPage` even when parent pages already hold or just fetched them.
4. **Polling (`NotificationBell.jsx:71`):** Polls `/api/notifications/unread-count` every 60s regardless of tab visibility (`document.visibilityState`).
5. **Fault Tolerance & Graceful Degradation:**
   - External AI/STT/TTS/SMTP outages fail cleanly with typed error codes and UI Retry banners/toasts without crashing the server.
   - `InterviewSessionView.jsx` gracefully falls back to browser `window.speechSynthesis` if Gnani TTS is unconfigured or fails.
   - `server.js` implements graceful `SIGINT`/`SIGTERM` shutdown (`stopReminderScheduler()` → `server.close()` → `closeDb()`).

---

## 4. Single Points of Failure (SPOFs)

1. **Single SQLite File & Local Disk (`backend/data/jobtrack.db`, `uploads/`):** Ephemeral on Render free tier; corruption or disk loss loses all state.
2. **Single Node.js Process:** Handles HTTP API, cron scheduler, PDF generation, document parsing, and WebSocket STT proxying.
3. **External Providers:** `GEMINI_API_KEY` outage disables Copilot, Interview Trainer, and Resume Matcher simultaneously; `SMTP` outage blocks all new user registrations (fail-closed `503`).
