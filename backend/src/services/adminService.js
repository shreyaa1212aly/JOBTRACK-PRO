import fs from 'node:fs';
import { withTransaction } from '../db/connection.js';
import { AppError } from '../middleware/errorHandler.js';
import { resolveSafeUploadPath } from '../utils/ownership.js';

const VALID_APP_STATUSES = [
  'Saved',
  'Applied',
  'Interviewing',
  'Offer',
  'Rejected',
  'Withdrawn',
];

const ADMIN_USER_SUMMARY_SELECT_SQL = `
  SELECT
    u.id,
    u.name,
    u.email,
    u.role,
    u.account_status,
    u.email_verified,
    u.email_verified_at,
    u.timezone,
    u.created_at,
    u.updated_at,
    (
      SELECT COUNT(*)
      FROM job_applications ja
      WHERE ja.user_id = u.id
    ) AS applications_count,
    (
      SELECT COUNT(*)
      FROM interviews i
      WHERE i.user_id = u.id
    ) AS interviews_count,
    (
      SELECT COUNT(*)
      FROM recruiter_contacts rc
      WHERE rc.user_id = u.id
    ) AS contacts_count,
    NULLIF(
      MAX(
        COALESCE((SELECT MAX(ja2.updated_at) FROM job_applications ja2 WHERE ja2.user_id = u.id), ''),
        COALESCE((SELECT MAX(i2.updated_at) FROM interviews i2 WHERE i2.user_id = u.id), ''),
        COALESCE((SELECT MAX(rc2.updated_at) FROM recruiter_contacts rc2 WHERE rc2.user_id = u.id), '')
      ),
      ''
    ) AS last_activity_at
  FROM users u
`;

function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function mapAdminUserRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    name: String(row.name),
    email: String(row.email),
    role: String(row.role || 'candidate'),
    account_status: String(row.account_status || 'active'),
    email_verified: Boolean(row.email_verified),
    email_verified_at: row.email_verified_at ?? null,
    timezone: String(row.timezone || 'Asia/Kolkata'),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    applicationsCount: Number(row.applications_count ?? 0),
    interviewsCount: Number(row.interviews_count ?? 0),
    contactsCount: Number(row.contacts_count ?? 0),
    lastActivityAt: row.last_activity_at ?? null,
  };
}

function mapAuditLogRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    admin_user_id:
      row.admin_user_id === null || row.admin_user_id === undefined
        ? null
        : Number(row.admin_user_id),
    admin_name: row.admin_name ?? null,
    admin_email: row.admin_email ?? null,
    target_user_id:
      row.target_user_id === null || row.target_user_id === undefined
        ? null
        : Number(row.target_user_id),
    target_email: String(row.target_email ?? ''),
    action: String(row.action),
    details: String(row.details ?? ''),
    created_at: String(row.created_at),
  };
}

function fetchTargetUser(db, userId) {
  const row = db
    .prepare(
      `SELECT id, name, email, role, account_status, timezone, created_at, updated_at
       FROM users
       WHERE id = ?`
    )
    .get(userId);

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'User account not found');
  }

  return { ...row };
}

function fetchAdminUserSummary(db, userId) {
  const row = db
    .prepare(`${ADMIN_USER_SUMMARY_SELECT_SQL} WHERE u.id = ?`)
    .get(userId);

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'User account not found');
  }
  return mapAdminUserRow(row);
}

function fetchAuditLogById(db, logId) {
  const row = db
    .prepare(
      `SELECT
         l.*,
         admin.name AS admin_name,
         admin.email AS admin_email
       FROM admin_audit_logs l
       LEFT JOIN users admin ON admin.id = l.admin_user_id
       WHERE l.id = ?`
    )
    .get(logId);

  return mapAuditLogRow(row);
}

