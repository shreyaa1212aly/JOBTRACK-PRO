import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api/client.js';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/EmptyState.jsx';
import { Modal } from '../components/common/Modal.jsx';
import { APPLICATION_STATUSES, StatusBadge } from '../components/common/StatusBadge.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const AUDIT_ACTIONS = [
  'PROVISION_ADMIN',
  'ACTIVATE_USER',
  'SUSPEND_USER',
  'PROMOTE_USER',
  'DEMOTE_USER',
  'DELETE_USER',
];

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export function AdminPage() {
  const { user: currentUser } = useAuth();

  const [stats, setStats] = useState(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [statsError, setStatsError] = useState('');

  const [users, setUsers] = useState([]);
  const [usersPagination, setUsersPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [usersPage, setUsersPage] = useState(1);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [usersError, setUsersError] = useState('');

  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [busyUserId, setBusyUserId] = useState(null);
  const [deletingUser, setDeletingUser] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [logs, setLogs] = useState([]);
  const [logsPagination, setLogsPagination] = useState({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1,
  });
  const [actionFilter, setActionFilter] = useState('');
  const [logsPage, setLogsPage] = useState(1);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [logsError, setLogsError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setUsersPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [search]);

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    setStatsError('');
    try {
      const res = await adminApi.stats();
      setStats(res.stats || null);
    } catch (err) {
      setStatsError(err?.message || 'Failed to load platform statistics');
    } finally {
      setLoadingStats(false);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    setUsersError('');
    try {
      const res = await adminApi.users({
        search: debouncedSearch,
        role: roleFilter,
        account_status: statusFilter,
        page: usersPage,
        limit: 20,
      });
      setUsers(res.users || []);
      setUsersPagination(
        res.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 }
      );
    } catch (err) {
      setUsersError(err?.message || 'Failed to load users');
    } finally {
      setLoadingUsers(false);
    }
  }, [debouncedSearch, roleFilter, statusFilter, usersPage]);

  const loadAuditLogs = useCallback(async () => {
    setLoadingLogs(true);
    setLogsError('');
    try {
      const res = await adminApi.auditLogs({
        action: actionFilter,
        page: logsPage,
        limit: 25,
      });
      setLogs(res.logs || []);
      setLogsPagination(
        res.pagination || { page: 1, limit: 25, total: 0, totalPages: 1 }
      );
    } catch (err) {
      setLogsError(err?.message || 'Failed to load administrative audit logs');
    } finally {
      setLoadingLogs(false);
    }
  }, [actionFilter, logsPage]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  const refreshAll = async () => {
    await Promise.all([loadStats(), loadUsers(), loadAuditLogs()]);
  };

  const handleToggleStatus = async (targetUser) => {
    const nextStatus = targetUser.account_status === 'active' ? 'suspended' : 'active';
    setBusyUserId(targetUser.id);
    setActionError('');
    setActionSuccess('');
    try {
      await adminApi.updateUserStatus(targetUser.id, { account_status: nextStatus });
      setActionSuccess(
        `Updated ${targetUser.email} account status to ${nextStatus}.`
      );
      await refreshAll();
    } catch (err) {
      setActionError(err?.message || 'Failed to update account status');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleRole = async (targetUser) => {
    const nextRole = targetUser.role === 'admin' ? 'candidate' : 'admin';
    setBusyUserId(targetUser.id);
    setActionError('');
    setActionSuccess('');
    try {
      await adminApi.updateUserRole(targetUser.id, { role: nextRole });
      setActionSuccess(`Updated ${targetUser.email} role to ${nextRole}.`);
      await refreshAll();
    } catch (err) {
      setActionError(err?.message || 'Failed to update user role');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingUser) return;
    setDeleting(true);
    setActionError('');
    setActionSuccess('');
    try {
      await adminApi.deleteUser(deletingUser.id);
      setActionSuccess(`Deleted user account ${deletingUser.email}.`);
      setDeletingUser(null);
      await refreshAll();
    } catch (err) {
      setActionError(err?.message || 'Failed to delete user account');
    } finally {
      setDeleting(false);
    }
  };

  const clearUserFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setRoleFilter('');
    setStatusFilter('');
    setUsersPage(1);
  };

  const hasUserFilters = Boolean(debouncedSearch || roleFilter || statusFilter);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Admin Dashboard</h1>
          <p className="page-subtitle">
            Platform oversight, user access control, and administrative audit history.
          </p>
        </div>
      </div>

      <ErrorBanner message={statsError} onRetry={loadStats} />

      {loadingStats ? (
        <div className="card mb-6">
          <LoadingState label="Loading platform statistics..." />
        </div>
      ) : stats ? (
        <>
          <div className="admin-stats-grid" role="region" aria-label="Platform overview metrics">
            <div className="kpi-card">
              <span className="kpi-label">Total Users</span>
              <span className="kpi-value">{stats.totalUsers}</span>
              <span className="kpi-meta">
                {stats.activeUsers} active · {stats.suspendedUsers} suspended
              </span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">Roles</span>
              <span className="kpi-value">
                {stats.adminUsers} / {stats.candidateUsers}
              </span>
              <span className="kpi-meta">Admins / Candidates</span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">Applications</span>
              <span className="kpi-value">{stats.totalApplications}</span>
              <span className="kpi-meta">Across all users</span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">Interviews</span>
              <span className="kpi-value">{stats.totalInterviews}</span>
              <span className="kpi-meta">Scheduled &amp; completed</span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">Documents</span>
              <span className="kpi-value">{stats.totalDocuments}</span>
              <span className="kpi-meta">Resumes &amp; cover letters</span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">Recruiter Contacts</span>
              <span className="kpi-value">{stats.totalContacts}</span>
              <span className="kpi-meta">{stats.totalReminders} total reminders</span>
            </div>
          </div>

          <section className="card mb-6">
            <div className="card-header">
              <div>
                <h2 className="card-title">Applications by Stage</h2>
                <p className="card-subtitle">Aggregate pipeline breakdown across all users</p>
              </div>
            </div>
            <div className="doc-chip-list">
              {APPLICATION_STATUSES.map((status) => (
                <div key={status} className="doc-chip">
                  <StatusBadge status={status} />
                  <strong className="mono">{stats.applicationsByStatus?.[status] ?? 0}</strong>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : null}

      <section className="card mb-6">
        <div className="card-header">
          <div>
            <h2 className="card-title">User Management ({usersPagination.total})</h2>
            <p className="card-subtitle">
              Manage user roles, account access status, and account lifecycle
            </p>
          </div>
        </div>

        <div className="toolbar">
          <div className="toolbar-group" style={{ flex: 1, minWidth: '240px' }}>
            <input
              type="search"
              className="input"
              aria-label="Search users"
              placeholder="Search by name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: '300px' }}
            />

            <select
              aria-label="Filter users by role"
              className="select"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setUsersPage(1);
              }}
              style={{ width: 'auto', minWidth: '140px' }}
            >
              <option value="">All Roles</option>
              <option value="candidate">Candidate</option>
              <option value="admin">Admin</option>
            </select>

            <select
              aria-label="Filter users by account status"
              className="select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setUsersPage(1);
              }}
              style={{ width: 'auto', minWidth: '150px' }}
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>

          {hasUserFilters ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={clearUserFilters}>
              Clear Filters
            </button>
          ) : null}
        </div>

        <ErrorBanner message={usersError || actionError} onRetry={loadUsers} />
        {actionSuccess ? (
          <div className="alert alert-success mb-4" role="status">
            {actionSuccess}
          </div>
        ) : null}

        {loadingUsers ? (
          <LoadingState label="Loading users..." />
        ) : users.length === 0 ? (
          <EmptyState
            title="No matching users"
            description="Adjust your search or role/status filters."
            action={
              hasUserFilters ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={clearUserFilters}>
                  Reset Filters
                </button>
              ) : null
            }
          />
        ) : (
          <>
            <div className="table-wrapper" style={{ boxShadow: 'none' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th className="hide-mobile">Activity</th>
                    <th className="hide-mobile">Last Activity</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const isSelf = currentUser?.id === u.id;
                    const rowBusy = busyUserId === u.id;

                    return (
                      <tr key={u.id}>
                        <td>
                          <div className="flex flex-col">
                            <span className="font-semibold">
                              {u.name} {isSelf ? <span className="text-xs text-muted">(You)</span> : null}
                            </span>
                            <span className="mono text-xs text-secondary">{u.email}</span>
                          </div>
                        </td>

                        <td>
                          <span className={`badge badge-role-${u.role}`}>{u.role}</span>
                        </td>

                        <td>
                          <span className={`badge badge-account-${u.account_status}`}>
                            {u.account_status}
                          </span>
                        </td>

                        <td className="mono text-xs hide-mobile">
                          {u.applicationsCount ?? 0} apps · {u.interviewsCount ?? 0} int ·{' '}
                          {u.contactsCount ?? 0} contacts
                        </td>

                        <td className="mono text-xs text-muted hide-mobile">
                          {formatDateTime(u.lastActivityAt || u.updated_at)}
                        </td>

                        <td>
                          <div className="admin-actions-cell justify-end">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={isSelf || rowBusy}
                              onClick={() => handleToggleRole(u)}
                              title={isSelf ? 'Cannot change your own role' : undefined}
                            >
                              {u.role === 'admin' ? 'Demote' : 'Promote'}
                            </button>

                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={isSelf || rowBusy}
                              onClick={() => handleToggleStatus(u)}
                              title={isSelf ? 'Cannot suspend your own account' : undefined}
                            >
                              {u.account_status === 'active' ? 'Suspend' : 'Activate'}
                            </button>

                            <button
                              type="button"
                              className="btn btn-ghost btn-sm text-danger"
                              disabled={isSelf || rowBusy}
                              onClick={() => setDeletingUser(u)}
                              title={isSelf ? 'Cannot delete your own account' : undefined}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {usersPagination.totalPages > 1 ? (
              <div className="pagination">
                <span>
                  Page {usersPagination.page} of {usersPagination.totalPages} ({usersPagination.total}{' '}
                  total)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={usersPagination.page <= 1}
                    onClick={() => setUsersPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={usersPagination.page >= usersPagination.totalPages}
                    onClick={() => setUsersPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Administrative Audit History ({logsPagination.total})</h2>
            <p className="card-subtitle">
              Immutable log of provisioning, role changes, suspensions, and deletions
            </p>
          </div>

          <select
            aria-label="Filter audit logs by action"
            className="select"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setLogsPage(1);
            }}
            style={{ width: 'auto' }}
          >
            <option value="">All Actions</option>
            {AUDIT_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
        </div>

        <ErrorBanner message={logsError} onRetry={loadAuditLogs} />

        {loadingLogs ? (
          <LoadingState label="Loading audit history..." />
        ) : logs.length === 0 ? (
          <EmptyState
            title="No audit events found"
            description="Administrative actions and CLI provisioning events will appear here."
          />
        ) : (
          <>
            <div className="table-wrapper" style={{ boxShadow: 'none' }}>
              <table className="table audit-log-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Action</th>
                    <th>Admin</th>
                    <th>Target</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="mono text-xs">{formatDateTime(log.created_at)}</td>
                      <td>
                        <span className="badge badge-saved mono">{log.action}</span>
                      </td>
                      <td className="mono text-xs">{log.admin_email || 'CLI / System'}</td>
                      <td className="mono text-xs">{log.target_email || '—'}</td>
                      <td className="text-xs text-secondary">{log.details || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {logsPagination.totalPages > 1 ? (
              <div className="pagination">
                <span>
                  Page {logsPagination.page} of {logsPagination.totalPages} ({logsPagination.total}{' '}
                  events)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={logsPagination.page <= 1}
                    onClick={() => setLogsPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={logsPagination.page >= logsPagination.totalPages}
                    onClick={() => setLogsPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>

      <Modal
        isOpen={Boolean(deletingUser)}
        onClose={() => !deleting && setDeletingUser(null)}
        title="Delete User Account"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDeletingUser(null)}
              disabled={deleting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleConfirmDelete}
              disabled={deleting}
            >
              {deleting ? 'Deleting...' : 'Delete Account'}
            </button>
          </>
        }
      >
        <p className="text-sm text-secondary">
          Permanently delete <strong className="text-primary">{deletingUser?.name}</strong> (
          <span className="mono">{deletingUser?.email}</span>)? All of their applications,
          interviews, documents, contacts, and reminders will be deleted and audited.
        </p>
      </Modal>
    </div>
  );
}
