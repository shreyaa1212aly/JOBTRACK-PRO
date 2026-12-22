import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { applicationsApi, contactsApi, extractFieldErrors } from '../api/client.js';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/EmptyState.jsx';
import { Modal } from '../components/common/Modal.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import {
  CONTACT_STATUS_LABELS,
  ContactForm,
  INTERACTION_TYPES,
  INTERACTION_TYPE_LABELS,
} from '../components/contacts/ContactForm.jsx';

export function ContactDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [contact, setContact] = useState(null);
  const [interactions, setInteractions] = useState([]);
  const [linkedApplications, setLinkedApplications] = useState([]);
  const [allApplications, setAllApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [interactionValues, setInteractionValues] = useState({
    interaction_type: 'email',
    summary: '',
    application_id: '',
    notes: '',
  });
  const [interactionDate, setInteractionDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [interactionErrors, setInteractionErrors] = useState({});
  const [interactionErrorMsg, setInteractionErrorMsg] = useState('');
  const [loggingInteraction, setLoggingInteraction] = useState(false);
  const [deletingInteractionId, setDeletingInteractionId] = useState(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [detailRes, appsRes] = await Promise.all([
        contactsApi.getById(id),
        applicationsApi
          .list({ limit: 100, sort_by: 'updated_at', sort_order: 'desc' })
          .catch(() => ({ applications: [] })),
      ]);
      setContact(detailRes.contact || null);
      setInteractions(detailRes.interactions || []);
      setLinkedApplications(detailRes.linkedApplications || []);
      setAllApplications(appsRes.applications || []);
    } catch (err) {
      setError(err?.message || 'Unable to load recruiter contact');
      setContact(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleEditSave = async (payload) => {
    if (!contact) return;
    setSaving(true);
    setSaveError(null);
    try {
      await contactsApi.update(contact.id, payload);
      setEditOpen(false);
      await loadDetail();
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteContact = async () => {
    if (!contact) return;
    setDeleting(true);
    setError('');
    try {
      await contactsApi.remove(contact.id);
      navigate('/contacts', { replace: true });
    } catch (err) {
      setError(err?.message || 'Failed to delete recruiter contact');
      setDeleting(false);
    }
  };

  const handleLogInteraction = async (e) => {
    e.preventDefault();
    if (!contact) return;

    const errors = {};
    const summary = interactionValues.summary.trim();
    if (!summary) {
      errors.summary = 'Interaction summary is required';
    } else if (summary.length > 200) {
      errors.summary = 'Summary must be 200 characters or fewer';
    }
    if (interactionDate && !/^\d{4}-\d{2}-\d{2}$/.test(interactionDate)) {
      errors.interaction_date = 'Date must be in YYYY-MM-DD format';
    }

    if (Object.keys(errors).length > 0) {
      setInteractionErrors(errors);
      return;
    }

    setLoggingInteraction(true);
    setInteractionErrors({});
    setInteractionErrorMsg('');

    try {
      const payload = {
        interaction_type: interactionValues.interaction_type,
        summary,
        notes: interactionValues.notes.trim(),
        interaction_date: interactionDate || undefined,
        application_id: interactionValues.application_id
          ? Number(interactionValues.application_id)
          : null,
      };
      await contactsApi.addInteraction(contact.id, payload);
      setInteractionValues({
        interaction_type: 'email',
        summary: '',
        application_id: '',
        notes: '',
      });
      await loadDetail();
    } catch (err) {
      const mapped = extractFieldErrors(err);
      if (Object.keys(mapped).length > 0) {
        setInteractionErrors(mapped);
      }
      setInteractionErrorMsg(err?.message || 'Unable to log interaction');
    } finally {
      setLoggingInteraction(false);
    }
  };

  const handleDeleteInteraction = async (interactionId) => {
    if (!contact) return;
    setDeletingInteractionId(interactionId);
    setError('');
    try {
      await contactsApi.removeInteraction(contact.id, interactionId);
      await loadDetail();
    } catch (err) {
      setError(err?.message || 'Failed to delete interaction');
    } finally {
      setDeletingInteractionId(null);
    }
  };

  if (loading) {
    return (
      <div className="card">
        <LoadingState label="Loading recruiter details..." />
      </div>
    );
  }

  if (!contact) {
    return (
      <div className="card">
        <ErrorBanner message={error || 'Recruiter contact not found'} />
        <Link to="/contacts" className="btn btn-secondary">
          ← Back to Contacts
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4">
        <Link to="/contacts" className="btn btn-ghost btn-sm">
          ← Back to Contacts
        </Link>
      </div>

      <div className="page-header">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="page-title">{contact.name}</h1>
            <span className={`badge badge-contact-${contact.status}`}>
              {CONTACT_STATUS_LABELS[contact.status] || contact.status}
            </span>
          </div>
          <p className="page-subtitle">
            {contact.company}
            {contact.designation ? ` · ${contact.designation}` : ''}
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setSaveError(null);
              setEditOpen(true);
            }}
          >
            Edit Contact
          </button>
          <button type="button" className="btn btn-danger" onClick={() => setDeleteOpen(true)}>
            Delete
          </button>
        </div>
      </div>

      <ErrorBanner message={error} onRetry={loadDetail} />

      {contact.next_follow_up_date && contact.status !== 'archived' ? (
        <div className="follow-up-banner mb-6">
          <span>
            <strong>Scheduled Follow-Up:</strong>{' '}
            <span className="mono">{contact.next_follow_up_date}</span> (reminder set for 09:00
            local time)
          </span>
          <Link to="/notifications" className="btn btn-secondary btn-sm">
            View Reminders
          </Link>
        </div>
      ) : null}

      <div className="grid-2">
        <div className="flex flex-col gap-5">
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Contact Profile</h2>
            </div>

            <div className="card-body">
              <div className="form-row">
                <div>
                  <div className="label">Email</div>
                  <div className="mono text-sm mt-1">{contact.email || 'Not specified'}</div>
                </div>
                <div>
                  <div className="label">Phone</div>
                  <div className="mono text-sm mt-1">{contact.phone || 'Not specified'}</div>
                </div>
              </div>

              <div className="form-row">
                <div>
                  <div className="label">Last Contacted</div>
                  <div className="mono text-sm mt-1">
                    {contact.last_contacted_at || 'No interactions logged'}
                  </div>
                </div>
                <div>
                  <div className="label">LinkedIn</div>
                  <div className="text-sm mt-1 truncate">
                    {contact.linkedin_url ? (
                      <a href={contact.linkedin_url} target="_blank" rel="noreferrer">
                        {contact.linkedin_url}
                      </a>
                    ) : (
                      'Not specified'
                    )}
                  </div>
                </div>
              </div>

              <div>
                <div className="label">Notes</div>
                <p className="text-sm text-secondary mt-1" style={{ whiteSpace: 'pre-wrap' }}>
                  {contact.notes || 'No notes recorded yet.'}
                </p>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Linked Applications ({linkedApplications.length})</h2>
                <p className="card-subtitle">Job applications associated with this contact</p>
              </div>
            </div>

            {linkedApplications.length === 0 ? (
              <EmptyState
                title="No linked applications"
                description="Edit this contact or open an application to associate roles."
              />
            ) : (
              <div className="doc-chip-list">
                {linkedApplications.map((app) => (
                  <Link key={app.id} to={`/applications/${app.id}`} className="doc-chip">
                    <span>
                      {app.company} — {app.role_title}
                    </span>
                    <StatusBadge status={app.status} />
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Log Interaction</h2>
                <p className="card-subtitle">Record a call, email, meeting, or follow-up</p>
              </div>
            </div>

            <form className="form-stack" onSubmit={handleLogInteraction} noValidate>
              {interactionErrorMsg ? (
                <div className="alert alert-error" role="alert">
                  {interactionErrorMsg}
                </div>
              ) : null}

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="interaction-type" className="label">
                    Type *
                  </label>
                  <select
                    id="interaction-type"
                    className="select"
                    value={interactionValues.interaction_type}
                    onChange={(e) =>
                      setInteractionValues((prev) => ({
                        ...prev,
                        interaction_type: e.target.value,
                      }))
                    }
                  >
                    {INTERACTION_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {INTERACTION_TYPE_LABELS[type]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="interaction-date" className="label">
                    Date
                  </label>
                  <input
                    id="interaction-date"
                    type="date"
                    className="input"
                    value={interactionDate}
                    onChange={(e) => {
                      setInteractionDate(e.target.value);
                      if (interactionErrors.interaction_date) {
                        setInteractionErrors((prev) => ({ ...prev, interaction_date: '' }));
                      }
                    }}
                  />
                  {interactionErrors.interaction_date ? (
                    <span className="form-error">{interactionErrors.interaction_date}</span>
                  ) : null}
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="interaction-summary" className="label">
                  Summary *
                </label>
                <input
                  id="interaction-summary"
                  type="text"
                  className="input"
                  value={interactionValues.summary}
                  onChange={(e) => {
                    setInteractionValues((prev) => ({ ...prev, summary: e.target.value }));
                    if (interactionErrors.summary) {
                      setInteractionErrors((prev) => ({ ...prev, summary: '' }));
                    }
                  }}
                  placeholder="e.g. Sent follow-up email regarding backend role"
                  required
                />
                {interactionErrors.summary ? (
                  <span className="form-error">{interactionErrors.summary}</span>
                ) : null}
              </div>

              {allApplications.length > 0 ? (
                <div className="form-group">
                  <label htmlFor="interaction-app" className="label">
                    Related Application (Optional)
                  </label>
                  <select
                    id="interaction-app"
                    className="select"
                    value={interactionValues.application_id}
                    onChange={(e) =>
                      setInteractionValues((prev) => ({
                        ...prev,
                        application_id: e.target.value,
                      }))
                    }
                  >
                    <option value="">None</option>
                    {allApplications.map((app) => (
                      <option key={app.id} value={String(app.id)}>
                        {app.company} — {app.role_title}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div className="form-group">
                <label htmlFor="interaction-notes" className="label">
                  Notes
                </label>
                <textarea
                  id="interaction-notes"
                  className="textarea"
                  value={interactionValues.notes}
                  onChange={(e) =>
                    setInteractionValues((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="Key takeaways or next steps..."
                />
              </div>

              <div className="flex justify-end">
                <button type="submit" className="btn btn-primary" disabled={loggingInteraction}>
                  {loggingInteraction ? 'Logging...' : 'Log Interaction'}
                </button>
              </div>
            </form>
          </section>
        </div>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Interaction History ({interactions.length})</h2>
              <p className="card-subtitle">Chronological outreach and conversation timeline</p>
            </div>
          </div>

          {interactions.length === 0 ? (
            <EmptyState
              title="No interactions logged yet"
              description="Use the Log Interaction form to record calls, emails, meetings, and follow-ups."
            />
          ) : (
            <ul className="interaction-list">
              {interactions.map((item) => (
                <li key={item.id} className="interaction-item">
                  <div className="interaction-item-header">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="badge badge-saved">
                        {INTERACTION_TYPE_LABELS[item.interaction_type] || item.interaction_type}
                      </span>
                      <span className="font-semibold text-sm text-primary">{item.summary}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="mono text-xs text-muted">{item.interaction_date}</span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm text-danger"
                        disabled={deletingInteractionId === item.id}
                        onClick={() => handleDeleteInteraction(item.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {item.company ? (
                    <div className="text-xs text-secondary">
                      Application:{' '}
                      <Link to={`/applications/${item.application_id}`}>
                        {item.company} — {item.role_title}
                      </Link>
                    </div>
                  ) : null}

                  {item.notes ? (
                    <p className="text-sm text-secondary" style={{ whiteSpace: 'pre-wrap' }}>
                      {item.notes}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Modal
        isOpen={editOpen}
        onClose={() => !saving && setEditOpen(false)}
        title={`Edit ${contact.name}`}
      >
        <ContactForm
          applications={allApplications}
          initialValues={{ ...contact, linkedApplications }}
          onSubmit={handleEditSave}
          onCancel={() => setEditOpen(false)}
          submitLabel="Save Changes"
          submitting={saving}
          serverError={saveError}
        />
      </Modal>

      <Modal
        isOpen={deleteOpen}
        onClose={() => !deleting && setDeleteOpen(false)}
        title="Delete Recruiter Contact"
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
              onClick={handleDeleteContact}
              disabled={deleting}
            >
              {deleting ? 'Deleting...' : 'Delete Permanently'}
            </button>
          </>
        }
      >
        <p className="text-sm text-secondary">
          Delete <strong>{contact.name}</strong> ({contact.company})? All interaction logs and
          pending follow-up reminders for this contact will be removed, while linked job
          applications remain intact.
        </p>
      </Modal>
    </div>
  );
}
