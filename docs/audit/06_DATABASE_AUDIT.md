# 06 — Database & Data Architecture Audit

**Engine:** SQLite via Node.js v24 built-in `node:sqlite` (`DatabaseSync`)  
**Configuration (`backend/src/db/connection.js:35-41`):**
- `PRAGMA foreign_keys = ON;`
- `PRAGMA journal_mode = WAL;` (for file-backed DBs)
- `PRAGMA busy_timeout = 5000;`
- Singleton connection (`activeDb`) per process; explicit transactions and savepoints via `withTransaction(db, fn)`.

---

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
  users ||--o{ email_verifications : "verifies via"
  users ||--o{ job_applications : "owns"
  users ||--o{ status_history : "tracks"
  users ||--o{ interviews : "schedules"
  users ||--o{ reminders : "receives"
  users ||--o{ notifications : "receives"
  users ||--o{ documents : "uploads"
  users ||--o{ document_versions : "versions"
  users ||--o{ recruiter_contacts : "manages"
  users ||--o{ recruiter_interactions : "logs"
  users ||--o{ interview_trainer_sessions : "practices"
  users ||--o{ resume_match_analyses : "runs"
  users ||--o{ admin_audit_logs : "performs/targets"

  job_applications ||--o{ status_history : "records"
  job_applications ||--o{ interviews : "has"
  job_applications ||--o{ reminders : "triggers"
  job_applications ||--o{ notifications : "references"
  job_applications ||--o{ application_documents : "links"
  job_applications ||--o{ application_contacts : "links"
  job_applications ||--o{ recruiter_interactions : "contextualizes"
  job_applications ||--o{ interview_trainer_sessions : "informs"
  job_applications ||--o{ resume_match_analyses : "targets"

  interviews ||--o{ reminders : "triggers"
  interviews ||--o{ notifications : "references"
  reminders ||--o{ notifications : "emits"

  documents ||--o{ document_versions : "contains"
  documents ||--o{ application_documents : "attached via"
  documents ||--o{ interview_trainer_sessions : "supplies resume"
  documents ||--o{ resume_match_analyses : "evaluated in"

  recruiter_contacts ||--o{ recruiter_interactions : "has"
  recruiter_contacts ||--o{ application_contacts : "attached via"
  recruiter_contacts ||--o{ reminders : "triggers"
  recruiter_contacts ||--o{ notifications : "references"

  interview_trainer_sessions ||--o{ interview_trainer_turns : "contains"
```

---

## 2. Complete Table Inventory (18 Application Tables + `sqlite_sequence`)

| # | Table | Purpose | Key Columns & Constraints | Foreign Keys & Cascades | Indexes | Writers / Readers |
|---|---|---|---|---|---|---|
| 1 | `schema_migrations` | Tracks applied migration IDs | `version TEXT PK`, `applied_at TEXT` | None | PK on `version` | `migrate.js` |
| 2 | `users` | User accounts, RBAC, timezone, verification | `id PK`, `email UNIQUE COLLATE NOCASE`, `password_hash`, `role IN ('candidate','admin')`, `account_status IN ('active','suspended')`, `email_verified IN (0,1)`, `timezone` | None | `idx_users_email`, `idx_users_role_status` | `authService`, `adminService`, `provisionAdmin`, `seedDemo` |
| 3 | `email_verifications` | 6-digit HMAC OTP verification records | `id PK`, `otp_hash`, `expires_at`, `consumed_at`, `attempts >= 0` | `user_id -> users(id) CASCADE` | `idx_email_verifications_user_created`, `idx_email_verifications_email_active` | `authService` |
| 4 | `job_applications` | Core job pipeline items | `id PK`, `company`, `role_title`, `status` (6 enums), `work_mode` (3 enums), `salary_min/max >= 0` + `salary_max >= salary_min` | `user_id -> users(id) CASCADE` | `idx_applications_user_id`, `idx_applications_user_status`, `idx_applications_user_applied_date` | `applicationService`, `analyticsService`, `exportService`, `adminService`, `copilotContextService` |
| 5 | `status_history` | Append-only application stage audit trail | `id PK`, `from_status`, `to_status`, `note`, `changed_at` | `application_id -> job_applications(id) CASCADE`, `user_id -> users(id) CASCADE` | `idx_status_history_app_id`, `idx_status_history_user_id` | `applicationService`, `analyticsService`, `exportService` |
| 6 | `interviews` | Scheduled rounds & prep/feedback | `id PK`, `interview_type` (6 enums), `status` (4 enums), `scheduled_date`, `scheduled_time`, `duration_minutes (5..480)`, `prep_checklist` (JSON) | `user_id -> users(id) CASCADE`, `application_id -> job_applications(id) CASCADE` | `idx_interviews_user_date`, `idx_interviews_application_id`, `idx_interviews_user_status` | `interviewService`, `exportService`, `adminService`, `copilotContextService` |
| 7 | `reminders` | Scheduled follow-up, interview, thank-you, custom alerts | `id PK`, `reminder_type` (4 enums), `status` (4 enums), `due_at`, `dedupe_key`, `email_status` (5 enums), `UNIQUE(user_id, dedupe_key)` | `user_id -> users CASCADE`, `application_id -> job_applications CASCADE`, `interview_id -> interviews CASCADE`, `contact_id -> recruiter_contacts CASCADE` | `idx_reminders_user_status_due`, `idx_reminders_due_pending`, `idx_reminders_application_id`, `idx_reminders_interview_id`, `idx_reminders_contact_id` | `reminderService`, `reminderScheduler`, `adminService` |
| 8 | `notifications` | In-app delivered notifications | `id PK`, `type` (5 enums), `dedupe_key`, `is_read IN (0,1)`, `UNIQUE(user_id, dedupe_key)` | `user_id CASCADE`, `reminder_id SET NULL`, `application_id CASCADE`, `interview_id CASCADE`, `contact_id CASCADE` | `idx_notifications_user_read_created`, `idx_notifications_application_id`, `idx_notifications_interview_id`, `idx_notifications_contact_id` | `notificationService`, `reminderScheduler`, `seedDemo` |
| 9 | `documents` | Resume & cover letter metadata | `id PK`, `document_type IN ('resume','cover_letter')`, `is_default IN (0,1)`, `current_version >= 1`, `CHECK(document_type='resume' OR is_default=0)` | `user_id -> users(id) CASCADE` | `idx_documents_user_type_updated`, partial unique `idx_documents_user_default_resume` | `documentService`, `copilotContextService`, `adminService` |
| 10 | `document_versions` | Versioned uploaded file metadata | `id PK`, `version_number >= 1`, `original_filename`, `stored_filename`, `mime_type`, `file_size > 0`, `UNIQUE(document_id, version_number)` | `document_id -> documents(id) CASCADE`, `user_id -> users(id) CASCADE` | `idx_document_versions_doc_ver` | `documentService`, `adminService` |
| 11 | `application_documents` | M:N link between applications & documents | `id PK`, `linked_version`, `UNIQUE(application_id, document_id)` | `user_id`, `application_id`, `document_id` all `CASCADE` | `idx_application_documents_app_id`, `idx_application_documents_doc_id`, `idx_application_documents_user_id` | `applicationService`, `documentService` |
| 12 | `recruiter_contacts` | Recruiter CRM profiles | `id PK`, `status` (5 enums), `next_follow_up_date`, `last_contacted_at` | `user_id -> users(id) CASCADE` | `idx_recruiter_contacts_user_status`, `idx_recruiter_contacts_user_followup` | `contactService`, `copilotContextService`, `adminService` |
| 13 | `recruiter_interactions` | Chronological outreach log | `id PK`, `interaction_type` (5 enums), `summary`, `interaction_date` | `user_id CASCADE`, `contact_id CASCADE`, `application_id SET NULL` | `idx_recruiter_interactions_contact_date` | `contactService` |
| 14 | `application_contacts` | M:N link between applications & contacts | `id PK`, `UNIQUE(application_id, contact_id)` | `user_id`, `application_id`, `contact_id` all `CASCADE` | `idx_application_contacts_app_id`, `idx_application_contacts_contact_id` | `applicationService`, `contactService` |
| 15 | `admin_audit_logs` | Immutable admin action history | `id PK`, `target_email`, `action` (6 enums), `details`, `created_at` | `admin_user_id -> users(id) SET NULL`, `target_user_id -> users(id) SET NULL` | `idx_admin_audit_logs_created` | `adminService`, `provisionAdmin` |
| 16 | `interview_trainer_sessions` | AI mock interview session state & summary | `id PK`, `experience_level`, `interview_type` (7 enums), `difficulty`, `question_count (3..10)`, `preferred_mode ('text','voice')`, `status`, 4 score columns (0..100), `final_report_json` | `user_id CASCADE`, `application_id SET NULL`, `document_id SET NULL` | `idx_trainer_sessions_user_updated`, `idx_trainer_sessions_user_status` | `interviewTrainerService` |
| 17 | `interview_trainer_turns` | Individual Q&A turns & AI rubric evaluations | `id PK`, `turn_index >= 1`, `answer_source ('text','voice')`, 4 score columns, `evaluation_json`, `UNIQUE(session_id, turn_index)` | `session_id -> interview_trainer_sessions(id) CASCADE`, `user_id -> users(id) CASCADE` | `idx_trainer_turns_session_idx` | `interviewTrainerService` |
| 18 | `resume_match_analyses` | Saved AI resume-vs-JD match reports | `id PK`, `parsed_resume_json`, `compatibility_score (0..100)`, `methodology_note`, `analysis_json` | `user_id CASCADE`, `document_id SET NULL`, `application_id SET NULL` | `idx_resume_matches_user_created`, `idx_resume_matches_app_id` | `resumeMatcherService` |

---

## 3. Migration History & Schema Consistency

`backend/src/db/migrate.js` runs 10 idempotent migrations inside `withTransaction()`:
1. `001_initial_schema` — Executes `backend/src/db/schema.sql`
2. `002_interviews`
3. `003_timezone_reminders_notifications` (`ALTER TABLE users ADD COLUMN timezone ...` + `reminders`/`notifications`)
4. `004_documents`
5. `005_recruiter_contacts` (`ALTER TABLE reminders/notifications ADD COLUMN contact_id` + CRM tables)
6. `006_admin_rbac` (`ALTER TABLE users ADD COLUMN role`, `account_status` + `admin_audit_logs`)
7. `007_email_verification` (`ALTER TABLE users ADD COLUMN email_verified`, `email_verified_at` + `email_verifications`)
8. `008_ai_interview_trainer`
9. `009_interview_trainer_voice_mode` (`ALTER TABLE interview_trainer_sessions ADD COLUMN preferred_mode`)
10. `010_resume_matcher`

### Observed Database Artifacts on Disk
- `backend/data/jobtrack.db` (`57,344 bytes`, 19 tables, 23 users, migrations `001`–`010` applied) — active database.
- `backend/backend/data/jobtrack.db` (`237,568 bytes`, 15 tables, 1 user, migrations `001`–`006` applied) — stale nested artifact created when `DB_PATH=./backend/data/jobtrack.db` was evaluated relative to `backendRoot`.

---

## 4. Data Integrity, Performance & Concurrency Findings

1. **Forward Foreign Key Ordering in `schema.sql`:** `reminders` (line 92) and `notifications` (line 113) reference `recruiter_contacts(id)` before `recruiter_contacts` is defined at line 183. SQLite tolerates this during DDL creation, but it is brittle for external schema tools or Postgres ports.
2. **Dual Source of Truth (`schema.sql` vs `migrate.js`):** `schema.sql` already includes tables from migrations `002`–`010`, AND `migrate.js` duplicates the exact DDL strings for `002`–`010`. Future column edits risk updating one and forgetting the other.
3. **Async Transaction Lock Hazard (`authService.js:158`):** `withTransaction(db, async (conn) => ...)` awaits `sendVerificationEmail` inside `BEGIN ... COMMIT`. In SQLite, an open write transaction blocks all other writers (for up to `busy_timeout = 5000` ms) while waiting for SMTP I/O.
4. **Correlated Subqueries in List Queries:**
   - `adminService.js:15-50` (`ADMIN_USER_SUMMARY_SELECT_SQL`) executes 6 correlated subqueries per user row (`COUNT` and `MAX` across `job_applications`, `interviews`, `recruiter_contacts`).
   - `documentService.js:70-89` executes 2 correlated subqueries per document row.
   - `contactService.js:15-28` executes 2 correlated subqueries per contact row.
   All have supporting indexes (`user_id`, `document_id`, `contact_id`), so N+1 overhead is bounded for small datasets, but scales linearly with `LIMIT`.
5. **Cross-Tenant Composite Ownership Missing at FK Level:** Link tables (`application_documents`, `application_contacts`) store `user_id` alongside `application_id` and `document_id`/`contact_id`, but FKs only reference `id`, not `(id, user_id)`. Tenant isolation is enforced in application service code (`assertOwned*` + `WHERE user_id = ?`).
6. **JSON-in-TEXT Columns Without DB-Level JSON Check:** `interviews.prep_checklist`, `interview_trainer_sessions.final_report_json`, `interview_trainer_turns.evaluation_json`, `resume_match_analyses.parsed_resume_json`, and `analysis_json` are stored as `TEXT` and parsed defensively with `try/catch JSON.parse` in mappers.
7. **Data Retention:** Hard deletes (`DELETE FROM ...`) are used across all entities with `ON DELETE CASCADE` (except `notifications.reminder_id` and `admin_audit_logs.*` which use `ON DELETE SET NULL` to preserve audit trails).
