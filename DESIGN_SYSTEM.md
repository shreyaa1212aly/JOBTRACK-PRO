# Job Track Pro — Design System Specification

## 1. Design Philosophy
Job Track Pro uses an **executive-grade, crisp light interface** optimized for focused, high-density job search management. Visual hierarchy relies on calm slate neutrals, crisp 1px structural borders, restrained indigo accents, and purposeful semantic status pills—ensuring applications, deadlines, and funnel metrics stay scannable without visual clutter.

- **Accessibility**: All foreground/background pairs meet or exceed **WCAG 2.1 AA** contrast (`>= 4.5:1` for normal text, `>= 3:1` for large text and UI boundaries).
- **Zero-dependency CSS**: Built purely with CSS custom properties (`tokens.css`) and modular utility/component classes (`global.css`) so Vite builds cleanly with zero CSS framework conflicts.

---

## 2. Color Palette & Tokens (`frontend/src/styles/tokens.css`)

### Surface & Neutral Hierarchy
| Token | Value | Usage |
|---|---|---|
| `--bg-app` | `#f8fafc` | Primary page canvas behind cards and shell |
| `--bg-surface` | `#ffffff` | Cards, modals, tables, topbar, sidebar |
| `--bg-surface-muted` | `#f1f5f9` | Table headers, secondary wells, hover states, Kanban columns |
| `--text-primary` | `#0f172a` | Headings, primary table values, active inputs |
| `--text-secondary` | `#475569` | Body labels, subtitles, secondary metadata |
| `--text-muted` | `#64748b` | Captions, timestamps, empty-state descriptions (4.76:1 on white) |
| `--border-subtle` | `#e2e8f0` | Card borders, row dividers, input outlines |
| `--border-strong` | `#cbd5e1` | Hover borders, focus containers, divider accents |

### Brand & Semantic Accents
| Token | Value | Usage |
|---|---|---|
| `--color-primary` | `#4f46e5` | Primary CTA buttons, active nav indicators, focus outlines |
| `--color-primary-hover` | `#4338ca` | Hover/active state for primary interactive elements |
| `--color-danger` | `#dc2626` | Destructive actions (delete application), validation errors |
| `--color-success` | `#059669` | Positive outcomes, confirmations, offer highlights |
| `--color-warning` | `#d97706` | Active attention states, interview progress |

### Status Badge Visual System
Each application status uses a high-contrast pill (12px semibold, `9999px` radius, subtle tinted border):

| Status | Background (`--status-*-bg`) | Foreground (`--status-*-fg`) | CSS Class |
|---|---|---|---|
| **Saved** | `#f1f5f9` | `#334155` | `.badge-saved` |
| **Applied** | `#eff6ff` | `#1d4ed8` | `.badge-applied` |
| **Interviewing** | `#fef3c7` | `#92400e` | `.badge-interviewing` |
| **Offer** | `#ecfdf5` | `#047857` | `.badge-offer` |
| **Rejected** | `#fef2f2` | `#b91c1c` | `.badge-rejected` |
| **Withdrawn** | `#f3f4f6` | `#4b5563` | `.badge-withdrawn` |

### Chart Aesthetics (`--chart-1` .. `--chart-6`)
- `--chart-1`: `#4f46e5` (Indigo — Applications / Applied)
- `--chart-2`: `#0ea5e9` (Sky — Remote / Work Mode)
- `--chart-3`: `#d97706` (Amber — Interviewing)
- `--chart-4`: `#059669` (Emerald — Offers)
- `--chart-5`: `#e11d48` (Rose — Rejected)
- `--chart-6`: `#64748b` (Slate — Saved / Withdrawn / Baseline)

---

## 3. Typography & Spacing Scale

