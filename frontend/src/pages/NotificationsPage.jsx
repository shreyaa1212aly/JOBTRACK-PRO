import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  applicationsApi,
  extractFieldErrors,
  notificationsApi,
  remindersApi,
} from '../api/client.js';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/EmptyState.jsx';
import { Modal } from '../components/common/Modal.jsx';
import { emitNotificationsChanged } from '../components/notifications/NotificationBell.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const REMINDER_STATUSES = ['pending', 'triggered', 'completed', 'cancelled'];
const REMINDER_TYPES = ['follow_up', 'interview', 'thank_you', 'custom'];

const REMINDER_TYPE_LABELS = {
  follow_up: 'Follow-up',
  interview: 'Interview',
  thank_you: 'Thank-you',
  custom: 'Custom',
  system: 'System',
};

const REMINDER_STATUS_LABELS = {
  pending: 'Pending',
  triggered: 'Triggered',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

function formatInUserTimeZone(iso, timeZone) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: timeZone || 'Asia/Kolkata',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function NotificationsPage() {
  const { user } = useAuth();
  const userTimeZone = user?.timezone || 'Asia/Kolkata';

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loadingNotifications, setLoadingNotifications] = useState(true);
  const [notifError, setNotifError] = useState('');
  const [markingId, setMarkingId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);

  const [reminders, setReminders] = useState([]);
  const [applications, setApplications] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [loadingReminders, setLoadingReminders] = useState(true);
  const [reminderError, setReminderError] = useState('');
  const [busyReminderId, setBusyReminderId] = useState(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [formValues, setFormValues] = useState({
    title: '',
    message: '',
    reminder_type: 'custom',
    due_date: '',
    due_time: '09:00',
    application_id: '',
  });
  const [formErrors, setFormErrors] = useState({});
  const [createErrorMsg, setCreateErrorMsg] = useState('');
  const [creating, setCreating] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoadingNotifications(true);
    setNotifError('');
    try {
      const res = await notificationsApi.list({
        unread_only: unreadOnly ? 'true' : 'false',
        limit: 50,
      });
      setNotifications(res.notifications || []);
      setUnreadCount(Number(res.unreadCount || 0));
    } catch (err) {
      setNotifError(err?.message || 'Failed to load notifications');
    } finally {
      setLoadingNotifications(false);
    }
  }, [unreadOnly]);

  const loadReminders = useCallback(async () => {
    setLoadingReminders(true);
    setReminderError('');
    try {
      const [remRes, appsRes] = await Promise.all([
        remindersApi.list({
          status: statusFilter,
          reminder_type: typeFilter,
        }),
        applicationsApi.list({ limit: 100, sort_by: 'updated_at', sort_order: 'desc' }),
      ]);
      setReminders(remRes.reminders || []);
      setApplications(appsRes.applications || []);
    } catch (err) {
      setReminderError(err?.message || 'Failed to load reminders');
    } finally {
      setLoadingReminders(false);
    }
  }, [statusFilter, typeFilter]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    loadReminders();
  }, [loadReminders]);

  const handleMarkRead = async (id) => {
    setMarkingId(id);
    setNotifError('');
    try {
      const res = await notificationsApi.markRead(id);
      if (unreadOnly) {
        setNotifications((prev) => prev.filter((item) => item.id !== id));
      } else {
        setNotifications((prev) =>
          prev.map((item) => (item.id === id ? res.notification || { ...item, is_read: true } : item))
        );
      }
      setUnreadCount(typeof res?.unreadCount === 'number' ? res.unreadCount : Math.max(0, unreadCount - 1));
      emitNotificationsChanged();
    } catch (err) {
      setNotifError(err?.message || 'Failed to mark notification as read');
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    setNotifError('');
    try {
      await notificationsApi.markAllRead();
      if (unreadOnly) {
        setNotifications([]);
      } else {
        setNotifications((prev) => prev.map((item) => ({ ...item, is_read: true })));
      }
      setUnreadCount(0);
      emitNotificationsChanged();
    } catch (err) {
      setNotifError(err?.message || 'Failed to mark all notifications as read');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleUpdateReminderStatus = async (id, status) => {
    setBusyReminderId(id);
    setReminderError('');
    try {
      await remindersApi.update(id, { status });
      await loadReminders();
    } catch (err) {
      setReminderError(err?.message || 'Failed to update reminder');
    } finally {
      setBusyReminderId(null);
    }
  };

  const handleDeleteReminder = async (id) => {
    setBusyReminderId(id);
    setReminderError('');
    try {
      await remindersApi.remove(id);
      await loadReminders();
    } catch (err) {
      setReminderError(err?.message || 'Failed to delete reminder');
    } finally {
      setBusyReminderId(null);
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    const errors = {};
    const title = formValues.title.trim();
    if (!title) {
      errors.title = 'Reminder title is required';
    } else if (title.length > 200) {
      errors.title = 'Title must be 200 characters or fewer';
    }
    if (!formValues.due_date || !/^\d{4}-\d{2}-\d{2}$/.test(formValues.due_date)) {
      errors.due_date = 'Please choose a valid YYYY-MM-DD date';
    }
    if (!formValues.due_time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(formValues.due_time)) {
      errors.due_time = 'Please enter a valid 24-hour HH:MM time';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setCreating(true);
    setFormErrors({});
    setCreateErrorMsg('');

    try {
      const payload = {
        title,
        message: formValues.message.trim(),
        reminder_type: formValues.reminder_type,
        due_date: formValues.due_date,
        due_time: formValues.due_time,
      };
      if (formValues.application_id) {
        payload.application_id = Number(formValues.application_id);
      }

      await remindersApi.create(payload);
      setCreateOpen(false);
      setFormValues({
        title: '',
        message: '',
        reminder_type: 'custom',
        due_date: '',
        due_time: '09:00',
        application_id: '',
      });
      await loadReminders();
    } catch (err) {
      const mapped = extractFieldErrors(err);
      if (Object.keys(mapped).length > 0) {
        setFormErrors(mapped);
      }
      setCreateErrorMsg(err?.message || 'Unable to create reminder');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Notifications &amp; Reminders</h1>
          <p className="page-subtitle">
            Automated follow-ups, interview alerts, and custom reminders in{' '}
            <span className="mono">{userTimeZone}</span>.
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setFormErrors({});
              setCreateErrorMsg('');
              setCreateOpen(true);
            }}
          >
            + New Reminder
          </button>
        </div>
      </div>

      <div className="notifications-layout">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                In-App Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
              </h2>
              <p className="card-subtitle">Triggered alerts delivered to your workspace</p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="view-toggle" role="group" aria-label="Notification filter">
                <button
                  type="button"
                  className={`view-toggle-btn ${!unreadOnly ? 'active' : ''}`}
                  onClick={() => setUnreadOnly(false)}
                >
                  All
                </button>
                <button
                  type="button"
                  className={`view-toggle-btn ${unreadOnly ? 'active' : ''}`}
                  onClick={() => setUnreadOnly(true)}
                >
                  Unread
                </button>
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={unreadCount === 0 || markingAll}
                onClick={handleMarkAllRead}
              >
                {markingAll ? 'Marking...' : 'Mark all read'}
              </button>
            </div>
          </div>

          <ErrorBanner message={notifError} onRetry={loadNotifications} />

          {loadingNotifications ? (
            <LoadingState label="Loading notifications..." />
          ) : notifications.length === 0 ? (
            <EmptyState
              title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
              description="When follow-up, interview, or custom reminders become due, they will appear here."
            />
          ) : (
            <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
              {notifications.map((item) => (
                <article
                  key={item.id}
                  className={`notification-item ${!item.is_read ? 'notification-item-unread' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="notification-item-title">{item.title}</span>
                      <span className="badge badge-saved">
                        {REMINDER_TYPE_LABELS[item.type] || item.type}
                      </span>
                    </div>

                    {!item.is_read ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={markingId === item.id}
                        onClick={() => handleMarkRead(item.id)}
                      >
                        {markingId === item.id ? 'Saving...' : 'Mark read'}
                      </button>
                    ) : (
                      <span className="text-xs text-muted">Read</span>
                    )}
                  </div>

                  {item.message ? <p className="text-sm text-secondary">{item.message}</p> : null}

                  <div className="notification-item-meta">
                    <span>{formatInUserTimeZone(item.created_at, userTimeZone)}</span>
                    <div className="flex items-center gap-3">
                      {item.interview_id ? (
                        <Link to={`/interviews?interview=${item.interview_id}`}>
                          Open Interview →
                        </Link>
                      ) : null}
                      {item.application_id ? (
                        <Link to={`/applications/${item.application_id}`}>
                          Open Application →
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Reminders ({reminders.length})</h2>
              <p className="card-subtitle">Automated pipeline follow-ups and custom reminders</p>
            </div>
          </div>

          <div className="toolbar">
            <div className="toolbar-group">
              <select
                aria-label="Filter reminders by status"
                className="select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{ width: 'auto' }}
              >
                <option value="">All Statuses</option>
                {REMINDER_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {REMINDER_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter reminders by type"
                className="select"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                style={{ width: 'auto' }}
              >
                <option value="">All Types</option>
                {REMINDER_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {REMINDER_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <ErrorBanner message={reminderError} onRetry={loadReminders} />

          {loadingReminders ? (
            <LoadingState label="Loading reminders..." />
          ) : reminders.length === 0 ? (
            <EmptyState
              title="No reminders found"
              description="Create a custom reminder or add Applied/Interviewing roles to schedule automatic reminders."
              action={
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setCreateOpen(true)}
                >
                  + Create Custom Reminder
                </button>
              }
            />
          ) : (
            <div className="reminder-list">
              {reminders.map((rem) => (
                <article key={rem.id} className="reminder-card">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-primary">{rem.title}</span>
                      <span className={`badge reminder-status-${rem.status}`}>
                        {REMINDER_STATUS_LABELS[rem.status] || rem.status}
                      </span>
                      <span className="badge badge-saved">
                        {REMINDER_TYPE_LABELS[rem.reminder_type] || rem.reminder_type}
                      </span>
                    </div>

                    <span
                      className={`email-status-pill email-status-${rem.email_status}`}
                      title={rem.email_error || `Email delivery: ${rem.email_status}`}
                    >
                      email: {rem.email_status}
                    </span>
                  </div>

                  {rem.company ? (
                    <div className="text-xs text-secondary">
                      Linked to{' '}
                      <Link to={`/applications/${rem.application_id}`}>
                        {rem.company} — {rem.role_title}
                      </Link>
                    </div>
                  ) : null}

                  {rem.message ? <p className="text-xs text-secondary">{rem.message}</p> : null}

                  {rem.email_status === 'failed' && rem.email_error ? (
                    <p className="text-xs text-danger">Email error: {rem.email_error}</p>
                  ) : null}

                  <div className="flex items-center justify-between flex-wrap gap-2 mt-1">
                    <span className="mono text-xs text-muted">
                      Due: {formatInUserTimeZone(rem.due_at, userTimeZone)}
                    </span>

                    <div className="flex items-center gap-2">
                      {rem.status === 'pending' || rem.status === 'triggered' ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busyReminderId === rem.id}
                          onClick={() => handleUpdateReminderStatus(rem.id, 'completed')}
                        >
                          Complete
                        </button>
                      ) : null}
                      {rem.status === 'pending' ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={busyReminderId === rem.id}
                          onClick={() => handleUpdateReminderStatus(rem.id, 'cancelled')}
                        >
                          Cancel
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm text-danger"
                        disabled={busyReminderId === rem.id}
                        onClick={() => handleDeleteReminder(rem.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      <Modal
        isOpen={createOpen}
        onClose={() => !creating && setCreateOpen(false)}
        title="Create Custom Reminder"
      >
        <form className="form-stack" onSubmit={handleCreateSubmit} noValidate>
          {createErrorMsg ? (
            <div className="alert alert-error" role="alert">
              {createErrorMsg}
            </div>
          ) : null}

          <div className="form-group">
            <label htmlFor="reminder-title" className="label">
              Reminder Title *
            </label>
            <input
              id="reminder-title"
              type="text"
              className="input"
              value={formValues.title}
              onChange={(e) => setFormValues((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="e.g. Follow up with hiring manager"
              required
            />
            {formErrors.title ? <span className="form-error">{formErrors.title}</span> : null}
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="reminder-type" className="label">
                Type
              </label>
              <select
                id="reminder-type"
                className="select"
                value={formValues.reminder_type}
                onChange={(e) =>
                  setFormValues((prev) => ({ ...prev, reminder_type: e.target.value }))
                }
              >
                {REMINDER_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {REMINDER_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="reminder-app" className="label">
                Linked Application (Optional)
              </label>
              <select
                id="reminder-app"
                className="select"
                value={formValues.application_id}
                onChange={(e) =>
                  setFormValues((prev) => ({ ...prev, application_id: e.target.value }))
                }
              >
                <option value="">None</option>
                {applications.map((app) => (
                  <option key={app.id} value={String(app.id)}>
                    {app.company} — {app.role_title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="reminder-due-date" className="label">
                Due Date ({userTimeZone}) *
              </label>
              <input
                id="reminder-due-date"
                type="date"
                className="input"
                value={formValues.due_date}
                onChange={(e) =>
                  setFormValues((prev) => ({ ...prev, due_date: e.target.value }))
                }
                required
              />
              {formErrors.due_date ? (
                <span className="form-error">{formErrors.due_date}</span>
              ) : null}
            </div>

            <div className="form-group">
              <label htmlFor="reminder-due-time" className="label">
                Due Time *
              </label>
              <input
                id="reminder-due-time"
                type="time"
                className="input"
                value={formValues.due_time}
                onChange={(e) =>
                  setFormValues((prev) => ({ ...prev, due_time: e.target.value }))
                }
                required
              />
              {formErrors.due_time ? (
                <span className="form-error">{formErrors.due_time}</span>
              ) : null}
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="reminder-message" className="label">
              Notes / Message
            </label>
            <textarea
              id="reminder-message"
              className="textarea"
              value={formValues.message}
              onChange={(e) => setFormValues((prev) => ({ ...prev, message: e.target.value }))}
              placeholder="Details or action items for this reminder..."
            />
          </div>

          <div className="flex justify-end gap-3 mt-2">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setCreateOpen(false)}
              disabled={creating}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? 'Creating...' : 'Create Reminder'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
