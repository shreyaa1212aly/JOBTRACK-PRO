import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { notificationsApi } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';

export const NOTIFICATIONS_CHANGED_EVENT = 'jobtrack:notifications-changed';

export function emitNotificationsChanged() {
  try {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_CHANGED_EVENT));
  } catch {
    // Ignore in environments without CustomEvent
  }
}

function formatDateTimeInZone(iso, timeZone) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: timeZone || 'Asia/Kolkata',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function NotificationBell() {
  const { user } = useAuth();
  const wrapperRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const res = await notificationsApi.unreadCount();
      setUnreadCount(Number(res?.unreadCount || 0));
    } catch {
      // Keep bell silent on background count checks (and safe for legacy mocks)
    }
  }, []);

  const fetchRecentNotifications = useCallback(async () => {
    setLoadingList(true);
    setError('');
    try {
      const res = await notificationsApi.list({ limit: 10 });
      setNotifications(Array.isArray(res?.notifications) ? res.notifications : []);
      setUnreadCount(Number(res?.unreadCount || 0));
    } catch (err) {
      if (err?.status === 404) {
        setNotifications([]);
        setUnreadCount(0);
      } else {
        setError(err?.message || 'Unable to load notifications');
      }
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    fetchUnreadCount();
    const intervalId = setInterval(fetchUnreadCount, 60000);
    const onChanged = () => {
      fetchUnreadCount();
      if (open) {
        fetchRecentNotifications();
      }
    };
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
    };
  }, [fetchUnreadCount, fetchRecentNotifications, open]);

  useEffect(() => {
    if (!open) return undefined;

    const handleClickOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleToggle = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      fetchRecentNotifications();
    }
  };

  const handleMarkRead = async (id) => {
    setBusyId(id);
    try {
      const res = await notificationsApi.markRead(id);
      setNotifications((prev) =>
        prev.map((item) => (item.id === id ? res.notification || { ...item, is_read: true } : item))
      );
      if (typeof res?.unreadCount === 'number') {
        setUnreadCount(res.unreadCount);
      } else {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      emitNotificationsChanged();
    } catch (err) {
      setError(err?.message || 'Failed to mark notification read');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await notificationsApi.markAllRead();
      setNotifications((prev) => prev.map((item) => ({ ...item, is_read: true })));
      setUnreadCount(0);
      emitNotificationsChanged();
    } catch (err) {
      setError(err?.message || 'Failed to mark all notifications read');
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="notification-bell-wrapper" ref={wrapperRef}>
      <button
        type="button"
        className="notification-bell-btn"
        onClick={handleToggle}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <span aria-hidden="true">🔔</span>
        {unreadCount > 0 ? (
          <span className="notification-count-badge" aria-hidden="true">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="notification-dropdown" role="dialog" aria-label="Recent notifications">
          <div className="notification-dropdown-header">
            <span className="font-semibold text-sm">
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={unreadCount === 0 || markingAll}
              onClick={handleMarkAllRead}
            >
              {markingAll ? 'Marking...' : 'Mark all read'}
            </button>
          </div>

          <div className="notification-dropdown-list">
            {loadingList ? (
              <div className="empty-state" style={{ padding: 'var(--space-6)' }}>
                <div className="spinner" aria-hidden="true" />
                <span className="text-xs text-muted">Loading notifications...</span>
              </div>
            ) : error ? (
              <div className="p-4" style={{ padding: 'var(--space-4)' }}>
                <div className="alert alert-error">{error}</div>
              </div>
            ) : notifications.length === 0 ? (
              <div className="empty-state" style={{ padding: 'var(--space-6)' }}>
                <p className="empty-state-title">You&apos;re all caught up</p>
                <p className="empty-state-description">
                  Triggered follow-ups, interview alerts, and thank-you reminders will appear here.
                </p>
              </div>
            ) : (
              notifications.map((item) => (
                <div
                  key={item.id}
                  className={`notification-item ${!item.is_read ? 'notification-item-unread' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="notification-item-title">{item.title}</span>
                    {!item.is_read ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ height: '24px', padding: '0 8px' }}
                        disabled={busyId === item.id}
                        onClick={() => handleMarkRead(item.id)}
                      >
                        Mark read
                      </button>
                    ) : null}
                  </div>
                  {item.message ? (
                    <p className="text-xs text-secondary">{item.message}</p>
                  ) : null}
                  <div className="notification-item-meta">
                    <span>{formatDateTimeInZone(item.created_at, user?.timezone)}</span>
                    {item.interview_id ? (
                      <Link
                        to={`/interviews?interview=${item.interview_id}`}
                        onClick={() => setOpen(false)}
                      >
                        View Interview
                      </Link>
                    ) : item.application_id ? (
                      <Link
                        to={`/applications/${item.application_id}`}
                        onClick={() => setOpen(false)}
                      >
                        View Application
                      </Link>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="notification-dropdown-footer">
            <Link
              to="/notifications"
              className="text-xs font-semibold"
              onClick={() => setOpen(false)}
            >
              View all notifications &amp; reminders →
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
