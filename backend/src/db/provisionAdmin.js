import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { closeDb, resolveDbPath, withTransaction } from './connection.js';
import { initDatabase } from './migrate.js';
import { AppError } from '../middleware/errorHandler.js';

const BCRYPT_COST = 10;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USER_SELECT_COLUMNS =
  'id, name, email, target_role, location, timezone, role, account_status, email_verified, email_verified_at, created_at, updated_at';

function mapUser(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    name: String(row.name),
    email: String(row.email),
    target_role: String(row.target_role ?? ''),
    location: String(row.location ?? ''),
    timezone: String(row.timezone || 'Asia/Kolkata'),
    role: String(row.role || 'candidate'),
    account_status: String(row.account_status || 'active'),
    email_verified: Boolean(row.email_verified),
    email_verified_at: row.email_verified_at ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapAuditLog(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    admin_user_id: row.admin_user_id === null ? null : Number(row.admin_user_id),
    target_user_id: row.target_user_id === null ? null : Number(row.target_user_id),
    target_email: String(row.target_email ?? ''),
    action: String(row.action),
    details: String(row.details ?? ''),
    created_at: String(row.created_at),
  };
}

/**
 * Provisions a new administrator or promotes an existing user to active admin,
 * recording a PROVISION_ADMIN entry in admin_audit_logs.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ email: string, password: string, name?: string }} input
 * @returns {Promise<{ user: object, created: boolean, auditLog: object }>}
 */
export async function provisionAdminUser(db, { email, password, name } = {}) {
  if (!db) {
    throw new TypeError('Database instance is required for provisionAdminUser');
  }

  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Valid administrator email is required', [
      { field: 'email', message: 'Valid email address is required' },
    ]);
  }

  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Administrator password must be between 8 and 128 characters',
      [{ field: 'password', message: 'Password must be between 8 and 128 characters' }]
    );
  }

  let normalizedName;
  if (name !== undefined && name !== null && String(name).trim() !== '') {
    normalizedName = String(name).trim();
    if (normalizedName.length < 2 || normalizedName.length > 100) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Name must be between 2 and 100 characters', [
        { field: 'name', message: 'Name must be between 2 and 100 characters' },
      ]);
    }
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  return withTransaction(db, (conn) => {
    const now = new Date().toISOString();
    const existing = conn
      .prepare(`SELECT ${USER_SELECT_COLUMNS} FROM users WHERE email = ?`)
      .get(normalizedEmail);

    let userId;
    let created = false;

    if (existing) {
      userId = Number(existing.id);
      const nextName = normalizedName ?? String(existing.name);
      conn
        .prepare(
          `UPDATE users
           SET name = ?,
               password_hash = ?,
               role = 'admin',
               account_status = 'active',
               email_verified = 1,
               email_verified_at = COALESCE(email_verified_at, ?),
               updated_at = ?
           WHERE id = ?`
        )
        .run(nextName, passwordHash, now, now, userId);
    } else {
      const insertName = normalizedName ?? 'System Admin';
      const result = conn
        .prepare(
          `INSERT INTO users (
             name, email, password_hash, role, account_status, email_verified, email_verified_at, created_at, updated_at
           )
           VALUES (?, ?, ?, 'admin', 'active', 1, ?, ?, ?)`
        )
        .run(insertName, normalizedEmail, passwordHash, now, now, now);
      userId = Number(result.lastInsertRowid);
      created = true;
    }

    const userRow = conn
      .prepare(`SELECT ${USER_SELECT_COLUMNS} FROM users WHERE id = ?`)
      .get(userId);
    const user = mapUser(userRow);

    const details = created
      ? 'Provisioned new admin account via local CLI'
      : 'Promoted existing account to active admin via local CLI';

    const logResult = conn
      .prepare(
        `INSERT INTO admin_audit_logs (admin_user_id, target_user_id, target_email, action, details, created_at)
         VALUES (?, ?, ?, 'PROVISION_ADMIN', ?, ?)`
      )
      .run(user.id, user.id, user.email, details, now);

    const auditRow = conn
      .prepare(
        `SELECT id, admin_user_id, target_user_id, target_email, action, details, created_at
         FROM admin_audit_logs
         WHERE id = ?`
      )
      .get(Number(logResult.lastInsertRowid));

    return {
      user,
      created,
      auditLog: mapAuditLog(auditRow),
    };
  });
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--help' || token === '-h') {
      args.help = true;
      continue;
    }
    if (token.startsWith('--')) {
      const eqIndex = token.indexOf('=');
      if (eqIndex !== -1) {
        const key = token.slice(2, eqIndex);
        args[key] = token.slice(eqIndex + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          args[key] = next;
          i += 1;
        } else {
          args[key] = '';
        }
      }
    }
  }
  return args;
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      'Usage: node src/db/provisionAdmin.js --email <admin@example.com> --password <min-8-chars> [--name "System Admin"]'
    );
    return;
  }

  const email = args.email ?? process.env.ADMIN_EMAIL;
  const password = args.password ?? process.env.ADMIN_PASSWORD;
  const name = args.name ?? process.env.ADMIN_NAME;

  if (!email || !password) {
    console.error(
      'Error: --email and --password (or ADMIN_EMAIL and ADMIN_PASSWORD env vars) are required.'
    );
    process.exitCode = 1;
    return;
  }

  const targetPath = resolveDbPath(process.env.DB_PATH);
  try {
    const db = initDatabase(targetPath);
    const { user, created, auditLog } = await provisionAdminUser(db, { email, password, name });
    console.log(
      `Admin ${created ? 'created' : 'promoted'}: id=${user.id} email=${user.email} role=${user.role} status=${user.account_status} auditLogId=${auditLog.id}`
    );
  } finally {
    closeDb();
  }
}

const isCliEntry =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCliEntry) {
  main().catch((error) => {
    console.error('Admin provisioning failed:', error.message || error);
    process.exitCode = 1;
  });
}
