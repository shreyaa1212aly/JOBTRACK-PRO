import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, withTransaction } from './connection.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');
const INITIAL_MIGRATION_VERSION = '001_initial_schema';
const INTERVIEWS_MIGRATION_VERSION = '002_interviews';
const TIMEZONE_REMINDERS_MIGRATION_VERSION = '003_timezone_reminders_notifications';
const DOCUMENTS_MIGRATION_VERSION = '004_documents';
const RECRUITER_CONTACTS_MIGRATION_VERSION = '005_recruiter_contacts';
const ADMIN_RBAC_MIGRATION_VERSION = '006_admin_rbac';
const EMAIL_VERIFICATION_MIGRATION_VERSION = '007_email_verification';
const INTERVIEW_TRAINER_MIGRATION_VERSION = '008_ai_interview_trainer';
const INTERVIEW_TRAINER_VOICE_MIGRATION_VERSION = '009_interview_trainer_voice_mode';
const RESUME_MATCHER_MIGRATION_VERSION = '010_resume_matcher';
const SESSION_REVOCATION_MIGRATION_VERSION = '011_session_revocation';

const INTERVIEWS_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS interviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
  interview_type TEXT NOT NULL CHECK (interview_type IN ('phone', 'video', 'technical', 'behavioral', 'hr', 'final')),
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'completed', 'missed', 'cancelled')),
  scheduled_date TEXT NOT NULL,
  scheduled_time TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 45 CHECK (duration_minutes >= 5 AND duration_minutes <= 480),
  location_or_link TEXT NOT NULL DEFAULT '',
  interviewer_name TEXT NOT NULL DEFAULT '',
  prep_checklist TEXT NOT NULL DEFAULT '[]',
  questions TEXT NOT NULL DEFAULT '',
  feedback TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_interviews_user_date ON interviews(user_id, scheduled_date, scheduled_time);
CREATE INDEX IF NOT EXISTS idx_interviews_application_id ON interviews(application_id);
CREATE INDEX IF NOT EXISTS idx_interviews_user_status ON interviews(user_id, status);
`;

const TIMEZONE_REMINDERS_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id INTEGER REFERENCES job_applications(id) ON DELETE CASCADE,
  interview_id INTEGER REFERENCES interviews(id) ON DELETE CASCADE,
  reminder_type TEXT NOT NULL CHECK (reminder_type IN ('follow_up', 'interview', 'thank_you', 'custom')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'triggered', 'completed', 'cancelled')),
  title TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  due_at TEXT NOT NULL,
  dedupe_key TEXT,
  email_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'dev_logged', 'skipped', 'failed')),
  email_error TEXT NOT NULL DEFAULT '',
  triggered_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(user_id, dedupe_key)
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reminder_id INTEGER REFERENCES reminders(id) ON DELETE SET NULL,
  application_id INTEGER REFERENCES job_applications(id) ON DELETE CASCADE,
  interview_id INTEGER REFERENCES interviews(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('follow_up', 'interview', 'thank_you', 'custom', 'system')),
  title TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  dedupe_key TEXT,
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(user_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_reminders_user_status_due ON reminders(user_id, status, due_at);
CREATE INDEX IF NOT EXISTS idx_reminders_due_pending ON reminders(status, due_at);
CREATE INDEX IF NOT EXISTS idx_reminders_application_id ON reminders(application_id);
CREATE INDEX IF NOT EXISTS idx_reminders_interview_id ON reminders(interview_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created ON notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_application_id ON notifications(application_id);
CREATE INDEX IF NOT EXISTS idx_notifications_interview_id ON notifications(interview_id);
`;

const DOCUMENTS_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  document_type TEXT NOT NULL CHECK (document_type IN ('resume', 'cover_letter')),
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version >= 1),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (document_type = 'resume' OR is_default = 0)
);

CREATE TABLE IF NOT EXISTS document_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  original_filename TEXT NOT NULL,
  stored_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size > 0),
  version_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(document_id, version_number)
);

CREATE TABLE IF NOT EXISTS application_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  linked_version INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(application_id, document_id)
);

