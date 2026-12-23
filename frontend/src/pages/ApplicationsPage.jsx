import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { applicationsApi, exportsApi } from '../api/client.js';
import { ApplicationBoard } from '../components/applications/ApplicationBoard.jsx';
import { ApplicationForm } from '../components/applications/ApplicationForm.jsx';
import { ApplicationTable } from '../components/applications/ApplicationTable.jsx';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/EmptyState.jsx';
import { Modal } from '../components/common/Modal.jsx';
import { APPLICATION_STATUSES, WORK_MODES } from '../components/common/StatusBadge.jsx';
import { useToast } from '../context/ToastContext.jsx';

export function ApplicationsPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [applications, setApplications] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [viewMode, setViewMode] = useState('table');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [workModeFilter, setWorkModeFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState('updated_at');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [exportingFormat, setExportingFormat] = useState(null);
  const [exportError, setExportError] = useState('');

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingApp, setEditingApp] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const [deletingApp, setDeletingApp] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setEditingApp(null);
      setSaveError(null);
      setFormModalOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await applicationsApi.list({
        search: debouncedSearch,
        status: statusFilter,
        work_mode: workModeFilter,
        sort_by: sortBy,
        sort_order: sortOrder,
        page: viewMode === 'board' ? 1 : page,
        limit: viewMode === 'board' ? 100 : 20,
      });
      setApplications(res.applications || []);
      setPagination(res.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err.message || 'Failed to load applications');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, workModeFilter, sortBy, sortOrder, page, viewMode]);

  useEffect(() => {
    fetchApplications();
  }, [fetchApplications]);

  const openCreateModal = () => {
    setEditingApp(null);
    setSaveError(null);
    setFormModalOpen(true);
  };

  const openEditModal = (app) => {
    setEditingApp(app);
    setSaveError(null);
    setFormModalOpen(true);
  };

  const handleSave = async (payload) => {
    setSaving(true);
    setSaveError(null);
    const isEditing = Boolean(editingApp);
    const toastId = toast.loading(isEditing ? 'Updating application...' : 'Adding application...');
    try {
      if (editingApp) {
        await applicationsApi.update(editingApp.id, payload);
      } else {
        await applicationsApi.create(payload);
      }
      setFormModalOpen(false);
      setEditingApp(null);
      toast.update(toastId, {
        type: 'success',
        message: isEditing ? 'Application updated' : 'Application added successfully',
      });
      await fetchApplications();
    } catch (err) {
      setSaveError(err);
      toast.update(toastId, {
        type: 'error',
        message: err?.message || 'Unable to save application',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id, nextStatus) => {
    setUpdatingId(id);
    setError('');
    const toastId = toast.loading('Updating application status...');
    try {
      await applicationsApi.updateStatus(id, { status: nextStatus });
      toast.update(toastId, {
        type: 'success',
        message: 'Application status updated',
        detail: `Moved to ${nextStatus}`,
      });
      await fetchApplications();
    } catch (err) {
      setError(err.message || 'Failed to update status');
      toast.update(toastId, {
        type: 'error',
        message: err?.message || 'Failed to update status',
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingApp) return;
    setDeleting(true);
    setError('');
    try {
      await applicationsApi.remove(deletingApp.id);
      setDeletingApp(null);
      toast.success('Application deleted');
      await fetchApplications();
    } catch (err) {
      setError(err.message || 'Failed to delete application');
      toast.error(err?.message || 'Failed to delete application');
    } finally {
      setDeleting(false);
    }
  };

  const handleSort = (column) => {
    if (sortBy === column) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(column);
      setSortOrder(column === 'company' || column === 'status' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setStatusFilter('');
    setWorkModeFilter('');
    setFromDate('');
    setToDate('');
    setSortBy('updated_at');
    setSortOrder('desc');
    setPage(1);
  };

  const handleExport = async (format) => {
    if (fromDate && toDate && fromDate > toDate) {
      setExportError('Start date must be on or before end date.');
      return;
    }
    setExportingFormat(format);
    setExportError('');
    const params = {
      status: statusFilter,
      search: debouncedSearch,
      from_date: fromDate,
      to_date: toDate,
    };
    try {
      if (format === 'csv') {
        await exportsApi.downloadApplicationsCsv(params);
      } else {
        await exportsApi.downloadApplicationsPdf(params);
      }
    } catch (err) {
      setExportError(err?.message || `Failed to export applications ${format.toUpperCase()}`);
    } finally {
      setExportingFormat(null);
    }
  };

  const hasFilters = Boolean(debouncedSearch || statusFilter || workModeFilter || fromDate || toDate);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Applications</h1>
          <p className="page-subtitle">
            Search, filter, and manage every role in your pipeline ({pagination.total} total)
          </p>
        </div>

        <div className="page-actions">
          <div className="export-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(exportingFormat)}
              onClick={() => handleExport('csv')}
            >
              {exportingFormat === 'csv' ? 'Exporting CSV...' : 'Export CSV'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(exportingFormat)}
              onClick={() => handleExport('pdf')}
            >
              {exportingFormat === 'pdf' ? 'Exporting PDF...' : 'Export PDF'}
            </button>
          </div>

          <div className="view-toggle" role="group" aria-label="View mode">
            <button
              type="button"
              className={`view-toggle-btn ${viewMode === 'table' ? 'active' : ''}`}
              onClick={() => setViewMode('table')}
            >
              Table
            </button>
            <button
              type="button"
              className={`view-toggle-btn ${viewMode === 'board' ? 'active' : ''}`}
              onClick={() => setViewMode('board')}
            >
              Board
            </button>
          </div>

          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            + Add Application
          </button>
        </div>
      </div>

      <div className="card mb-4">
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <div className="toolbar-group" style={{ flex: 1, minWidth: '240px' }}>
            <input
              type="search"
              className="input"
              aria-label="Search applications"
              placeholder="Search company, role, location, or notes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: '320px' }}
            />

            <select
              aria-label="Filter by status"
              className="select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              style={{ width: 'auto', minWidth: '150px' }}
            >
              <option value="">All Statuses</option>
              {APPLICATION_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by work mode"
              className="select"
              value={workModeFilter}
              onChange={(e) => {
                setWorkModeFilter(e.target.value);
                setPage(1);
              }}
              style={{ width: 'auto', minWidth: '140px' }}
            >
              <option value="">All Modes</option>
              {WORK_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
          </div>

          <div className="toolbar-group">
            <select
              aria-label="Sort applications by"
              className="select"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              style={{ width: 'auto' }}
            >
              <option value="updated_at">Sort: Recently Updated</option>
              <option value="applied_date">Sort: Applied Date</option>
              <option value="created_at">Sort: Created Date</option>
              <option value="company">Sort: Company</option>
              <option value="status">Sort: Status</option>
            </select>

            <select
              aria-label="Sort order"
              className="select"
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value);
                setPage(1);
              }}
              style={{ width: 'auto' }}
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>

            <div className="export-filter-dates">
              <label htmlFor="apps-from-date" className="label">
                From
              </label>
              <input
                id="apps-from-date"
                type="date"
                className="input"
                aria-label="Export from date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
              <label htmlFor="apps-to-date" className="label">
                To
              </label>
              <input
                id="apps-to-date"
                type="date"
                className="input"
                aria-label="Export to date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>

            {hasFilters ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
                Clear Filters
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <ErrorBanner message={error || exportError} onRetry={fetchApplications} />

      {loading ? (
        <div className="card">
          <LoadingState label="Loading applications..." />
        </div>
      ) : applications.length === 0 ? (
        <div className="card">
          <EmptyState
            title={hasFilters ? 'No matching applications' : 'No job applications yet'}
            description={
              hasFilters
                ? 'Try clearing or adjusting your search query and status filters.'
                : 'Start building your pipeline by adding your first saved or submitted job application.'
            }
            action={
              hasFilters ? (
                <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                  Reset Filters
                </button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  + Add Application
                </button>
              )
            }
          />
        </div>
      ) : viewMode === 'board' ? (
        <ApplicationBoard
          applications={applications}
          onStatusChange={handleStatusChange}
          onEdit={openEditModal}
          updatingId={updatingId}
        />
      ) : (
        <>
          <ApplicationTable
            applications={applications}
            onEdit={openEditModal}
            onDelete={(app) => setDeletingApp(app)}
            onStatusChange={handleStatusChange}
            updatingId={updatingId}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSort={handleSort}
          />

          {pagination.totalPages > 1 ? (
            <div className="pagination">
              <span>
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}

      <Modal
        isOpen={formModalOpen}
        onClose={() => !saving && setFormModalOpen(false)}
        title={editingApp ? `Edit ${editingApp.company}` : 'Add Job Application'}
      >
        <ApplicationForm
          initialValues={editingApp}
          onSubmit={handleSave}
          onCancel={() => setFormModalOpen(false)}
          submitLabel={editingApp ? 'Save Changes' : 'Create Application'}
          isSubmitting={saving}
          serverError={saveError}
        />
      </Modal>

      <Modal
        isOpen={Boolean(deletingApp)}
        onClose={() => !deleting && setDeletingApp(null)}
        title="Delete Application"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDeletingApp(null)}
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
              {deleting ? 'Deleting...' : 'Delete Application'}
            </button>
          </>
        }
      >
        <p className="text-sm text-secondary">
          Are you sure you want to delete{' '}
          <strong className="text-primary">{deletingApp?.role_title}</strong> at{' '}
          <strong className="text-primary">{deletingApp?.company}</strong>? This action removes the
          application and its status history permanently.
        </p>
      </Modal>
    </div>
  );
}