- **Sans Stack (`--font-sans`)**: `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`
- **Mono Stack (`--font-mono`)**: `'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` (used for dates, salary ranges, IDs, and tabular KPI numbers via `font-variant-numeric: tabular-nums`).
- **Type Hierarchy**:
  - Page Title (`h1` / `.page-title`): `1.5rem` (24px), weight `700`, tight tracking `-0.02em`
  - Section / Card Title (`.card-title`): `1rem` (16px), weight `600`
  - KPI Value (`.kpi-value`): `1.875rem` (30px), weight `700`, tabular numerals
  - Body / Table Cell: `0.875rem` (14px), line-height `1.5`
  - Table Header / Micro Label: `0.75rem` (12px), weight `600`, uppercase tracking `0.04em`
- **Spacing Scale**: `--space-1` (`4px`) through `--space-12` (`48px`) on a strict 4px grid.
- **Radii**: `--radius-sm` (`6px`), `--radius-md` (`10px`), `--radius-lg` (`14px`).
- **Elevation**: Subtle shadows (`--shadow-sm`, `--shadow-md`) paired with 1px `--border-subtle` strokes rather than heavy drop shadows.

---

## 4. Layout & Component Hierarchy

1. **Application Shell (`.app-shell`)**:
   - **Desktop (`> 1024px`)**: Fixed-width `256px` left sidebar (`.app-sidebar`) + fluid main area (`.app-main`) with sticky `64px` topbar (`.app-topbar`) and max-width `1360px` centered content container (`.app-content`).
   - **Tablet (`<= 1024px`) & Mobile (`<= 640px`)**: Sidebar collapses into an accessible slide-over drawer triggered by `.mobile-menu-btn` with `.sidebar-backdrop`.
2. **KPI Metrics Grid (`.kpi-grid` / `.kpi-card`)**:
   - Auto-responsive grid (`repeat(auto-fit, minmax(210px, 1fr))`) displaying total applications, active pipeline, response/interview/offer rates with clear label-value-meta hierarchy.
3. **Cards, Tables & Kanban Board**:
   - **Cards (`.card`)**: White surface, `1px solid var(--border-subtle)`, `--radius-lg`, `--shadow-sm`.
   - **Tables (`.table-wrapper` / `.table`)**: Horizontally scrollable on narrow viewports; uppercase muted headers on `--bg-surface-muted`; subtle row hover highlight.
   - **Kanban Board (`.kanban-board`)**: Horizontal multi-column pipeline layout (`.kanban-column`) with status header counts and compact application cards (`.kanban-card`), collapsing cleanly to vertical stacks or horizontal scroll on smaller screens.
4. **Forms, Modals & States**:
   - Inputs (`.input`, `.select`, `.textarea`) share consistent `40px` height, `--radius-sm`, and clear `:focus-visible` ring (`0 0 0 3px rgba(79, 70, 229, 0.16)`).
   - Validation feedback uses `.form-error` in `--color-danger`.
   - Accessible dialogs use `.modal-backdrop` + `.modal-dialog`.

---

## 5. Phase 1 — Interview Management Tokens & Primitives

### Interview Status Color System (WCAG AA)
| Status | Background (`--interview-*-bg`) | Foreground (`--interview-*-fg`) | CSS Class |
|---|---|---|---|
| **Upcoming** | `#eff6ff` | `#1d4ed8` | `.badge-upcoming` |
| **Completed** | `#ecfdf5` | `#047857` | `.badge-completed` |
| **Missed** | `#fef2f2` | `#b91c1c` | `.badge-missed` |
| **Cancelled** | `#f3f4f6` | `#4b5563` | `.badge-cancelled` |

### Calendar, Prep Checklist & Dashboard Primitives (`global.css`)
- **Calendar Shell & Views**:
  - `.calendar-toolbar` and `.calendar-view-tabs` (`.calendar-view-tab.active`) provide month/week/agenda view switching and date navigation.
  - **Month View**: `.calendar-weekday-row` + `.calendar-month-grid` with `.calendar-day-cell`, `.calendar-day-outside`, `.calendar-day-today`, and status-colored `.calendar-event-chip` pills (horizontally scrollable on `<= 640px` mobile screens).
  - **Week View**: `.calendar-week-grid` renders 7 columns on desktop, 2 columns on tablet (`<= 1024px`), and a single stacked column on mobile (`<= 640px`).
  - **Agenda View**: `.calendar-agenda-list` + `.calendar-agenda-item` for chronological interview cards.
