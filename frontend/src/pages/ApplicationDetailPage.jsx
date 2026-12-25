import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { applicationsApi, contactsApi, documentsApi, interviewsApi } from '../api/client.js';
import { ApplicationForm } from '../components/applications/ApplicationForm.jsx';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/EmptyState.jsx';
import { Modal } from '../components/common/Modal.jsx';
import { APPLICATION_STATUSES, StatusBadge } from '../components/common/StatusBadge.jsx';
import { CONTACT_STATUS_LABELS } from '../components/contacts/ContactForm.jsx';
import {
  INTERVIEW_STATUS_LABELS,
  INTERVIEW_TYPE_LABELS,
  InterviewForm,
} from '../components/interviews/InterviewForm.jsx';

function isHttpUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

function formatSalary(min, max) {
  if (min == null && max == null) return 'Not specified';
  const fmt = (n) => `$${Number(n).toLocaleString()}`;
  if (min != null && max != null) return `${fmt(min)} – ${fmt(max)}`;
  if (min != null) return `${fmt(min)}+`;
  return `Up to ${fmt(max)}`;
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export function ApplicationDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [application, setApplication] = useState(null);
  const [history, setHistory] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [interviewsError, setInterviewsError] = useState('');
  const [linkedDocuments, setLinkedDocuments] = useState([]);
  const [availableDocuments, setAvailableDocuments] = useState([]);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [docsError, setDocsError] = useState('');
  const [attachingDoc, setAttachingDoc] = useState(false);
  const [busyDocId, setBusyDocId] = useState(null);
  const [linkedContacts, setLinkedContacts] = useState([]);
  const [availableContacts, setAvailableContacts] = useState([]);
  const [selectedContactId, setSelectedContactId] = useState('');
  const [contactsError, setContactsError] = useState('');
  const [attachingContact, setAttachingContact] = useState(false);
  const [busyContactId, setBusyContactId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [nextStatus, setNextStatus] = useState('Saved');
  const [statusNote, setStatusNote] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusSuccess, setStatusSuccess] = useState('');

  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [interviewFormOpen, setInterviewFormOpen] = useState(false);
  const [editingInterview, setEditingInterview] = useState(null);
  const [savingInterview, setSavingInterview] = useState(false);
  const [interviewSaveError, setInterviewSaveError] = useState(null);
  const [deletingInterview, setDeletingInterview] = useState(null);
  const [deletingInterviewBusy, setDeletingInterviewBusy] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    setInterviewsError('');
    setDocsError('');
    setContactsError('');
    try {
      const res = await applicationsApi.get(id);
      setApplication(res.application);
      setHistory(res.history || []);
      setLinkedDocuments(Array.isArray(res.documents) ? res.documents : []);
      setLinkedContacts(Array.isArray(res.contacts) ? res.contacts : []);
      setNextStatus(res.application?.status || 'Saved');

      try {
        const interviewsRes = await interviewsApi.list({ application_id: id });
        setInterviews(interviewsRes.interviews || []);
      } catch (intErr) {
        setInterviews([]);
        if (intErr?.status !== 404) {
          setInterviewsError(intErr?.message || 'Unable to load interviews');
        }
      }

      try {
        const docsRes = await documentsApi.list();
        setAvailableDocuments(Array.isArray(docsRes?.documents) ? docsRes.documents : []);
      } catch {
        setAvailableDocuments([]);
      }

      try {
        const contactsRes = await contactsApi.list();
        setAvailableContacts(Array.isArray(contactsRes?.contacts) ? contactsRes.contacts : []);
      } catch {
        setAvailableContacts([]);
      }
    } catch (err) {
      setError(err.message || 'Unable to load application details');
      setApplication(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleStatusUpdate = async (e) => {
    e.preventDefault();
    if (!application) return;
    setUpdatingStatus(true);
    setStatusSuccess('');
    setError('');
    try {
      await applicationsApi.updateStatus(application.id, {
        status: nextStatus,
        note: statusNote.trim(),
      });
      setStatusNote('');
      setStatusSuccess(`Status updated to ${nextStatus}`);
      await loadDetail();
    } catch (err) {
      setError(err.message || 'Failed to update status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleEditSave = async (payload) => {
    if (!application) return;
    setSaving(true);
    setSaveError(null);
    try {
      await applicationsApi.update(application.id, payload);
      setEditOpen(false);
      await loadDetail();
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!application) return;
    setDeleting(true);
    setError('');
    try {
      await applicationsApi.remove(application.id);
      navigate('/applications', { replace: true });
    } catch (err) {
      setError(err.message || 'Failed to delete application');
      setDeleting(false);
    }
  };

  const handleSaveInterview = async (payload) => {
    setSavingInterview(true);
    setInterviewSaveError(null);
    try {
      if (editingInterview) {
        await interviewsApi.update(editingInterview.id, payload);
      } else {
        await interviewsApi.create(payload);
      }
      setInterviewFormOpen(false);
      setEditingInterview(null);
      await loadDetail();
    } catch (err) {
      setInterviewSaveError(err);
    } finally {
      setSavingInterview(false);
    }
  };

  const handleToggleChecklistItem = async (interview, itemId) => {
    const nextChecklist = (interview.prep_checklist || []).map((item) =>
      item.id === itemId ? { ...item, done: !item.done } : item
    );
    setInterviewsError('');
    try {
      const res = await interviewsApi.update(interview.id, { prep_checklist: nextChecklist });
      const updated = res.interview;
      setInterviews((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    } catch (err) {
      setInterviewsError(err.message || 'Failed to update prep checklist');
    }
  };

  const handleDeleteInterview = async () => {
    if (!deletingInterview) return;
    setDeletingInterviewBusy(true);
    setInterviewsError('');
    try {
      await interviewsApi.remove(deletingInterview.id);
      setDeletingInterview(null);
      await loadDetail();
    } catch (err) {
      setInterviewsError(err.message || 'Failed to delete interview');
    } finally {
      setDeletingInterviewBusy(false);
    }
  };

  const handleAttachDocument = async (e) => {
    e.preventDefault();
    if (!application || !selectedDocId) return;
    setAttachingDoc(true);
    setDocsError('');
    try {
      const res = await applicationsApi.attachDocument(application.id, Number(selectedDocId));
      setLinkedDocuments(Array.isArray(res?.documents) ? res.documents : []);
      setSelectedDocId('');
    } catch (err) {
      setDocsError(err?.message || 'Failed to attach document');
    } finally {
      setAttachingDoc(false);
    }
  };

  const handleDetachDocument = async (documentId) => {
    if (!application) return;
    setBusyDocId(documentId);
    setDocsError('');
    try {
      const res = await applicationsApi.detachDocument(application.id, documentId);
      setLinkedDocuments(Array.isArray(res?.documents) ? res.documents : []);
    } catch (err) {
      setDocsError(err?.message || 'Failed to remove document');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDownloadDocument = async (docId) => {
    setBusyDocId(docId);
    setDocsError('');
    try {
      const { blob, filename } = await documentsApi.downloadBlob(docId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setDocsError(err?.message || 'Failed to download document');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleAttachContact = async (e) => {
    e.preventDefault();
    if (!application || !selectedContactId) return;
    setAttachingContact(true);
    setContactsError('');
    try {
      const res = await applicationsApi.attachContact(application.id, Number(selectedContactId));
      setLinkedContacts(Array.isArray(res?.contacts) ? res.contacts : []);
      setSelectedContactId('');
    } catch (err) {
      setContactsError(err?.message || 'Failed to attach recruiter contact');
    } finally {
      setAttachingContact(false);
    }
  };

  const handleDetachContact = async (contactId) => {
    if (!application) return;
    setBusyContactId(contactId);
    setContactsError('');
    try {
      const res = await applicationsApi.detachContact(application.id, contactId);
      setLinkedContacts(Array.isArray(res?.contacts) ? res.contacts : []);
    } catch (err) {
      setContactsError(err?.message || 'Failed to remove recruiter contact');
    } finally {
      setBusyContactId(null);
    }
  };

  if (loading) {
    return (
      <div className="card">
        <LoadingState label="Loading application details..." />
      </div>
    );
  }

  if (!application) {
    return (
      <div className="card">
        <ErrorBanner message={error || 'Application not found'} />
        <Link to="/applications" className="btn btn-secondary">
          ← Back to Applications
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4">
        <Link to="/applications" className="btn btn-ghost btn-sm">
          ← Back to Applications
        </Link>
      </div>

      <div className="page-header">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="page-title">{application.role_title}</h1>
            <StatusBadge status={application.status} />
          </div>
          <p className="page-subtitle">
            {application.company} · {application.work_mode}
            {application.location ? ` · ${application.location}` : ''}
          </p>
        </div>

        <div className="page-actions">
          <Link to={`/copilot?applicationId=${application.id}`} className="btn btn-primary btn-sm">
            Ask Copilot
          </Link>
          <Link
            to={`/resume-matcher?applicationId=${application.id}`}
            className="btn btn-secondary btn-sm"
          >
            Match Resume
          </Link>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setSaveError(null);
              setEditOpen(true);
            }}
          >
            Edit Application
          </button>
          <button type="button" className="btn btn-danger" onClick={() => setDeleteOpen(true)}>
            Delete
          </button>
        </div>
      </div>

      <ErrorBanner message={error} onRetry={loadDetail} />

      <div className="grid-2">
        <div className="flex flex-col gap-5">
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Role Overview</h2>
            </div>
            <div className="card-body">
              <div className="form-row">
                <div>
                  <div className="label">Applied Date</div>
                  <div className="mono text-sm mt-1">
                    {application.applied_date || 'Not submitted yet'}
                  </div>
                </div>
                <div>
                  <div className="label">Compensation Range</div>
                  <div className="mono text-sm mt-1">
                    {formatSalary(application.salary_min, application.salary_max)}
                  </div>
                </div>
              </div>

              <div className="form-row">
                <div>
                  <div className="label">Source</div>
                  <div className="text-sm mt-1">{application.source || 'Not specified'}</div>
                </div>
                <div>
                  <div className="label">Job Posting</div>
                  <div className="text-sm mt-1 truncate">
                    {application.job_url ? (
                      <a href={application.job_url} target="_blank" rel="noreferrer">
                        {application.job_url}
                      </a>
                    ) : (
                      'No URL saved'
                    )}
                  </div>
                </div>
              </div>

              <div>
                <div className="label">Notes</div>
                <p
                  className="text-sm text-secondary mt-1"
                  style={{ whiteSpace: 'pre-wrap' }}
                >
                  {application.notes || 'No notes recorded yet.'}
                </p>
              </div>

              <div className="form-row text-xs text-muted">
                <div>Created: {formatDateTime(application.created_at)}</div>
                <div>Updated: {formatDateTime(application.updated_at)}</div>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Update Status</h2>
            </div>

            <form className="form-stack" onSubmit={handleStatusUpdate}>
              {statusSuccess ? (
                <div className="alert alert-success" role="status">
                  {statusSuccess}
                </div>
              ) : null}

              <div className="form-group">
                <label htmlFor="detail-status" className="label">
                  New Status
                </label>
                <select
                  id="detail-status"
                  className="select"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value)}
                >
                  {APPLICATION_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="detail-status-note" className="label">
                  Transition Note
                </label>
                <input
                  id="detail-status-note"
                  type="text"
                  className="input"
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="e.g. Scheduled 45-min system design interview"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={updatingStatus || nextStatus === application.status}
                >
                  {updatingStatus ? 'Updating...' : 'Record Status Change'}
                </button>
              </div>
            </form>
          </section>
        </div>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Status History</h2>
              <p className="card-subtitle">Chronological progression for this application</p>
            </div>
          </div>

          {history.length === 0 ? (
            <p className="text-sm text-muted">No status transitions recorded yet.</p>
          ) : (
            <div className="timeline">
              {history.map((entry) => (
                <div key={entry.id} className="timeline-item">
                  <span className="timeline-dot" aria-hidden="true" />
                  <div className="timeline-content flex items-center gap-2 flex-wrap">
                    {entry.from_status ? (
                      <>
                        <StatusBadge status={entry.from_status} />
                        <span className="text-muted">→</span>
                      </>
                    ) : null}
                    <StatusBadge status={entry.to_status} />
                  </div>
                  {entry.note ? (
                    <p className="text-sm text-secondary mt-1">{entry.note}</p>
                  ) : null}
                  <span className="timeline-meta">{formatDateTime(entry.changed_at)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="card mt-6">
        <div className="card-header">
          <div>
            <h2 className="card-title">Linked Documents</h2>
            <p className="card-subtitle">
              Resumes and cover letters attached to this application
            </p>
          </div>
          <Link to="/documents" className="btn btn-ghost btn-sm">
            Manage Library →
          </Link>
        </div>

        <ErrorBanner message={docsError} onRetry={loadDetail} />

        {(() => {
          const linkedIds = new Set(linkedDocuments.map((d) => Number(d.id)));
          const unlinkedDocs = availableDocuments.filter((d) => !linkedIds.has(Number(d.id)));

          return (
            <>
              {unlinkedDocs.length > 0 ? (
                <form className="flex items-center gap-2 flex-wrap mb-4" onSubmit={handleAttachDocument}>
                  <select
                    aria-label="Select document to attach"
                    className="select"
                    style={{ maxWidth: '340px' }}
                    value={selectedDocId}
                    onChange={(e) => setSelectedDocId(e.target.value)}
                  >
                    <option value="">Choose a resume or cover letter...</option>
                    {unlinkedDocs.map((doc) => (
                      <option key={doc.id} value={String(doc.id)}>
                        {doc.name} ({doc.document_type === 'resume' ? 'Resume' : 'Cover Letter'}, v
                        {doc.current_version})
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="btn btn-secondary btn-sm"
                    disabled={!selectedDocId || attachingDoc}
                  >
                    {attachingDoc ? 'Attaching...' : 'Attach Document'}
                  </button>
                </form>
              ) : null}

              {linkedDocuments.length === 0 ? (
                <EmptyState
                  title="No documents linked yet"
                  description={
                    availableDocuments.length > 0
                      ? 'Select a resume or cover letter above to associate it with this role.'
                      : 'Upload resumes or cover letters in Documents to link them here.'
                  }
                  action={
                    availableDocuments.length === 0 ? (
                      <Link to="/documents" className="btn btn-secondary btn-sm">
                        Go to Documents
                      </Link>
                    ) : null
                  }
                />
              ) : (
                <div className="doc-chip-list">
                  {linkedDocuments.map((doc) => (
                    <div key={doc.id} className="doc-chip">
                      <span
                        className={`document-type-badge ${
                          doc.document_type === 'resume'
                            ? 'document-type-resume'
                            : 'document-type-cover-letter'
                        }`}
                      >
                        {doc.document_type === 'resume' ? 'Resume' : 'Cover Letter'}
                      </span>
                      <span className="font-semibold">{doc.name}</span>
                      <span className="mono text-xs text-muted">
                        v{doc.linked_version || doc.current_version}
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ height: '24px', padding: '0 6px' }}
                        disabled={busyDocId === doc.id}
                        onClick={() => handleDownloadDocument(doc.id)}
                      >
                        Download
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm text-danger"
                        style={{ height: '24px', padding: '0 6px' }}
                        disabled={busyDocId === doc.id}
                        onClick={() => handleDetachDocument(doc.id)}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          );
        })()}
      </section>

      <section className="card mt-6">
        <div className="card-header">
          <div>
            <h2 className="card-title">Recruiter Contacts</h2>
            <p className="card-subtitle">
              Recruiters and hiring contacts associated with this application
            </p>
          </div>
          <Link to="/contacts" className="btn btn-ghost btn-sm">
            Manage Contacts →
          </Link>
        </div>

        <ErrorBanner message={contactsError} onRetry={loadDetail} />

        {(() => {
          const linkedIds = new Set(linkedContacts.map((c) => Number(c.id)));
          const unlinkedContacts = availableContacts.filter((c) => !linkedIds.has(Number(c.id)));

          return (
            <>
              {unlinkedContacts.length > 0 ? (
                <form className="flex items-center gap-2 flex-wrap mb-4" onSubmit={handleAttachContact}>
                  <select
                    aria-label="Select recruiter contact to attach"
                    className="select"
                    style={{ maxWidth: '340px' }}
                    value={selectedContactId}
                    onChange={(e) => setSelectedContactId(e.target.value)}
                  >
                    <option value="">Choose a recruiter contact...</option>
                    {unlinkedContacts.map((contact) => (
                      <option key={contact.id} value={String(contact.id)}>
                        {contact.name} ({contact.company})
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="btn btn-secondary btn-sm"
                    disabled={!selectedContactId || attachingContact}
                  >
                    {attachingContact ? 'Attaching...' : 'Attach Contact'}
                  </button>
                </form>
              ) : null}

              {linkedContacts.length === 0 ? (
                <EmptyState
                  title="No recruiter contacts linked yet"
                  description={
                    availableContacts.length > 0
                      ? 'Select a recruiter contact above to link them to this application.'
                      : 'Add recruiter contacts in Contacts to link them to applications.'
                  }
                  action={
                    availableContacts.length === 0 ? (
                      <Link to="/contacts" className="btn btn-secondary btn-sm">
                        Go to Contacts
                      </Link>
                    ) : null
                  }
                />
              ) : (
                <div className="doc-chip-list">
                  {linkedContacts.map((contact) => (
                    <div key={contact.id} className="doc-chip">
                      <Link to={`/contacts/${contact.id}`} className="font-semibold">
                        {contact.name}
                      </Link>
                      <span className="text-xs text-secondary">{contact.company}</span>
                      <span className={`badge badge-contact-${contact.status}`}>
                        {CONTACT_STATUS_LABELS[contact.status] || contact.status}
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm text-danger"
                        style={{ height: '24px', padding: '0 6px' }}
                        disabled={busyContactId === contact.id}
                        onClick={() => handleDetachContact(contact.id)}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          );
        })()}
      </section>

      <section className="card mt-6">
        <div className="card-header">
          <div>
            <h2 className="card-title">Scheduled Interviews</h2>
            <p className="card-subtitle">Interview rounds, prep checklists, and feedback for this role</p>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/interviews" className="btn btn-ghost btn-sm">
              All Interviews →
            </Link>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setEditingInterview(null);
                setInterviewSaveError(null);
                setInterviewFormOpen(true);
              }}
            >
              + Schedule Interview
            </button>
          </div>
        </div>

        <ErrorBanner message={interviewsError} onRetry={loadDetail} />

        {interviews.length === 0 ? (
          <EmptyState
            title="No interviews scheduled yet"
            description="Schedule a phone screen, technical, behavioral, or final interview for this application."
            action={
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setEditingInterview(null);
                  setInterviewSaveError(null);
                  setInterviewFormOpen(true);
                }}
              >
                + Schedule Interview
              </button>
            }
          />
        ) : (
          <div className="flex flex-col gap-4">
            {interviews.map((interview) => (
              <article
                key={interview.id}
                className="card"
                style={{ backgroundColor: 'var(--bg-app)', boxShadow: 'none' }}
              >
                <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-primary">
                      {INTERVIEW_TYPE_LABELS[interview.interview_type] || interview.interview_type}
                    </span>
                    <span className={`badge badge-${interview.status}`}>
                      {INTERVIEW_STATUS_LABELS[interview.status] || interview.status}
                    </span>
                    <span className="mono text-xs text-secondary">
                      {interview.scheduled_date} · {interview.scheduled_time} ({interview.duration_minutes} min)
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setEditingInterview(interview);
                        setInterviewSaveError(null);
                        setInterviewFormOpen(true);
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm text-danger"
                      onClick={() => setDeletingInterview(interview)}
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <div className="text-xs text-secondary mb-3">
                  {interview.interviewer_name ? `Interviewer: ${interview.interviewer_name}` : 'Interviewer TBD'}
                  {interview.location_or_link ? (
                    <>
                      {' · '}
                      {isHttpUrl(interview.location_or_link) ? (
                        <a href={interview.location_or_link} target="_blank" rel="noreferrer">
                          {interview.location_or_link}
                        </a>
                      ) : (
                        <span>{interview.location_or_link}</span>
                      )}
                    </>
                  ) : null}
                </div>

                {interview.prep_checklist?.length > 0 ? (
                  <div className="mb-3">
                    <div className="label mb-1">Prep Checklist</div>
                    <ul className="checklist-list">
                      {interview.prep_checklist.map((item) => (
                        <li
                          key={item.id}
                          className={`checklist-item ${item.done ? 'checklist-item-done' : ''}`}
                        >
                          <label>
                            <input
                              type="checkbox"
                              checked={Boolean(item.done)}
                              onChange={() => handleToggleChecklistItem(interview, item.id)}
                            />
                            <span>{item.label}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {interview.questions ? (
                  <div className="text-xs text-secondary mb-2">
                    <strong className="text-primary">Questions:</strong> {interview.questions}
                  </div>
                ) : null}

                {interview.feedback ? (
                  <div className="text-xs text-secondary">
                    <strong className="text-primary">Feedback:</strong> {interview.feedback}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>

      <Modal
        isOpen={interviewFormOpen}
        onClose={() => !savingInterview && setInterviewFormOpen(false)}
        title={editingInterview ? 'Edit Interview' : `Schedule Interview — ${application.company}`}
      >
        <InterviewForm
          applications={[application]}
          initialValues={editingInterview}
          initialApplicationId={application.id}
          onSubmit={handleSaveInterview}
          onCancel={() => setInterviewFormOpen(false)}
          submitLabel={editingInterview ? 'Save Changes' : 'Schedule Interview'}
          submitting={savingInterview}
          serverError={interviewSaveError}
        />
      </Modal>

      <Modal
        isOpen={Boolean(deletingInterview)}
        onClose={() => !deletingInterviewBusy && setDeletingInterview(null)}
        title="Delete Interview"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDeletingInterview(null)}
              disabled={deletingInterviewBusy}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleDeleteInterview}
              disabled={deletingInterviewBusy}
            >
              {deletingInterviewBusy ? 'Deleting...' : 'Delete Interview'}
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
          interview scheduled on <span className="mono">{deletingInterview?.scheduled_date}</span>?
        </p>
      </Modal>

      <Modal
        isOpen={editOpen}
        onClose={() => !saving && setEditOpen(false)}
        title={`Edit ${application.company}`}
      >
        <ApplicationForm
          initialValues={application}
          onSubmit={handleEditSave}
          onCancel={() => setEditOpen(false)}
          submitLabel="Save Changes"
          isSubmitting={saving}
          serverError={saveError}
        />
      </Modal>

      <Modal
        isOpen={deleteOpen}
        onClose={() => !deleting && setDeleteOpen(false)}
        title="Delete Application"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDeleteOpen(false)}
              disabled={deleting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? 'Deleting...' : 'Delete Permanently'}
            </button>
          </>
        }
      >
        <p className="text-sm text-secondary">
          Delete <strong>{application.role_title}</strong> at{' '}
          <strong>{application.company}</strong>? All status history for this role will be removed.
        </p>
      </Modal>
    </div>
  );
}
