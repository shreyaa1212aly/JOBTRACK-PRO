import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { applicationsApi, exportsApi, interviewsApi } from '../api/client.js';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/EmptyState.jsx';
import { Modal } from '../components/common/Modal.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { InterviewCalendar } from '../components/interviews/InterviewCalendar.jsx';
import {
  INTERVIEW_STATUSES,
  INTERVIEW_STATUS_LABELS,
  INTERVIEW_TYPES,
  INTERVIEW_TYPE_LABELS,
  InterviewForm,
} from '../components/interviews/InterviewForm.jsx';

function isHttpUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

export function InterviewsPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [interviews, setInterviews] = useState([]);
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [calendarView, setCalendarView] = useState('month');
  const [anchorDate, setAnchorDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [exportingFormat, setExportingFormat] = useState(null);
  const [exportError, setExportError] = useState('');

  const [selectedInterview, setSelectedInterview] = useState(null);
  const [togglingChecklist, setTogglingChecklist] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingInterview, setEditingInterview] = useState(null);
  const [initialAppId, setInitialAppId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const [deletingInterview, setDeletingInterview] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [search]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [interviewsRes, appsRes] = await Promise.all([
        interviewsApi.list({
          search: debouncedSearch,
          status: statusFilter,
          interview_type: typeFilter,
          from_date: fromDate,
          to_date: toDate,
        }),
        applicationsApi.list({ limit: 100, sort_by: 'updated_at', sort_order: 'desc' }),
      ]);
      const list = interviewsRes.interviews || [];
      setInterviews(list);
      setApplications(appsRes.applications || []);

      setSelectedInterview((prev) => {
        if (!prev) return null;
        return list.find((item) => item.id === prev.id) || null;
      });
    } catch (err) {
      setError(err.message || 'Failed to load interviews');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, typeFilter, fromDate, toDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const newParam = searchParams.get('new');
    const appIdParam = searchParams.get('application_id');
    const interviewIdParam = searchParams.get('interview');

    if (newParam === '1') {
      setEditingInterview(null);
      setInitialAppId(appIdParam ? Number(appIdParam) : null);
      setSaveError(null);
      setFormOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      next.delete('application_id');
      setSearchParams(next, { replace: true });
    } else if (interviewIdParam && interviews.length > 0) {
      const match = interviews.find((item) => String(item.id) === String(interviewIdParam));
      if (match) {
        setSelectedInterview(match);
        setAnchorDate(match.scheduled_date);
      }
      const next = new URLSearchParams(searchParams);
      next.delete('interview');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, interviews]);

  const openCreateModal = () => {
    setEditingInterview(null);
    setInitialAppId(null);
    setSaveError(null);
    setFormOpen(true);
  };

  const openEditModal = (interview) => {
    setSelectedInterview(null);
    setEditingInterview(interview);
    setInitialAppId(null);
    setSaveError(null);
    setFormOpen(true);
  };

  const handleSave = async (payload) => {
    setSaving(true);
    setSaveError(null);
    const isEditing = Boolean(editingInterview);
    const toastId = toast.loading(isEditing ? 'Updating interview...' : 'Scheduling interview...');
    try {
      if (editingInterview) {
        await interviewsApi.update(editingInterview.id, payload);
      } else {
        await interviewsApi.create(payload);
      }
      setFormOpen(false);
      setEditingInterview(null);
      if (payload.scheduled_date) {
        setAnchorDate(payload.scheduled_date);
      }
      toast.update(toastId, {
        type: 'success',
        message: isEditing ? 'Interview updated' : 'Interview scheduled',
      });
      await loadData();
    } catch (err) {
      setSaveError(err);
      toast.update(toastId, {
        type: 'error',
        message: err?.message || 'Unable to save interview',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleChecklistItem = async (interview, itemId) => {
    const updatedChecklist = (interview.prep_checklist || []).map((item) =>
      item.id === itemId ? { ...item, done: !item.done } : item
    );
    setTogglingChecklist(true);
    setError('');
    try {
      const res = await interviewsApi.update(interview.id, {
        prep_checklist: updatedChecklist,
      });
      const updated = res.interview;
      setSelectedInterview(updated);
      setInterviews((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    } catch (err) {
      setError(err.message || 'Failed to update prep checklist');
    } finally {
      setTogglingChecklist(false);
    }
  };

  const handleQuickStatusChange = async (interview, nextStatus) => {
    setUpdatingStatus(true);
    setError('');
    try {
      const res = await interviewsApi.update(interview.id, { status: nextStatus });
      const updated = res.interview;
      setSelectedInterview(updated);
      setInterviews((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      toast.success('Interview status updated');
    } catch (err) {
      setError(err.message || 'Failed to update interview status');
      toast.error(err?.message || 'Failed to update interview status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingInterview) return;
    setDeleting(true);
    setError('');
    try {
      await interviewsApi.remove(deletingInterview.id);
      setDeletingInterview(null);
      setSelectedInterview(null);
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to delete interview');
    } finally {
      setDeleting(false);
    }
  };

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setStatusFilter('');
    setTypeFilter('');
    setFromDate('');
    setToDate('');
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
      interview_type: typeFilter,
      search: debouncedSearch,
      from_date: fromDate,
      to_date: toDate,
    };
    try {
      if (format === 'csv') {
        await exportsApi.downloadInterviewsCsv(params);
      } else {
        await exportsApi.downloadInterviewsPdf(params);
      }
    } catch (err) {
      setExportError(err?.message || `Failed to export interviews ${format.toUpperCase()}`);
    } finally {
      setExportingFormat(null);
    }
  };

  const hasFilters = Boolean(debouncedSearch || statusFilter || typeFilter || fromDate || toDate);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Interviews</h1>
          <p className="page-subtitle">
            Schedule rounds, manage prep checklists, and review interview feedback ({interviews.length}{' '}
            total)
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

          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreateModal}
          >
            + Schedule Interview
          </button>
        </div>
      </div>

      <div className="card mb-4">
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <div className="toolbar-group" style={{ flex: 1, minWidth: '240px' }}>
            <input
              type="search"
              className="input"
              aria-label="Search interviews"
              placeholder="Search company, role, interviewer, notes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: '320px' }}
            />

            <select
              aria-label="Filter interviews by status"
              className="select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ width: 'auto', minWidth: '150px' }}
            >
              <option value="">All Statuses</option>
              {INTERVIEW_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {INTERVIEW_STATUS_LABELS[status]}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter interviews by type"
              className="select"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              style={{ width: 'auto', minWidth: '150px' }}
            >
              <option value="">All Types</option>
              {INTERVIEW_TYPES.map((type) => (
                <option key={type} value={type}>
                  {INTERVIEW_TYPE_LABELS[type]}
                </option>
              ))}
            </select>

            <div className="export-filter-dates">
              <label htmlFor="interviews-from-date" className="label">
                From
              </label>
              <input
                id="interviews-from-date"
                type="date"
                className="input"
                aria-label="Interviews from date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
              <label htmlFor="interviews-to-date" className="label">
                To
              </label>
              <input
                id="interviews-to-date"
                type="date"
                className="input"
                aria-label="Interviews to date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
          </div>

          {hasFilters ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
              Clear Filters
            </button>
          ) : null}
        </div>
      </div>

      <ErrorBanner message={error || exportError} onRetry={loadData} />

      {loading ? (
        <div className="card">
          <LoadingState label="Loading interviews..." />
        </div>
      ) : (
        <InterviewCalendar
          interviews={interviews}
          view={calendarView}
          anchorDate={anchorDate}
          onViewChange={setCalendarView}
          onAnchorDateChange={setAnchorDate}
          onSelectInterview={(interview) => setSelectedInterview(interview)}
        />
      )}

      <Modal
        isOpen={Boolean(selectedInterview)}
        onClose={() => setSelectedInterview(null)}
        title={
          selectedInterview
            ? `${selectedInterview.company} — ${
                INTERVIEW_TYPE_LABELS[selectedInterview.interview_type] ||
                selectedInterview.interview_type
              }`
            : 'Interview Details'
        }
        footer={
          selectedInterview ? (
            <>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setDeletingInterview(selectedInterview)}
              >
                Delete
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => openEditModal(selectedInterview)}
              >
                Edit Interview
              </button>
            </>
          ) : null
        }
      >
        {selectedInterview ? (
          <div className="form-stack">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <Link
                  to={`/applications/${selectedInterview.application_id}`}
                  className="font-semibold text-base"
                >
                  {selectedInterview.role_title}
                </Link>
                <div className="text-xs text-secondary">{selectedInterview.company}</div>
              </div>

              <div className="flex items-center gap-2">
                <span className={`badge badge-${selectedInterview.status}`}>
                  {INTERVIEW_STATUS_LABELS[selectedInterview.status] || selectedInterview.status}
                </span>
                <select
                  aria-label="Update interview status"
                  className="select"
                  style={{ height: '30px', width: 'auto', fontSize: 'var(--text-xs)' }}
                  value={selectedInterview.status}
                  disabled={updatingStatus}
                  onChange={(e) => handleQuickStatusChange(selectedInterview, e.target.value)}
                >
                  {INTERVIEW_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {INTERVIEW_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row">
              <div>
                <div className="label">Date &amp; Time</div>
                <div className="mono text-sm mt-1">
                  {selectedInterview.scheduled_date} at {selectedInterview.scheduled_time} (
                  {selectedInterview.duration_minutes} min)
                </div>
              </div>

              <div>
                <div className="label">Interviewer</div>
                <div className="text-sm mt-1">
                  {selectedInterview.interviewer_name || 'Not specified'}
                </div>
              </div>
            </div>

            <div>
              <div className="label">Location / Meeting Link</div>
              <div className="text-sm mt-1">
                {selectedInterview.location_or_link ? (
                  isHttpUrl(selectedInterview.location_or_link) ? (
                    <a
                      href={selectedInterview.location_or_link}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {selectedInterview.location_or_link}
                    </a>
                  ) : (
                    selectedInterview.location_or_link
                  )
                ) : (
                  'Not specified'
                )}
              </div>
            </div>

            <div>
              <div className="label mb-2">Prep Checklist</div>
              {selectedInterview.prep_checklist?.length > 0 ? (
                <ul className="checklist-list">
                  {selectedInterview.prep_checklist.map((item) => (
                    <li
                      key={item.id}
                      className={`checklist-item ${item.done ? 'checklist-item-done' : ''}`}
                    >
                      <label>
                        <input
                          type="checkbox"
                          checked={Boolean(item.done)}
                          disabled={togglingChecklist}
                          onChange={() =>
                            handleToggleChecklistItem(selectedInterview, item.id)
                          }
                        />
                        <span>{item.label}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted">
                  No prep checklist items yet. Click Edit Interview to add items.
                </p>
              )}
            </div>

            {selectedInterview.questions ? (
              <div>
                <div className="label">Questions to Ask / Topics</div>
                <p className="text-sm text-secondary mt-1" style={{ whiteSpace: 'pre-wrap' }}>
                  {selectedInterview.questions}
                </p>
              </div>
            ) : null}

            {selectedInterview.feedback ? (
              <div>
                <div className="label">Feedback &amp; Reflection</div>
                <p className="text-sm text-secondary mt-1" style={{ whiteSpace: 'pre-wrap' }}>
                  {selectedInterview.feedback}
                </p>
              </div>
            ) : null}

            {selectedInterview.notes ? (
              <div>
                <div className="label">Notes</div>
                <p className="text-sm text-secondary mt-1" style={{ whiteSpace: 'pre-wrap' }}>
                  {selectedInterview.notes}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={editingInterview ? 'Edit Interview' : 'Schedule Interview'}
      >
        {applications.length === 0 && !editingInterview ? (
          <EmptyState
            title="Add an application first"
            description="Every interview links to a job application in your pipeline."
            action={
              <Link to="/applications?new=1" className="btn btn-primary">
                + Add Application
              </Link>
            }
          />
        ) : (
          <InterviewForm
            applications={applications}
            initialValues={editingInterview}
            initialApplicationId={initialAppId}
            onSubmit={handleSave}
            onCancel={() => setFormOpen(false)}
            submitLabel={editingInterview ? 'Save Changes' : 'Schedule Interview'}
            submitting={saving}
            serverError={saveError}
          />
        )}
      </Modal>

      <Modal
        isOpen={Boolean(deletingInterview)}
        onClose={() => !deleting && setDeletingInterview(null)}
        title="Delete Interview"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDeletingInterview(null)}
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
              {deleting ? 'Deleting...' : 'Delete Interview'}
            </button>
          </>
        }
      >
        <p className="text-sm text-secondary">
          Delete the{' '}
          <strong className="text-primary">
            {INTERVIEW_TYPE_LABELS[deletingInterview?.interview_type] ||
              deletingInterview?.interview_type}
          </strong>{' '}
          interview with <strong className="text-primary">{deletingInterview?.company}</strong> on{' '}
          <span className="mono">{deletingInterview?.scheduled_date}</span>?
        </p>
      </Modal>
    </div>
  );
}