CREATE INDEX IF NOT EXISTS idx_documents_user_type_updated ON documents(user_id, document_type, updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_documents_user_default_resume ON documents(user_id) WHERE document_type = 'resume' AND is_default = 1;
CREATE INDEX IF NOT EXISTS idx_document_versions_doc_ver ON document_versions(document_id, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_application_documents_app_id ON application_documents(application_id);
CREATE INDEX IF NOT EXISTS idx_application_documents_doc_id ON application_documents(document_id);
CREATE INDEX IF NOT EXISTS idx_application_documents_user_id ON application_documents(user_id);
`;

const RECRUITER_CONTACTS_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS recruiter_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  company TEXT NOT NULL,
  designation TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  linkedin_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'waiting_reply', 'in_touch', 'cold', 'archived')),
  next_follow_up_date TEXT,
  last_contacted_at TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS recruiter_interactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_id INTEGER NOT NULL REFERENCES recruiter_contacts(id) ON DELETE CASCADE,
  application_id INTEGER REFERENCES job_applications(id) ON DELETE SET NULL,
  interaction_type TEXT NOT NULL CHECK (interaction_type IN ('call', 'email', 'meeting', 'message', 'follow_up')),
  summary TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  interaction_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS application_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
  contact_id INTEGER NOT NULL REFERENCES recruiter_contacts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(application_id, contact_id)
);

CREATE INDEX IF NOT EXISTS idx_recruiter_contacts_user_status ON recruiter_contacts(user_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_recruiter_contacts_user_followup ON recruiter_contacts(user_id, next_follow_up_date);
CREATE INDEX IF NOT EXISTS idx_recruiter_interactions_contact_date ON recruiter_interactions(contact_id, interaction_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_application_contacts_app_id ON application_contacts(application_id);
CREATE INDEX IF NOT EXISTS idx_application_contacts_contact_id ON application_contacts(contact_id);
CREATE INDEX IF NOT EXISTS idx_reminders_contact_id ON reminders(contact_id);
CREATE INDEX IF NOT EXISTS idx_notifications_contact_id ON notifications(contact_id);
`;

const ADMIN_RBAC_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  target_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL CHECK (action IN ('PROVISION_ADMIN', 'ACTIVATE_USER', 'SUSPEND_USER', 'PROMOTE_USER', 'DEMOTE_USER', 'DELETE_USER')),
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_users_role_status ON users(role, account_status);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created ON admin_audit_logs(created_at DESC, id DESC);
`;

const EMAIL_VERIFICATION_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS email_verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_email_verifications_user_created ON email_verifications(user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_email_verifications_email_active ON email_verifications(email, consumed_at, expires_at);
`;

const INTERVIEW_TRAINER_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS interview_trainer_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id INTEGER REFERENCES job_applications(id) ON DELETE SET NULL,
  document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
  target_role TEXT NOT NULL,
  experience_level TEXT NOT NULL CHECK (experience_level IN ('entry', 'mid', 'senior', 'lead')),
  interview_type TEXT NOT NULL CHECK (interview_type IN ('HR', 'Technical', 'Behavioral', 'Software Development', 'DSA', 'AI/ML', 'System Design')),
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  question_count INTEGER NOT NULL DEFAULT 5 CHECK (question_count >= 3 AND question_count <= 10),
  job_description TEXT NOT NULL DEFAULT '',
  resume_filename TEXT NOT NULL DEFAULT '',
  resume_excerpt TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed', 'abandoned')),
  overall_score INTEGER CHECK (overall_score IS NULL OR (overall_score >= 0 AND overall_score <= 100)),
  communication_score INTEGER CHECK (communication_score IS NULL OR (communication_score >= 0 AND communication_score <= 100)),
  technical_accuracy_score INTEGER CHECK (technical_accuracy_score IS NULL OR (technical_accuracy_score >= 0 AND technical_accuracy_score <= 100)),
  relevance_score INTEGER CHECK (relevance_score IS NULL OR (relevance_score >= 0 AND relevance_score <= 100)),
  final_report_json TEXT NOT NULL DEFAULT '{}',
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS interview_trainer_turns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES interview_trainer_sessions(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  turn_index INTEGER NOT NULL CHECK (turn_index >= 1),
  question_text TEXT NOT NULL,
  question_topic TEXT NOT NULL DEFAULT '',
  is_follow_up INTEGER NOT NULL DEFAULT 0 CHECK (is_follow_up IN (0, 1)),
  user_answer TEXT,
  answer_source TEXT NOT NULL DEFAULT 'text' CHECK (answer_source IN ('text', 'voice')),
  overall_score INTEGER CHECK (overall_score IS NULL OR (overall_score >= 0 AND overall_score <= 100)),
  communication_score INTEGER CHECK (communication_score IS NULL OR (communication_score >= 0 AND communication_score <= 100)),
  technical_accuracy_score INTEGER CHECK (technical_accuracy_score IS NULL OR (technical_accuracy_score >= 0 AND technical_accuracy_score <= 100)),
  relevance_score INTEGER CHECK (relevance_score IS NULL OR (relevance_score >= 0 AND relevance_score <= 100)),
  evaluation_json TEXT NOT NULL DEFAULT '{}',
  asked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  answered_at TEXT,
  UNIQUE(session_id, turn_index)
);

CREATE INDEX IF NOT EXISTS idx_trainer_sessions_user_updated ON interview_trainer_sessions(user_id, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_trainer_sessions_user_status ON interview_trainer_sessions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_trainer_turns_session_idx ON interview_trainer_turns(session_id, turn_index ASC);
`;

const RESUME_MATCHER_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS resume_match_analyses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
  application_id INTEGER REFERENCES job_applications(id) ON DELETE SET NULL,
  resume_filename TEXT NOT NULL DEFAULT '',
  resume_excerpt TEXT NOT NULL DEFAULT '',
  parsed_resume_json TEXT NOT NULL DEFAULT '{}',
  target_role TEXT NOT NULL DEFAULT '',
  company_name TEXT NOT NULL DEFAULT '',
  job_description TEXT NOT NULL,
  compatibility_score INTEGER NOT NULL CHECK (compatibility_score >= 0 AND compatibility_score <= 100),
  methodology_note TEXT NOT NULL DEFAULT '',
  analysis_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_resume_matches_user_created ON resume_match_analyses(user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_resume_matches_app_id ON resume_match_analyses(application_id);
`;

function ensureColumn(conn, tableName, columnName, alterSql) {
  const columns = conn.prepare(`PRAGMA table_info(${tableName})`).all();
  if (!columns.some((col) => col.name === columnName)) {
    conn.exec(alterSql);
  }
}

/**
 * Idempotently applies database schema migrations and records applied versions.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @returns {{ version: string, applied: boolean, appliedVersions: string[] }}
 */
export function runMigrations(db) {
  if (!db) {
    throw new TypeError('Database instance is required for runMigrations');
  }

  return withTransaction(db, (conn) => {
    conn.exec(
      "CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')));"
    );

    const checkStmt = conn.prepare('SELECT version FROM schema_migrations WHERE version = ?');
    const insertStmt = conn.prepare('INSERT OR IGNORE INTO schema_migrations (version) VALUES (?)');
    const appliedVersions = [];

    if (!checkStmt.get(INITIAL_MIGRATION_VERSION)) {
      const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
      conn.exec(schemaSql);
      insertStmt.run(INITIAL_MIGRATION_VERSION);
      appliedVersions.push(INITIAL_MIGRATION_VERSION);
    }

    if (!checkStmt.get(INTERVIEWS_MIGRATION_VERSION)) {
      conn.exec(INTERVIEWS_MIGRATION_SQL);
      insertStmt.run(INTERVIEWS_MIGRATION_VERSION);
      appliedVersions.push(INTERVIEWS_MIGRATION_VERSION);
    }

    if (!checkStmt.get(TIMEZONE_REMINDERS_MIGRATION_VERSION)) {
      ensureColumn(
        conn,
        'users',
        'timezone',
        "ALTER TABLE users ADD COLUMN timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata';"
      );
      conn.exec(TIMEZONE_REMINDERS_MIGRATION_SQL);
      insertStmt.run(TIMEZONE_REMINDERS_MIGRATION_VERSION);
      appliedVersions.push(TIMEZONE_REMINDERS_MIGRATION_VERSION);
    }

    if (!checkStmt.get(DOCUMENTS_MIGRATION_VERSION)) {
      conn.exec(DOCUMENTS_MIGRATION_SQL);
      insertStmt.run(DOCUMENTS_MIGRATION_VERSION);
      appliedVersions.push(DOCUMENTS_MIGRATION_VERSION);
    }

    if (!checkStmt.get(RECRUITER_CONTACTS_MIGRATION_VERSION)) {
      ensureColumn(
        conn,
        'reminders',
        'contact_id',
        'ALTER TABLE reminders ADD COLUMN contact_id INTEGER REFERENCES recruiter_contacts(id) ON DELETE CASCADE;'
      );
      ensureColumn(
        conn,
        'notifications',
        'contact_id',
        'ALTER TABLE notifications ADD COLUMN contact_id INTEGER REFERENCES recruiter_contacts(id) ON DELETE CASCADE;'
      );
      conn.exec(RECRUITER_CONTACTS_MIGRATION_SQL);
      insertStmt.run(RECRUITER_CONTACTS_MIGRATION_VERSION);
      appliedVersions.push(RECRUITER_CONTACTS_MIGRATION_VERSION);
    }

    if (!checkStmt.get(ADMIN_RBAC_MIGRATION_VERSION)) {
      ensureColumn(
        conn,
        'users',
        'role',
        "ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'candidate' CHECK (role IN ('candidate', 'admin'));"
      );
      ensureColumn(
        conn,
        'users',
        'account_status',
        "ALTER TABLE users ADD COLUMN account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended'));"
      );
      conn.exec(ADMIN_RBAC_MIGRATION_SQL);
      insertStmt.run(ADMIN_RBAC_MIGRATION_VERSION);
      appliedVersions.push(ADMIN_RBAC_MIGRATION_VERSION);
    }

    if (!checkStmt.get(EMAIL_VERIFICATION_MIGRATION_VERSION)) {
      ensureColumn(
        conn,
        'users',
        'email_verified',
        'ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1));'
      );
      ensureColumn(
        conn,
        'users',
        'email_verified_at',
        'ALTER TABLE users ADD COLUMN email_verified_at TEXT;'
      );
      conn.exec(EMAIL_VERIFICATION_MIGRATION_SQL);
      insertStmt.run(EMAIL_VERIFICATION_MIGRATION_VERSION);
      appliedVersions.push(EMAIL_VERIFICATION_MIGRATION_VERSION);
    }

    if (!checkStmt.get(INTERVIEW_TRAINER_MIGRATION_VERSION)) {
      conn.exec(INTERVIEW_TRAINER_MIGRATION_SQL);
      insertStmt.run(INTERVIEW_TRAINER_MIGRATION_VERSION);
      appliedVersions.push(INTERVIEW_TRAINER_MIGRATION_VERSION);
    }

    if (!checkStmt.get(INTERVIEW_TRAINER_VOICE_MIGRATION_VERSION)) {
      ensureColumn(
        conn,
        'interview_trainer_sessions',
        'preferred_mode',
        "ALTER TABLE interview_trainer_sessions ADD COLUMN preferred_mode TEXT NOT NULL DEFAULT 'text' CHECK (preferred_mode IN ('text', 'voice'));"
      );
      insertStmt.run(INTERVIEW_TRAINER_VOICE_MIGRATION_VERSION);
      appliedVersions.push(INTERVIEW_TRAINER_VOICE_MIGRATION_VERSION);
    }

    if (!checkStmt.get(RESUME_MATCHER_MIGRATION_VERSION)) {
      conn.exec(RESUME_MATCHER_MIGRATION_SQL);
      insertStmt.run(RESUME_MATCHER_MIGRATION_VERSION);
      appliedVersions.push(RESUME_MATCHER_MIGRATION_VERSION);
    }

    if (!checkStmt.get(SESSION_REVOCATION_MIGRATION_VERSION)) {
      ensureColumn(
        conn,
        'users',
        'token_version',
        'ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1 CHECK (token_version >= 1);'
      );
      insertStmt.run(SESSION_REVOCATION_MIGRATION_VERSION);
      appliedVersions.push(SESSION_REVOCATION_MIGRATION_VERSION);
    }

    return {
      version: SESSION_REVOCATION_MIGRATION_VERSION,
      applied: appliedVersions.length > 0,
      appliedVersions,
    };
  });
}

/**
 * Opens the database and executes all pending migrations.
 *
 * @param {string} [dbPath]
 * @returns {import('node:sqlite').DatabaseSync}
 */
export function initDatabase(dbPath) {
  const db = getDb(dbPath);
  runMigrations(db);
  return db;
}
