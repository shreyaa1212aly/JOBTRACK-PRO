import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { applicationsApi, contactsApi } from '../api/client.js';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/EmptyState.jsx';
import { Modal } from '../components/common/Modal.jsx';
import {
  CONTACT_STATUSES,
  CONTACT_STATUS_LABELS,
  ContactForm,
} from '../components/contacts/ContactForm.jsx';

export function ContactsPage() {
  const [contacts, setContacts] = useState([]);
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [upcomingOnly, setUpcomingOnly] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingContact, setEditingContact] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const [deletingContact, setDeletingContact] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [search]);

  const loadContacts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [contactsRes, appsRes] = await Promise.all([
        contactsApi.list({
          search: debouncedSearch,
          status: statusFilter,
          upcoming_follow_up: upcomingOnly ? 'true' : '',
        }),
        applicationsApi
          .list({ limit: 100, sort_by: 'updated_at', sort_order: 'desc' })
          .catch(() => ({ applications: [] })),
      ]);
      setContacts(contactsRes.contacts || []);
      setApplications(appsRes.applications || []);
    } catch (err) {
      setError(err?.message || 'Failed to load recruiter contacts');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, upcomingOnly]);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  const openCreateModal = () => {
    setEditingContact(null);
    setSaveError(null);
    setFormOpen(true);
  };

  const openEditModal = async (contact) => {
    setSaveError(null);
    try {
      const detail = await contactsApi.getById(contact.id);
      setEditingContact({
        ...(detail.contact || contact),
        linkedApplications: detail.linkedApplications || [],
      });
    } catch {
      setEditingContact(contact);
    }
    setFormOpen(true);
  };

  const handleSave = async (payload) => {
    setSaving(true);
    setSaveError(null);
    try {
      if (editingContact) {
        await contactsApi.update(editingContact.id, payload);
      } else {
        await contactsApi.create(payload);
      }
      setFormOpen(false);
      setEditingContact(null);
      await loadContacts();
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingContact) return;
    setDeleting(true);
    setError('');
    try {
      await contactsApi.remove(deletingContact.id);
      setDeletingContact(null);
      await loadContacts();
    } catch (err) {
      setError(err?.message || 'Failed to delete recruiter contact');
    } finally {
      setDeleting(false);
    }
  };

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setStatusFilter('');
    setUpcomingOnly(false);
  };

  const hasFilters = Boolean(debouncedSearch || statusFilter || upcomingOnly);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Recruiter Contacts</h1>
          <p className="page-subtitle">
            Manage recruiters, hiring managers, outreach logs, and follow-up schedules (
            {contacts.length} total)
          </p>
        </div>

        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            + Add Contact
          </button>
        </div>
      </div>

      <div className="card mb-4">
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <div className="toolbar-group" style={{ flex: 1, minWidth: '240px' }}>
            <input
              type="search"
              className="input"
              aria-label="Search recruiter contacts"
              placeholder="Search name, company, role, email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: '320px' }}
            />

            <select
              aria-label="Filter contacts by status"
              className="select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ width: 'auto', minWidth: '160px' }}
            >
              <option value="">All Statuses</option>
              {CONTACT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {CONTACT_STATUS_LABELS[status]}
                </option>
              ))}
            </select>

            <button
              type="button"
              className={`btn btn-sm ${upcomingOnly ? 'btn-primary' : 'btn-secondary'}`}
              aria-pressed={upcomingOnly}
              onClick={() => setUpcomingOnly((prev) => !prev)}
            >
              Upcoming Follow-ups
            </button>
          </div>

          {hasFilters ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
              Clear Filters
            </button>
          ) : null}
        </div>
      </div>

      <ErrorBanner message={error} onRetry={loadContacts} />

      {loading ? (
        <div className="card">
          <LoadingState label="Loading recruiter contacts..." />
        </div>
      ) : contacts.length === 0 ? (
        <div className="card">
          <EmptyState
            title={hasFilters ? 'No matching recruiter contacts' : 'No recruiter contacts yet'}
            description={
              hasFilters
                ? 'Try clearing or adjusting your search query, status, or upcoming follow-up filter.'
                : 'Add recruiters and hiring managers to log outreach interactions and schedule follow-up reminders.'
            }
            action={
              hasFilters ? (
                <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                  Reset Filters
                </button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  + Add First Contact
                </button>
              )
            }
          />
        </div>
      ) : (
        <div className="contacts-grid">
          {contacts.map((contact) => (
            <article key={contact.id} className="contact-card">
              <div className="contact-card-header">
                <div style={{ minWidth: 0 }}>
                  <Link to={`/contacts/${contact.id}`} className="card-title truncate">
                    {contact.name}
                  </Link>
                  <div className="text-xs text-secondary mt-1">
                    {contact.company}
                    {contact.designation ? ` · ${contact.designation}` : ''}
                  </div>
                </div>

                <span className={`badge badge-contact-${contact.status}`}>
                  {CONTACT_STATUS_LABELS[contact.status] || contact.status}
                </span>
              </div>

              {contact.next_follow_up_date && contact.status !== 'archived' ? (
                <div className="follow-up-banner">
                  <span className="text-xs font-semibold">Next Follow-Up</span>
                  <span className="mono text-xs font-semibold">
                    {contact.next_follow_up_date}
                  </span>
                </div>
              ) : null}

              <div className="contact-card-meta">
                {contact.email ? (
                  <span className="truncate">
                    Email: <span className="mono">{contact.email}</span>
                  </span>
                ) : null}
                {contact.phone ? (
                  <span>
                    Phone: <span className="mono">{contact.phone}</span>
                  </span>
                ) : null}
                <span>
                  Last Contacted:{' '}
                  <span className="mono">{contact.last_contacted_at || 'Not logged'}</span>
                </span>
                <span>
                  Interactions:{' '}
                  <strong className="text-primary">{contact.interactionsCount ?? 0}</strong> ·
                  Linked Apps:{' '}
                  <strong className="text-primary">{contact.linkedApplicationsCount ?? 0}</strong>
                </span>
              </div>

              <div className="contact-card-actions">
                <Link to={`/contacts/${contact.id}`} className="btn btn-secondary btn-sm">
                  View Details
                </Link>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => openEditModal(contact)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm text-danger"
                  onClick={() => setDeletingContact(contact)}
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        isOpen={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={editingContact ? `Edit ${editingContact.name}` : 'Add Recruiter Contact'}
      >
        <ContactForm
          applications={applications}
          initialValues={editingContact}
          onSubmit={handleSave}
          onCancel={() => setFormOpen(false)}
          submitLabel={editingContact ? 'Save Changes' : 'Create Contact'}
          submitting={saving}
          serverError={saveError}
        />
      </Modal>

      <Modal
        isOpen={Boolean(deletingContact)}
        onClose={() => !deleting && setDeletingContact(null)}
        title="Delete Recruiter Contact"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDeletingContact(null)}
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
              {deleting ? 'Deleting...' : 'Delete Contact'}
            </button>
          </>
        }
      >
        <p className="text-sm text-secondary">
          Are you sure you want to delete{' '}
          <strong className="text-primary">{deletingContact?.name}</strong> (
          {deletingContact?.company})? All interaction logs and pending follow-up reminders for this
          contact will be removed, while linked job applications remain intact.
        </p>
      </Modal>
    </div>
  );
}
