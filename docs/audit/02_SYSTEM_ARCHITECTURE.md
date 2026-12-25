# 02 — System Architecture Reconstruction

---

## 1. Architectural Pattern & Overview

**Job Track Pro** is a **modular monolith** structured as a decoupled **Client–Server SPA + REST API**:
- **Frontend:** React 18 Single-Page Application (SPA) built with Vite 6, using React Router 6 for client-side routing, React Context (`AuthContext`, `ToastContext`) for global session/UI state, and a centralized `fetch` API client (`frontend/src/api/client.js`).
- **Backend:** Layered Express 4 REST API (`Routes → Validation Middleware → Controllers → Services → SQLite DB`) running on Node.js 24 native ESM, with an embedded `node-cron` background scheduler (`reminderScheduler.js`) and outbound integrations to Google Gemini REST API, Gnani.ai Vachana STT (WebSocket + REST) & TTS (REST), and SMTP (`nodemailer`).
- **Database:** Embedded relational **SQLite** via Node.js built-in `node:sqlite` (`DatabaseSync`) with `WAL` journal mode and `PRAGMA foreign_keys = ON`.
- **Deployment Topology:** Supports both **split deployment** (Vercel static SPA + Render Node API, configured in `render.yaml` + `frontend/vercel.json`) and **single-service deployment** (`SERVE_FRONTEND=true` serving `frontend/dist` from Express).

---

## 2. Major Subsystems & Module Boundaries

| Subsystem | Backend Modules | Frontend Modules | Primary Boundary / Responsibility |
|---|---|---|---|
| **Identity, Auth & RBAC** | `authRoutes`, `authController`, `authService`, `emailService`, `auth.js`, `admin.js` | `AuthContext`, `LoginPage`, `RegisterPage`, `VerifyEmailPage`, `ProfilePage` | Registration, 6-digit HMAC-SHA256 OTP email verification, HS256 JWT issuance/verification, account status & role enforcement |
| **Applications Pipeline** | `applicationRoutes`, `applicationController`, `applicationService`, `ownership.js` | `ApplicationsPage`, `ApplicationDetailPage`, `ApplicationForm`, `ApplicationTable`, `ApplicationBoard` | Application CRUD, Table/Kanban views, transactional `status_history`, bidirectional document/contact linking |
| **Analytics & Reporting** | `analyticsRoutes`, `analyticsController`, `analyticsService`, `exportRoutes`, `exportController`, `exportService`, `csv.js` | `DashboardPage`, `AnalyticsPage`, `AnalyticsMetricsGrid`, `StatusDistributionChart`, `ApplicationTrendsChart` | SQL funnel aggregations, SVG/CSS visualizations, formula-safe CSV and `pdfkit` PDF exports |
| **Interview Scheduling** | `interviewRoutes`, `interviewController`, `interviewService` | `InterviewsPage`, `InterviewCalendar`, `InterviewForm`, `ApplicationDetailPage` | Calendar views (Month/Week/Agenda), prep checklists, questions/feedback, timezone-aware upcoming queries |
| **Reminders & Notifications** | `reminderRoutes`, `notificationRoutes`, `reminderService`, `notificationService`, `reminderScheduler`, `emailService`, `timezone.js` | `NotificationsPage`, `NotificationBell` | Transactional auto-reminders (5-day follow-up, 2h interview, thank-you, contact follow-up), cron polling, idempotent in-app notifications & emails |
| **Document Library** | `documentRoutes`, `documentController`, `documentService`, `documentTextService`, `upload.js` | `DocumentsPage`, `DocumentUploadModal`, `DocumentVersionModal` | Multi-version file uploads (PDF/DOCX/TXT/MD, magic-byte validated), disk storage, atomic default resume, text extraction |
| **Recruiter CRM** | `contactRoutes`, `contactController`, `contactService` | `ContactsPage`, `ContactDetailPage`, `ContactForm` | Recruiter directory, outreach interaction logging, follow-up reminder sync |
| **Admin Oversight** | `adminRoutes`, `adminController`, `adminService`, `provisionAdmin.js` | `AdminPage` | Platform KPIs, user role/status management, cascade delete + disk cleanup, immutable audit logs |
| **AI Career Copilot** | `copilotRoutes`, `copilotController`, `copilotService`, `copilotContextService`, `aiProviderService`, `sttProviderService`, `audioUpload.js`, `rateLimit.js` | `CopilotPage`, `CopilotPanel`, `CopilotMessageContent`, `audioRecorder.js` | User-scoped career snapshot + resume extraction + Gemini chat + Gnani STT voice transcription |
| **AI Interview Trainer** | `interviewTrainerRoutes`, `interviewTrainerController`, `interviewTrainerService`, `aiProviderService`, `sttProviderService` | `InterviewTrainerPage`, `InterviewSetupCard`, `InterviewSessionView`, `InterviewerStage`, `InterviewResultsView`, `InterviewHistoryView` | Multi-turn adaptive mock interviews, per-turn & final scoring, Gnani STT + TTS Voice Mode |
| **AI Resume & Job Matcher** | `resumeMatcherRoutes`, `resumeMatcherController`, `resumeMatcherService`, `aiProviderService` | `ResumeMatcherPage`, `MatchScoreCard`, `KeywordBreakdownCard`, `BulletImprovementsCard`, `MatchHistoryCard` | Structured resume-vs-JD compatibility scoring, keyword gaps, bullet rewrites, handoff to Copilot/Trainer |

