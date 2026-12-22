import cron from 'node-cron';
import { env } from '../config/env.js';
import { withTransaction } from '../db/connection.js';
import { sendReminderEmail } from './emailService.js';
import { createNotificationIdempotent } from './notificationService.js';

let scheduledTask = null;
let cycleRunning = false;

function buildEmailBody(item) {
  const lines = [
    `Hi ${item.user_name || 'there'},`,
    '',
    item.title,
  ];
  if (item.message) {
    lines.push('', item.message);
  }
  lines.push(
    '',
    `Scheduled for: ${item.due_at} (${item.user_timezone})`,
    '',
    '— Job Track Pro'
  );
  return lines.join('\n');
}

/**
 * Processes all pending reminders due on or before `now` using an atomic
 * transactional claim + idempotent notification creation, then delivers
 * candidate-only emails outside the database transaction.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ now?: Date | string, sendEmailFn?: Function }} [options]
 */
export async function runDueRemindersCycle(
  db,
  { now = new Date(), sendEmailFn = sendReminderEmail } = {}
) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowIso = nowDate.toISOString();

  const dueRows = db
    .prepare(
      `SELECT
         r.id,
         r.user_id,
         r.application_id,
         r.interview_id,
         r.reminder_type,
         r.title,
         r.message,
         r.due_at,
         r.dedupe_key,
         u.email AS user_email,
         u.name AS user_name,
         u.timezone AS user_timezone
       FROM reminders r
       INNER JOIN users u ON u.id = r.user_id
       WHERE r.status = 'pending'
         AND r.due_at <= ?
       ORDER BY r.due_at ASC, r.id ASC`
    )
    .all(nowIso);

  if (dueRows.length === 0) {
    return {
      processedCount: 0,
      triggeredIds: [],
      notificationsCreated: 0,
    };
  }

  const claimed = [];
  let notificationsCreated = 0;

  withTransaction(db, (txDb) => {
    const claimStmt = txDb.prepare(
      `UPDATE reminders
       SET status = 'triggered',
           triggered_at = ?,
           updated_at = ?
       WHERE id = ? AND status = 'pending'`
    );

    for (const row of dueRows) {
      const claimResult = claimStmt.run(nowIso, nowIso, row.id);
      if (claimResult.changes !== 1) {
        continue;
      }

      const notifDedupeKey = `reminder:${row.id}:${row.dedupe_key || row.id}`;
      const notifResult = createNotificationIdempotent(txDb, {
        userId: Number(row.user_id),
        reminderId: Number(row.id),
        applicationId:
          row.application_id === null || row.application_id === undefined
            ? null
            : Number(row.application_id),
        interviewId:
          row.interview_id === null || row.interview_id === undefined
            ? null
            : Number(row.interview_id),
        type: String(row.reminder_type),
        title: String(row.title),
        message: String(row.message ?? ''),
        dedupeKey: notifDedupeKey,
        createdAt: nowIso,
      });

      if (notifResult.created) {
        notificationsCreated += 1;
      }

      claimed.push({
        id: Number(row.id),
        user_email: String(row.user_email),
        user_name: String(row.user_name ?? ''),
        user_timezone: String(row.user_timezone ?? 'Asia/Kolkata'),
        reminder_type: String(row.reminder_type),
        title: String(row.title),
        message: String(row.message ?? ''),
        due_at: String(row.due_at),
      });
    }
  });

  const updateEmailStmt = db.prepare(
    `UPDATE reminders
     SET email_status = ?,
         email_error = ?,
         updated_at = ?
     WHERE id = ?`
  );

  for (const item of claimed) {
    let emailResult;
    try {
      emailResult = await sendEmailFn({
        to: item.user_email,
        subject: `[Job Track Pro] ${item.title}`,
        text: buildEmailBody(item),
      });
    } catch (err) {
      emailResult = {
        status: 'failed',
        messageId: null,
        error: err?.message ? String(err.message) : 'Email delivery failed',
      };
    }

    const emailStatus = emailResult?.status || 'failed';
    const emailError = String(emailResult?.error || '').slice(0, 1000);
    updateEmailStmt.run(emailStatus, emailError, new Date().toISOString(), item.id);
  }

  return {
    processedCount: claimed.length,
    triggeredIds: claimed.map((item) => item.id),
    notificationsCreated,
  };
}

export function startReminderScheduler(db) {
  if (!env.reminderSchedulerEnabled) {
    return null;
  }

  if (scheduledTask) {
    return scheduledTask;
  }

  const schedule = cron.validate(env.reminderCronSchedule)
    ? env.reminderCronSchedule
    : '*/1 * * * *';

  if (schedule !== env.reminderCronSchedule) {
    console.warn(
      `[scheduler] Invalid REMINDER_CRON_SCHEDULE "${env.reminderCronSchedule}"; falling back to "*/1 * * * *"`
    );
  }

  scheduledTask = cron.schedule(schedule, async () => {
    if (cycleRunning) {
      return;
    }
    cycleRunning = true;
    try {
      await runDueRemindersCycle(db);
    } catch (err) {
      console.error('[scheduler] Reminder cycle failed:', err);
    } finally {
      cycleRunning = false;
    }
  });

  return scheduledTask;
}

export function stopReminderScheduler() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}
