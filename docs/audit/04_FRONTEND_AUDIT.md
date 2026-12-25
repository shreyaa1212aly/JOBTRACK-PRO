# 04 — Frontend Deep Audit

**Framework:** React `^18.3.1`, React Router `^6.28.0`, Vite `^6.0.0` (`frontend/`)  
**Rendering Model:** Client-side SPA (`createRoot` in `frontend/src/main.jsx`)  
**Styling:** Zero-framework custom CSS (`tokens.css` → `global.css` → `glass.css`, plus `hero.css` imported by `HeroPage.jsx`)

---

## 1. Frontend Architecture

### 1.1 Routing & Route Guards (`frontend/src/App.jsx`)
- **Public Routes:**
  - `/` → `HeroPage`
  - `/login` → `LoginPage`
  - `/register` → `RegisterPage`
  - `/verify-email` → `VerifyEmailPage`
- **Protected Routes (`<ProtectedRoute />` rendering `<AppLayout />`):**
  - `/dashboard`, `/applications`, `/applications/:id`, `/interviews`, `/contacts`, `/contacts/:id`, `/documents`, `/notifications`, `/analytics`, `/copilot`, `/resume-matcher`, `/interview-trainer`, `/profile`
- **Admin-Only Routes (`<AdminRoute />` checking `user?.role === 'admin'`):**
  - `/admin` → `AdminPage` (redirects non-admins to `/dashboard`)
- **Fallback:** `*` → `<Navigate to="/dashboard" replace />`

### 1.2 State Management & Data Fetching
- **Global Contexts:**
  - `AuthContext` (`frontend/src/context/AuthContext.jsx`): Stores `user`, `token` (mirrored to `localStorage['jobtrack_token']`), `loading`, `isAuthenticated` (`Boolean(user && token && user.email_verified !== false)`). Registers a global `unauthorizedHandler` in `api/client.js` to clear token and redirect on `401` or `403 EMAIL_NOT_VERIFIED`.
  - `ToastContext` (`frontend/src/context/ToastContext.jsx`): Manages up to 4 concurrent toast pills (`success`, `info`, `error`, `loading`) with auto-dismissal timers and cleanup on unmount.
- **Page-Local Fetching:** No React Query, SWR, or Redux. Each page uses `useState` + `useCallback` + `useEffect` calling `api/client.js`.
- **Cross-Component Event Bus:** `NotificationBell.jsx` exports `emitNotificationsChanged()` (`window.dispatchEvent(new CustomEvent('jobtrack:notifications-changed'))`) so `NotificationsPage.jsx` and `NotificationBell.jsx` stay synchronized.
- **Session Persistence:** `CopilotPanel.jsx` persists up to 24 chat messages per user in `window.sessionStorage` (`jobtrack_copilot_messages_${userId}`).

### 1.3 API Client (`frontend/src/api/client.js`)
- Base URL: `(import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')`.
- **Strengths:** Uniform `ApiError(status, code, message, details)`, `extractFieldErrors`, `FormData` support, authenticated blob download (`downloadAuthenticatedBlob`) with `Content-Disposition` UTF-8/quoted filename parsing.
- **Defects / Duplication:**
  - `interviewTrainerApi.speakQuestion` (`client.js:354-401`) reimplements `fetch()` + auth header + error parsing + `unauthorizedHandler` instead of sharing `downloadAuthenticatedBlob` / `request`.
  - `downloadAuthenticatedBlob` (`client.js:186-214`) checks `response.status === 401` but omits the `403 EMAIL_NOT_VERIFIED` check present in `request()`.
  - `ApplicationDetailPage.jsx:233-244` and `DocumentsPage.jsx:28-36` each reimplement `triggerBrowserDownload` locally instead of importing `triggerBlobDownload` from `client.js:216`.

---

## 2. Component & Page Audit