---

## 3. Architectural Diagrams

### 3.1 High-Level System Architecture

```mermaid
flowchart LR
  User["User Browser (React 18 SPA)"] -->|"HTTPS / REST JSON + FormData"| API["Express 4 API (Node.js 24)"]
  subgraph Backend["Backend Modular Monolith (backend/src)"]
    API --> MW["Middleware (Helmet, CORS, Auth JWT, Zod, Multer, RateLimit)"]
    MW --> Ctrl["Controllers (13 domains)"]
    Ctrl --> Svc["Services (19 domain & integration services)"]
    Cron["node-cron Scheduler (1-min tick)"] --> Svc
    Svc --> DB[("SQLite WAL (node:sqlite)")]
    Svc --> Disk[("Local Disk Uploads (data/uploads)")]
  end
  Svc -->|"HTTPS POST generateContent"| Gemini["Google Gemini API"]
  Svc -->|"WSS /stt/v3/stream & HTTPS /stt/v3, /tts/inference"| Gnani["Gnani.ai Vachana STT/TTS"]
  Svc -->|"SMTP / STARTTLS (nodemailer)"| SMTP["External SMTP Provider"]
```

### 3.2 Frontend Architecture

```mermaid
flowchart TD
  Main["main.jsx (BrowserRouter + CSS Tokens/Global/Glass)"] --> App["App.jsx (AuthProvider -> ToastProvider)"]
  App --> Public["Public Routes (/ , /login, /register, /verify-email)"]
  App --> Guard["ProtectedRoute (AuthContext check)"]
  Guard --> Layout["AppLayout (Sidebar + Topbar + NotificationBell)"]
  Layout --> Pages["Candidate Pages (Dashboard, Applications, Interviews, Contacts, Documents, Notifications, Analytics, Copilot, ResumeMatcher, InterviewTrainer, Profile)"]
  Layout --> AdminGuard["AdminRoute (role === admin)"]
  AdminGuard --> AdminPage["AdminPage"]
  Pages --> Components["Feature & Common Components (GlowCard, Modal, Charts, Forms)"]
  Pages --> Client["api/client.js (Bearer JWT + ApiError + Blob Downloader)"]
  Pages --> Audio["utils/audioRecorder.js (16kHz Mono PCM WAV)"]
```

### 3.3 Backend Layered Architecture

```mermaid
flowchart LR
  Req["HTTP Request"] --> Helmet["helmet() + cors() + express.json(1mb)"]
  Helmet --> Router["/api/* Router"]
  Router --> AuthMW["requireAuth / requireAdmin"]
  AuthMW --> RateMW["createRateLimiter (Auth/AI/STT)"]
  RateMW --> UploadMW["Multer (Disk or Memory)"]
  UploadMW --> ValMW["Zod validateBody/Query/Params"]
  ValMW --> Ctrl["Controller (try/catch -> next)"]
  Ctrl --> Svc["Service Layer + withTransaction()"]
  Svc --> SQLite[("node:sqlite DatabaseSync")]
  Ctrl -.->|"throws AppError / ZodError / MulterError"| ErrMW["errorHandler.js"]
```

### 3.4 Module Dependency Graph (Backend Services)