function assertCanRestrictAdminTarget(db, adminUserId, targetUser) {
  if (Number(targetUser.id) === Number(adminUserId)) {
    throw new AppError(
      409,
      'CONFLICT',
      'Administrators cannot suspend, demote, or delete their own account'
    );
  }

  if (targetUser.role === 'admin' && targetUser.account_status === 'active') {
    const otherAdminsRow = db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM users
         WHERE role = 'admin' AND account_status = 'active' AND id != ?`
      )
      .get(targetUser.id);

    if (Number(otherAdminsRow?.count ?? 0) === 0) {
      throw new AppError(
        409,
        'CONFLICT',
        'Cannot suspend, demote, or delete the last active administrator'
      );
    }
  }
}

export function getPlatformStats(db) {
  const userCounts = db
    .prepare(
      `SELECT
         COUNT(*) AS total_users,
         COALESCE(SUM(CASE WHEN account_status = 'active' THEN 1 ELSE 0 END), 0) AS active_users,
         COALESCE(SUM(CASE WHEN account_status = 'suspended' THEN 1 ELSE 0 END), 0) AS suspended_users,
         COALESCE(SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END), 0) AS admin_users,
         COALESCE(SUM(CASE WHEN role = 'candidate' THEN 1 ELSE 0 END), 0) AS candidate_users
       FROM users`
    )
    .get();

  const appStatusRows = db
    .prepare(
      `SELECT status, COUNT(*) AS count
       FROM job_applications
       GROUP BY status`
    )
    .all();

  const applicationsByStatus = {};
  for (const status of VALID_APP_STATUSES) {
    applicationsByStatus[status] = 0;
  }

  let totalApplications = 0;
  for (const row of appStatusRows) {
    const count = Number(row.count ?? 0);
    if (Object.hasOwn(applicationsByStatus, row.status)) {
      applicationsByStatus[row.status] = count;
    }
    totalApplications += count;
  }

  const totalInterviews = Number(
    db.prepare('SELECT COUNT(*) AS count FROM interviews').get()?.count ?? 0
  );
  const totalDocuments = Number(
    db.prepare('SELECT COUNT(*) AS count FROM documents').get()?.count ?? 0
  );
  const totalContacts = Number(
    db.prepare('SELECT COUNT(*) AS count FROM recruiter_contacts').get()?.count ?? 0
  );
  const totalReminders = Number(
    db.prepare('SELECT COUNT(*) AS count FROM reminders').get()?.count ?? 0
  );

  return {
    stats: {
      totalUsers: Number(userCounts?.total_users ?? 0),
      activeUsers: Number(userCounts?.active_users ?? 0),
      suspendedUsers: Number(userCounts?.suspended_users ?? 0),
      adminUsers: Number(userCounts?.admin_users ?? 0),
      candidateUsers: Number(userCounts?.candidate_users ?? 0),
      totalApplications,
      applicationsByStatus,
      totalInterviews,
      totalDocuments,
      totalContacts,
      totalReminders,
    },
  };
}

export function listAdminUsers(db, query = {}) {
  const { search, role, account_status: accountStatus, page = 1, limit = 20 } = query;

  const conditions = [];
  const params = [];

  if (role) {
    conditions.push('u.role = ?');
    params.push(role);
  }

  if (accountStatus) {
    conditions.push('u.account_status = ?');
    params.push(accountStatus);
  }

  if (search && search.trim() !== '') {
    const pattern = `%${escapeLikePattern(search.trim())}%`;
    conditions.push("(u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\')");
    params.push(pattern, pattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (page - 1) * limit;

  const total = Number(
    db.prepare(`SELECT COUNT(*) AS total FROM users u ${whereClause}`).get(...params)?.total ?? 0
  );

  const rows = db
    .prepare(
      `${ADMIN_USER_SUMMARY_SELECT_SQL}
       ${whereClause}
       ORDER BY u.created_at DESC, u.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  return {
    users: rows.map(mapAdminUserRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
}

export function updateUserStatus(db, adminUserId, targetUserId, { account_status: nextStatus, reason = '' }) {
  return withTransaction(db, (txDb) => {
    const targetUser = fetchTargetUser(txDb, targetUserId);

    if (nextStatus === 'suspended') {
      assertCanRestrictAdminTarget(txDb, adminUserId, targetUser);
    }

    const nowIso = new Date().toISOString();
    txDb
      .prepare('UPDATE users SET account_status = ?, updated_at = ? WHERE id = ?')
      .run(nextStatus, nowIso, targetUserId);

    const action = nextStatus === 'suspended' ? 'SUSPEND_USER' : 'ACTIVATE_USER';
    const details =
      reason && reason.trim() !== ''
        ? reason.trim()
        : `Account status changed from ${targetUser.account_status} to ${nextStatus}`;

    const auditInsert = txDb
      .prepare(
        `INSERT INTO admin_audit_logs (
          admin_user_id, target_user_id, target_email, action, details, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(adminUserId, targetUserId, targetUser.email, action, details, nowIso);

    return {
      user: fetchAdminUserSummary(txDb, targetUserId),
      auditLog: fetchAuditLogById(txDb, Number(auditInsert.lastInsertRowid)),
    };
  });
}

export function updateUserRole(db, adminUserId, targetUserId, { role: nextRole, reason = '' }) {
  return withTransaction(db, (txDb) => {
    const targetUser = fetchTargetUser(txDb, targetUserId);

    if (nextRole === 'candidate') {
      assertCanRestrictAdminTarget(txDb, adminUserId, targetUser);
    }

    const nowIso = new Date().toISOString();
    txDb
      .prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?')
      .run(nextRole, nowIso, targetUserId);

    const action = nextRole === 'admin' ? 'PROMOTE_USER' : 'DEMOTE_USER';
    const details =
      reason && reason.trim() !== ''
        ? reason.trim()
        : `User role changed from ${targetUser.role} to ${nextRole}`;

    const auditInsert = txDb
      .prepare(
        `INSERT INTO admin_audit_logs (
          admin_user_id, target_user_id, target_email, action, details, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(adminUserId, targetUserId, targetUser.email, action, details, nowIso);

    return {
      user: fetchAdminUserSummary(txDb, targetUserId),
      auditLog: fetchAuditLogById(txDb, Number(auditInsert.lastInsertRowid)),
    };
  });
}

export function deleteUserAccount(db, adminUserId, targetUserId, uploadDir) {
  const { storedFilenames, auditLog } = withTransaction(db, (txDb) => {
    const targetUser = fetchTargetUser(txDb, targetUserId);
    assertCanRestrictAdminTarget(txDb, adminUserId, targetUser);

    const versionRows = txDb
      .prepare('SELECT stored_filename FROM document_versions WHERE user_id = ?')
      .all(targetUserId);

    const nowIso = new Date().toISOString();

    txDb.prepare('DELETE FROM users WHERE id = ?').run(targetUserId);

    const auditInsert = txDb
      .prepare(
        `INSERT INTO admin_audit_logs (
          admin_user_id, target_user_id, target_email, action, details, created_at
        ) VALUES (?, NULL, ?, 'DELETE_USER', ?, ?)`
      )
      .run(
        adminUserId,
        targetUser.email,
        `Deleted user account (${targetUser.role})`,
        nowIso
      );

    return {
      storedFilenames: versionRows.map((row) => String(row.stored_filename)),
      auditLog: fetchAuditLogById(txDb, Number(auditInsert.lastInsertRowid)),
    };
  });

  if (uploadDir) {
    for (const storedFilename of storedFilenames) {
      try {
        const targetPath = resolveSafeUploadPath(uploadDir, storedFilename);
        fs.unlinkSync(targetPath);
      } catch (err) {
        if (err?.code !== 'ENOENT') {
          // Ignore missing disk files during user account cleanup
        }
      }
    }
  }

  return {
    message: 'User account deleted',
    id: targetUserId,
    auditLog,
  };
}

export function listAuditLogs(db, query = {}) {
  const { action, page = 1, limit = 25 } = query;

  const conditions = [];
  const params = [];

  if (action) {
    conditions.push('l.action = ?');
    params.push(action);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (page - 1) * limit;

  const total = Number(
    db.prepare(`SELECT COUNT(*) AS total FROM admin_audit_logs l ${whereClause}`).get(...params)?.total ?? 0
  );

  const rows = db
    .prepare(
      `SELECT
         l.*,
         admin.name AS admin_name,
         admin.email AS admin_email
       FROM admin_audit_logs l
       LEFT JOIN users admin ON admin.id = l.admin_user_id
       ${whereClause}
       ORDER BY l.created_at DESC, l.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  return {
    logs: rows.map(mapAuditLogRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
}