- **Prep Checklist**:
  - `.checklist-list`, `.checklist-item`, and `.checklist-item-done` (muted surface + strikethrough label) support interactive interview preparation checklists.
- **Dashboard Upcoming Interviews**:
  - `.upcoming-interviews-list`, `.upcoming-interview-item`, `.upcoming-interview-date`, and `.upcoming-interview-meta` style the real-data upcoming interviews widget on `DashboardPage`.

---

## 6. Phase 2 — Reminders, Notifications & Bell Popover Primitives

### Reminder Status Color System (WCAG AA)
| Status | Background (`--reminder-*-bg`) | Foreground (`--reminder-*-fg`) | CSS Class |
|---|---|---|---|
| **Pending** | `#fef3c7` | `#92400e` | `.reminder-status-pending` |
| **Triggered** | `#eff6ff` | `#1d4ed8` | `.reminder-status-triggered` |
| **Completed** | `#ecfdf5` | `#047857` | `.reminder-status-completed` |
| **Cancelled** | `#f3f4f6` | `#4b5563` | `.reminder-status-cancelled` |

### Notification Bell, Dropdown & Page Primitives (`global.css`)
- **Topbar Bell & Unread Badge**:
  - `.notification-bell-wrapper` positions the topbar trigger (`.notification-bell-btn`) and high-contrast red counter pill (`.notification-count-badge`, `--notification-badge-bg: #dc2626`).
- **Dropdown Popover**:
  - `.notification-dropdown`, `.notification-dropdown-header`, `.notification-dropdown-list`, and `.notification-dropdown-footer` render the recent notifications preview; on mobile (`<= 640px`), `.notification-dropdown` docks cleanly across the viewport below the topbar.
  - `.notification-item`, `.notification-item-unread` (`--notification-unread-bg` with `--color-primary` left accent), `.notification-item-title`, and `.notification-item-meta` distinguish unread vs. read notifications.
- **Reminders & Notifications Page**:
  - `.notifications-layout` provides a two-column desktop grid (stacking to one column at `<= 1024px`).
  - `.reminder-list` and `.reminder-card` frame scheduled/triggered reminders alongside `.email-status-pill` (with `.email-status-sent`, `.email-status-dev_logged`, `.email-status-failed` modifiers).

---

## 7. Phase 3 — Document Library, Versions & Linked Chips

### Document Type & Default Tokens (WCAG AA)
| Token / Class | Background | Foreground | Usage |
|---|---|---|---|
| `.document-type-resume` | `--doc-resume-bg` (`#eef2ff`) | `--doc-resume-fg` (`#3730a3`) | Resume type pill |
| `.document-type-cover-letter` | `--doc-cover-bg` (`#f0fdfa`) | `--doc-cover-fg` (`#0f766e`) | Cover letter type pill |
| `.document-default-badge` | `--doc-default-bg` (`#ecfdf5`) | `--doc-default-fg` (`#047857`) | Default resume badge |

### Document Library & Linking Primitives (`global.css`)
- **Filter Tabs**: `.document-tabs` and `.document-tab.active` switch between All, Resumes, and Cover Letters.
- **Responsive Document Grid**: `.document-grid` displays 3 columns on desktop, 2 columns on tablet (`<= 1024px`), and 1 column on mobile (`<= 640px`), with `.document-card`, `.document-card-header`, `.document-card-meta`, and `.document-card-actions` (full-width stacked buttons on mobile).
- **Upload Dropzone**: `.document-dropzone` provides a dashed file-upload container (`--doc-dropzone-bg`, `--doc-dropzone-border`, `--doc-dropzone-hover-bg`).
- **Version History & Linked Chips**:
  - `.version-list`, `.version-item`, and `.version-item-current` display document version history and highlight the active version.
  - `.doc-chip-list` and `.doc-chip` render compact linked-document pills on `ApplicationDetailPage` and `DashboardPage`.