| Component / File | Responsibility | Props / State | Consumers | Reusability & Performance Notes |
|---|---|---|---|---|
| `AppLayout.jsx` | Sidebar navigation, mobile drawer, topbar, `NotificationBell` | `mobileOpen`, `useAuth()` | `ProtectedRoute` (`App.jsx`) | Wraps `<Outlet />` in `<div key={location.pathname} className="jt-page-transition">`: **remounts entire page subtree on every route change**, even within parameterized routes if path changes. |
| `GlowCard.jsx` | Dark glass card with cursor spotlight & 3D CSS tilt | `as`, `tilt`, `interactive`, `delayIndex` | Analytics, Dashboard, Auth, Copilot, Trainer, Matcher, Documents | Uses `requestAnimationFrame` + cancels on unmount + checks `prefers-reduced-motion`. Good performance. |
| `Modal.jsx` | Dialog overlay with `Escape` & backdrop close | `isOpen`, `onClose`, `title`, `footer` | Applications, Interviews, Contacts, Documents, Notifications, Admin, Trainer | **Accessibility gap:** No focus trap (`Tab` can escape into background), does not restore focus to trigger element on close, does not lock body scroll. |
| `NotificationBell.jsx` | Topbar bell, unread badge, popover dropdown | `open`, `unreadCount`, `notifications` | `AppLayout.jsx` | Polls `GET /api/notifications/unread-count` every 60s. Does not link contact notifications (`contact_id`) to `/contacts/:id`. |
| `ApplicationForm.jsx` | Create/edit application + link docs & contacts | `initialValues`, `documents`, `contacts`, `onSubmit` | `DashboardPage`, `ApplicationsPage`, `ApplicationDetailPage` | Fetches `/api/documents` and `/api/contacts` on mount whenever props aren't passed (`DashboardPage` fetches documents itself too, causing duplicate requests if opened). |
| `ApplicationTable.jsx` | Sortable, responsive table with inline status `<select>` | `applications`, `onEdit`, `onDelete`, `onStatusChange`, `onSort` | `ApplicationsPage` | Clean semantic `<table>` with `.hide-mobile` columns. |
| `ApplicationBoard.jsx` | 6-column Kanban view | `applications`, `onStatusChange`, `onEdit` | `ApplicationsPage` | Accessible `<select>` status mover instead of drag-and-drop; lacks Delete button on cards; capped at 100 apps (`ApplicationsPage.jsx:75`). |
| `AnalyticsMetricsGrid.jsx`, `StatusDistributionChart.jsx`, `ApplicationTrendsChart.jsx` | Zero-dependency SVG donut + bar charts + KPI cards | `summary`, `distribution`, `workModes`, `trends`, `recentActivity`, `loading` | `DashboardPage`, `AnalyticsPage` | Pure SVG with `<title>` tooltips and `aria-label`s; avoids heavy chart libraries. |
| `InterviewCalendar.jsx` | Month / Week / Agenda views | `interviews`, `view`, `anchorDate` | `InterviewsPage` | **Bug:** Computes `todayIso = new Date().toISOString().slice(0, 10)` (UTC date) instead of user's `timezone`! |
| `CopilotPanel.jsx` (901 lines) | Chat UI, context selectors, starter chips, Gnani voice recorder | `initialApplicationId`, `initialDocumentId`, `initialJobDescription`, `initialPrompt` | `CopilotPage` | **Oversized component** combining chat state, sessionStorage, context fetching, and voice recording lifecycle. Uses `activeModel` default `'gemini-3.5-flash-lite'` hardcoded in initial state before first chat. |
| `CopilotMessageContent.jsx` | Safe custom markdown + email draft card renderer | `content` | `CopilotPanel` | Renders React elements directly (no `dangerouslySetInnerHTML`), preventing XSS from AI output. |
| `InterviewSessionView.jsx` (750 lines) | Live Q&A session, Gnani TTS playback + browser fallback, Gnani STT recording | `session`, `turns`, `currentTurn`, `voiceStatus` | `InterviewTrainerPage` | **Oversized component**; handles `URL.createObjectURL` cleanup and `speechSynthesis.cancel()` properly on unmount. |
| `ResumeMatcherPage.jsx` (459 lines) | Resume vs JD form, results view, history sidebar | `documents`, `applications`, `history`, `activeAnalysis` | Route `/resume-matcher` | **Critical bugs:** Reads `doc.original_filename` (undefined on `/api/documents` list items), `app.company_name` (undefined on `/api/applications` items), passes string `uploadError` to `DocumentUploadModal` `serverError`, missing `.select`/`.input`/`.textarea` classes on form controls. |
| `audioRecorder.js` | Browser mic capture → 16 kHz mono PCM WAV | `createVoiceRecorder` | `CopilotPanel`, `InterviewSessionView` | Uses deprecated `ScriptProcessorNode` (`createScriptProcessor(4096, 1, 1)`); cleanly stops media tracks and closes `AudioContext` on stop/cancel. |

---

## 3. Design System, CSS & UX Audit

1. **Documentation vs. Reality Mismatch:** `DESIGN_SYSTEM.md` documents a light theme (`#f8fafc`, `#ffffff`, `#4f46e5`), whereas `tokens.css` + `glass.css` implement **Dark Nocturne Glassmorphism** (`#07060a`, `rgba(17, 15, 27, 0.78)`, `#8b5cf6`).
2. **Undefined CSS Variables in `glass.css`:** Lines 1950–2311 (`.jt-matcher-*`) reference `var(--color-text)`, `var(--color-text-secondary)`, and `var(--color-text-muted)`, none of which exist in `tokens.css` (which uses `--text-primary`, `--text-secondary`, `--text-muted`).
3. **Loading, Empty & Error States:** Consistently implemented across all pages via `LoadingState`, `EmptyState`, `ErrorBanner` (with Retry button), and `ToastContainer`.
4. **Accessibility:**
   - Good: Semantic landmarks (`<aside>`, `<header>`, `<main>`, `<nav>`), `aria-label`s, `aria-live` regions on `LoadingState`/`ToastContainer`/voice bar, `role="dialog"` on `Modal`, keyboard `Enter` send in `CopilotPanel`, `Escape` close on `Modal` and mobile drawer.
   - Gaps: No focus trap or focus restoration in `Modal.jsx`; `AppLayout.jsx` lacks a "Skip to main content" link; `ApplicationBoard` cards lack drag-and-drop (though accessible `<select>` works well for keyboard users).
5. **Performance & Bundle Size:**
   - Production Vite build emits: `index.html` (`0.72 kB`), `index-*.css` (`93.27 kB`), `index-*.js` (`479.24 kB`, gzip `128.50 kB`), `hero-sculpture-*.png` (`1,270.19 kB` — **1.27 MB unoptimized PNG**!).
   - **No route-level code splitting (`React.lazy` / `Suspense`):** All 18 pages (including `AdminPage`, `InterviewTrainerPage`, `ResumeMatcherPage`, `CopilotPage`) are bundled eagerly into one `479 kB` JS chunk.
   - **Unused asset:** `frontend/src/assets/hero-sculpture-backdrop.jpg` (201 KB) exists in `src/assets/` but is not referenced.
