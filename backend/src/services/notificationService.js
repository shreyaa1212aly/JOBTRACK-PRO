import { AppError } from '../middleware/errorHandler.js';

function mapNotificationRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    reminder_id:
      row.reminder_id === null || row.reminder_id === undefined
        ? null
        : Number(row.reminder_id),
    application_id:
      row.application_id === null || row.application_id === undefined
        ? null
        : Number(row.application_id),
    interview_id:
      row.interview_id === null || row.interview_id === undefined
        ? null
        : Number(row.interview_id),
    type: String(row.type),
    title: String(row.title),
    message: String(row.message ?? ''),
    dedupe_key: row.dedupe_key ?? null,
    is_read: Boolean(row.is_read),
    read_at: row.read_at ?? null,
    created_at: String(row.created_at),
  };
}

export function getUnreadCount(db, userId) {
  const row = db
    .prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(userId);
  return Number(row?.count ?? 0);
}

export function createNotificationIdempotent(
  db,
  {
    userId,
    reminderId = null,
    applicationId = null,
    interviewId = null,
    type,
    title,
    message = '',
    dedupeKey = null,
    createdAt = new Date().toISOString(),
  }
) {
  const result = db
    .prepare(
      `INSERT OR IGNORE INTO notifications (
        user_id, reminder_id, application_id, interview_id,
        type, title, message, dedupe_key, is_read, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .run(
      userId,
      reminderId ?? null,
      applicationId ?? null,
      interviewId ?? null,
      type,
      title,
      message ?? '',
      dedupeKey ?? null,
      createdAt
    );

  if (result.changes === 0) {
    return {
      created: false,
      notification: null,
    };
  }

  const row = db
    .prepare('SELECT * FROM notifications WHERE id = ? AND user_id = ?')
    .get(Number(result.lastInsertRowid), userId);

  return {
    created: true,
    notification: mapNotificationRow(row),
  };
}

export function listNotifications(
  db,
  userId,
  { unreadOnly = false, unread_only: unreadOnlySnake = false, limit = 30 } = {}
) {
  const conditions = ['user_id = ?'];
  const params = [userId];

  if (unreadOnly || unreadOnlySnake) {
    conditions.push('is_read = 0');
  }

  const rows = db
    .prepare(
      `SELECT *
       FROM notifications
       WHERE ${conditions.join(' AND ')}
       ORDER BY created_at DESC, id DESC
       LIMIT ?`
    )
    .all(...params, limit);

  return {
    notifications: rows.map(mapNotificationRow),
    unreadCount: getUnreadCount(db, userId),
  };
}

export function markNotificationRead(db, userId, notificationId) {
  const existing = db
    .prepare('SELECT * FROM notifications WHERE id = ? AND user_id = ?')
    .get(notificationId, userId);

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Notification not found');
  }

  if (!existing.is_read) {
    const nowIso = new Date().toISOString();
    db.prepare(
      'UPDATE notifications SET is_read = 1, read_at = ? WHERE id = ? AND user_id = ?'
    ).run(nowIso, notificationId, userId);
  }

  const updated = db
    .prepare('SELECT * FROM notifications WHERE id = ? AND user_id = ?')
    .get(notificationId, userId);

  return {
    notification: mapNotificationRow(updated),
    unreadCount: getUnreadCount(db, userId),
  };
}

export function markAllNotificationsRead(db, userId) {
  const nowIso = new Date().toISOString();
  const result = db
    .prepare(
      'UPDATE notifications SET is_read = 1, read_at = ? WHERE user_id = ? AND is_read = 0'
    )
    .run(nowIso, userId);

  return {
    updatedCount: Number(result.changes ?? 0),
    unreadCount: 0,
  };
}