---

## 8. Phase 4 — Recruiter CRM Tokens, Contact Grid & Interaction Log

### Contact Status Color System (WCAG AA)
| Status | Background (`--contact-*-bg`) | Foreground (`--contact-*-fg`) | CSS Class |
|---|---|---|---|
| **Active** | `#ecfdf5` | `#047857` | `.badge-contact-active` |
| **Waiting Reply** | `#fef3c7` | `#92400e` | `.badge-contact-waiting_reply` |
| **In Touch** | `#eff6ff` | `#1d4ed8` | `.badge-contact-in_touch` |
| **Cold** | `#f1f5f9` | `#475569` | `.badge-contact-cold` |
| **Archived** | `#f3f4f6` | `#4b5563` | `.badge-contact-archived` |

### CRM Layout & Interaction Primitives (`global.css`)
- **Responsive Contacts Grid**: `.contacts-grid` displays 3 columns on desktop, 2 columns on tablet (`<= 1024px`), and 1 column on mobile (`<= 640px`), framing `.contact-card` items (`.contact-card-header`, `.contact-card-meta`, `.contact-card-actions`, stacking full-width action buttons on mobile).
- **Interaction Timeline**: `.interaction-list`, `.interaction-item`, and `.interaction-item-header` render logged calls, emails, meetings, messages, and follow-ups on `ContactDetailPage`.
- **Follow-Up Highlight Banner**: `.follow-up-banner` calls out upcoming follow-up dates and linked reminders across `ContactsPage`, `ContactDetailPage`, and `DashboardPage`.

---

## 9. Phase 5 — Admin Dashboard & RBAC Tokens

### Role & Account Status Color System (WCAG AA)
| Status / Role | Background | Foreground | CSS Class |
|---|---|---|---|
| **Admin** | `--role-admin-bg` (`#eef2ff`) | `--role-admin-fg` (`#3730a3`) | `.badge-role-admin` |
| **Candidate** | `--role-candidate-bg` (`#f1f5f9`) | `--role-candidate-fg` (`#334155`) | `.badge-role-candidate` |
| **Active** | `--account-active-bg` (`#ecfdf5`) | `--account-active-fg` (`#047857`) | `.badge-account-active` |
| **Suspended** | `--account-suspended-bg` (`#fef2f2`) | `--account-suspended-fg` (`#b91c1c`) | `.badge-account-suspended` |

### Admin Layout & Audit Table Primitives (`global.css`)
- **Platform Overview Grid**: `.admin-stats-grid` provides an auto-responsive KPI grid on desktop (`repeat(auto-fit, minmax(180px, 1fr))`), collapsing to 2 columns on tablet (`<= 1024px`) / mobile (`<= 640px`) and 1 column on narrow phones (`<= 420px`).
- **User Actions Cell**: `.admin-actions-cell` aligns role/status/delete action buttons horizontally on desktop and stacks them full-width on mobile (`<= 640px`).
- **Audit Log Table**: `.audit-log-table` aligns multi-line audit details cleanly at the top while keeping monospace timestamps single-line.

---

## 10. Phase 6 — CSV & PDF Export Controls

### Export Action & Filter Primitives (`global.css`)
- **Export Button Group**: `.export-actions` arranges CSV/PDF export buttons in a wrapping inline-flex row on desktop/tablet and expands cleanly to balanced full-width controls on mobile (`<= 640px`).
- **Date-Range Filter Bar**: `.export-filter-dates` renders compact inline `From` / `To` monospace date inputs (`min-width: 140px`, `height: 36px`) inside application and interview toolbars, stacking into a single-column grid on mobile (`<= 640px`).