```mermaid
flowchart TD
  App["app.js"] --> Routes["13 Route Modules"]
  Routes --> Ctrls["13 Controllers"]
  Ctrls --> AuthSvc["authService"] --> EmailSvc["emailService"]
  Ctrls --> AppSvc["applicationService"] --> RemSvc["reminderService"]
  Ctrls --> IntSvc["interviewService"] --> RemSvc
  Ctrls --> ContactSvc["contactService"] --> RemSvc
  Ctrls --> DocSvc["documentService"]
  Ctrls --> AdminSvc["adminService"]
  Ctrls --> AnalyticsSvc["analyticsService"]
  Ctrls --> ExportSvc["exportService"] --> AnalyticsSvc
  Ctrls --> CopilotSvc["copilotService"] --> CopilotCtx["copilotContextService"]
  CopilotCtx --> AppSvc
  CopilotCtx --> IntSvc
  CopilotCtx --> ContactSvc
  CopilotCtx --> DocSvc
  CopilotCtx --> DocText["documentTextService"]
  CopilotCtx --> AnalyticsSvc
  CopilotSvc --> AiSvc["aiProviderService"]
  Ctrls --> TrainerSvc["interviewTrainerService"] --> AiSvc
  TrainerSvc --> CopilotCtx
  TrainerSvc --> SttSvc["sttProviderService"]
  Ctrls --> MatcherSvc["resumeMatcherService"] --> AiSvc
  MatcherSvc --> CopilotCtx
  Server["server.js"] --> Cron["reminderScheduler"] --> EmailSvc
  Cron --> NotifSvc["notificationService"]
```

### 3.5 Application Request Lifecycle (Create/Update Application Example)

```mermaid
sequenceDiagram
  actor U as User
  participant UI as ApplicationForm.jsx
  participant API as api/client.js
  participant R as applicationRoutes.js
  participant MW as requireAuth + validateBody
  participant C as applicationController.js
  participant S as applicationService.js
  participant RS as reminderService.js
  participant DB as SQLite (withTransaction)

  U->>UI: Fill form & click Save
  UI->>UI: Client-side validate()
  UI->>API: applicationsApi.create(payload)
  API->>R: POST /api/applications (Bearer JWT)
  R->>MW: Verify HS256 JWT, load user, Zod parse
  MW->>C: create(req, res, next)
  C->>S: createApplication(db, userId, req.body)
  S->>DB: BEGIN
  S->>DB: INSERT INTO job_applications
  S->>DB: INSERT INTO status_history
  S->>DB: Sync application_documents & application_contacts
  S->>RS: syncApplicationFollowUpReminder()
  RS->>DB: INSERT OR IGNORE INTO reminders (due +5d 09:00 local)
  S->>DB: COMMIT
  S-->>C: { application }
  C-->>API: 201 Created JSON
  API-->>UI: Promise resolves -> Toast update -> Refresh list
```

### 3.6 Deployment Architecture (Configured vs. Documented)

```mermaid
flowchart LR
  subgraph Vercel["Vercel Static Hosting (frontend/vercel.json)"]
    SPA["Vite React Dist (SPA Rewrite /* -> /index.html)"]
  end
  subgraph Render["Render Web Service (render.yaml)"]
    Node["Node 24.13.1 (SERVE_FRONTEND=false)"]
    EphemeralDB[("Ephemeral Local Disk: data/jobtrack.db & data/uploads")]
    Node --> EphemeralDB
  end
  SPA -->|"CORS HTTPS VITE_API_BASE_URL/api"| Node
  Node --> Gemini["Google Gemini API"]
  Node --> Gnani["Gnani.ai Vachana API"]
  Node --> SMTP["SMTP Relay (Disabled in render.yaml!)"]
```

---

## 4. Architectural Coupling, Boundaries & Scalability Implications

1. **Synchronous SQLite (`node:sqlite`) Event-Loop Coupling:** `DatabaseSync` executes all queries synchronously on the Node.js main thread. While fast for single-node local workloads in WAL mode, heavy queries or concurrent requests contend for the single process and single SQLite writer lock (`busy_timeout = 5000`).
2. **External I/O Inside Transactions (Critical Flaw):** `authService.registerUser()` (`backend/src/services/authService.js:158-193`) runs `await issueAndSendVerificationCode()` (which performs an external SMTP handshake up to 10–15s) **inside** `withTransaction(db, async (conn) => ...)`, holding a SQLite write transaction open across network I/O.
3. **In-Memory Process State:** Rate limiters (`rateLimit.js`), `inFlightSessionSubmissions` lock (`interviewTrainerService.js`), and the `node-cron` scheduler (`reminderScheduler.js`) all live in single-process memory. Horizontal scaling (`>1` instance) would duplicate cron jobs, bypass rate limits, and lose upload disk state (`backend/data/uploads`).
4. **Ephemeral Cloud Storage Risk:** `render.yaml` deploys on Render's free tier (ephemeral filesystem) and runs `npm run start:presentation` (`db:init && demo:seed && start:backend`), meaning all user accounts, resumes, and AI history disappear on every container restart or redeploy.
5. **Tight Frontend–Backend Coupling Risks:** No OpenAPI/shared type schema exists between Express and React; as proven by `ResumeMatcherPage.jsx` (`company_name` vs `company`, `original_filename` vs `name`/`latestVersion`), UI bugs pass unit tests when mock data diverges from backend DTOs.
