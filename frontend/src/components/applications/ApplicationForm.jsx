import { useEffect, useState } from 'react';
import { applicationsApi, contactsApi, documentsApi, extractFieldErrors } from '../../api/client.js';
import { APPLICATION_STATUSES, WORK_MODES } from '../common/StatusBadge.jsx';

function buildInitialState(initialValues) {
  return {
    company: initialValues?.company || '',
    role_title: initialValues?.role_title || '',
    status: initialValues?.status || 'Saved',
    applied_date: initialValues?.applied_date || '',
    work_mode: initialValues?.work_mode || 'Remote',
    location: initialValues?.location || '',
    job_url: initialValues?.job_url || '',
    salary_min:
      initialValues?.salary_min !== null && initialValues?.salary_min !== undefined
        ? String(initialValues.salary_min)
        : '',
    salary_max:
      initialValues?.salary_max !== null && initialValues?.salary_max !== undefined
        ? String(initialValues.salary_max)
        : '',
    source: initialValues?.source || '',
    notes: initialValues?.notes || '',
    status_note: '',
  };
}

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function ApplicationForm({
  initialValues = null,
  documents: documentsProp = null,
  contacts: contactsProp = null,
  onSubmit,
  onCancel,
  submitLabel = 'Save Application',
  isSubmitting = false,
  serverError = null,
}) {
  const isEditing = Boolean(initialValues?.id);
  const [values, setValues] = useState(() => buildInitialState(initialValues));
  const [fieldErrors, setFieldErrors] = useState({});
  const [availableDocs, setAvailableDocs] = useState(() =>
    Array.isArray(documentsProp) ? documentsProp : []
  );
  const [selectedDocIds, setSelectedDocIds] = useState(() =>
    Array.isArray(initialValues?.documents)
      ? initialValues.documents.map((d) => Number(d.id))
      : []
  );
  const [docsModified, setDocsModified] = useState(false);

  const [availableContacts, setAvailableContacts] = useState(() =>
    Array.isArray(contactsProp) ? contactsProp : []
  );
  const [selectedContactIds, setSelectedContactIds] = useState(() =>
    Array.isArray(initialValues?.contacts)
      ? initialValues.contacts.map((c) => Number(c.id))
      : []
  );
  const [contactsModified, setContactsModified] = useState(false);

  useEffect(() => {
    setValues(buildInitialState(initialValues));
    setFieldErrors({});
    setDocsModified(false);
    setContactsModified(false);
    setSelectedDocIds(
      Array.isArray(initialValues?.documents)
        ? initialValues.documents.map((d) => Number(d.id))
        : []
    );
    setSelectedContactIds(
      Array.isArray(initialValues?.contacts)
        ? initialValues.contacts.map((c) => Number(c.id))
        : []
    );
  }, [initialValues]);

  useEffect(() => {
    if (Array.isArray(documentsProp)) {
      setAvailableDocs(documentsProp);
      return undefined;
    }

    let active = true;
    documentsApi
      .list()
      .then((res) => {
        if (!active) return;
        setAvailableDocs(Array.isArray(res?.documents) ? res.documents : []);
      })
      .catch(() => {
        if (active) setAvailableDocs([]);
      });

    return () => {
      active = false;
    };
  }, [documentsProp]);

  useEffect(() => {
    if (Array.isArray(contactsProp)) {
      setAvailableContacts(contactsProp);
      return undefined;
    }

    let active = true;
    contactsApi
      .list()
      .then((res) => {
        if (!active) return;
        setAvailableContacts(Array.isArray(res?.contacts) ? res.contacts : []);
      })
      .catch(() => {
        if (active) setAvailableContacts([]);
      });

    return () => {
      active = false;
    };
  }, [contactsProp]);

  useEffect(() => {
    if (!isEditing || Array.isArray(initialValues?.documents)) {
      return undefined;
    }

    let active = true;
    applicationsApi
      .listDocuments(initialValues.id)
      .then((res) => {
        if (!active) return;
        const linked = Array.isArray(res?.documents) ? res.documents : [];
        setSelectedDocIds(linked.map((d) => Number(d.id)));
      })
      .catch(() => {
        // Ignore if unavailable
      });

    return () => {
      active = false;
    };
  }, [isEditing, initialValues?.id, initialValues?.documents]);

  useEffect(() => {
    if (!isEditing || Array.isArray(initialValues?.contacts)) {
      return undefined;
    }

    let active = true;
    applicationsApi
      .listContacts(initialValues.id)
      .then((res) => {
        if (!active) return;
        const linked = Array.isArray(res?.contacts) ? res.contacts : [];
        setSelectedContactIds(linked.map((c) => Number(c.id)));
      })
      .catch(() => {
        // Ignore if unavailable
      });

    return () => {
      active = false;
    };
  }, [isEditing, initialValues?.id, initialValues?.contacts]);

  useEffect(() => {
    if (serverError) {
      const mapped = extractFieldErrors(serverError);
      if (Object.keys(mapped).length > 0) {
        setFieldErrors((prev) => ({ ...prev, ...mapped }));
      }
    }
  }, [serverError]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const validate = () => {
    const errors = {};
    const company = values.company.trim();
    const roleTitle = values.role_title.trim();
    const jobUrl = values.job_url.trim();
    const location = values.location.trim();
    const source = values.source.trim();
    const notes = values.notes.trim();

    if (!company) {
      errors.company = 'Company is required';
    } else if (company.length > 150) {
      errors.company = 'Company must be 150 characters or fewer';
    }

    if (!roleTitle) {
      errors.role_title = 'Role title is required';
    } else if (roleTitle.length > 150) {
      errors.role_title = 'Role title must be 150 characters or fewer';
    }

    if (values.applied_date && !/^\d{4}-\d{2}-\d{2}$/.test(values.applied_date)) {
      errors.applied_date = 'Date must be in YYYY-MM-DD format';
    }

    if (jobUrl && !isValidHttpUrl(jobUrl)) {
      errors.job_url = 'Enter a valid http:// or https:// URL';
    }

    if (location.length > 120) {
      errors.location = 'Location must be 120 characters or fewer';
    }

    if (source.length > 80) {
      errors.source = 'Source must be 80 characters or fewer';
    }

    if (notes.length > 5000) {
      errors.notes = 'Notes must be 5000 characters or fewer';
    }

    const hasMin = values.salary_min.trim() !== '';
    const hasMax = values.salary_max.trim() !== '';
    const minVal = hasMin ? Number(values.salary_min) : null;
    const maxVal = hasMax ? Number(values.salary_max) : null;

    if (hasMin && (!Number.isInteger(minVal) || minVal < 0)) {
      errors.salary_min = 'Minimum salary must be a non-negative whole number';
    }
    if (hasMax && (!Number.isInteger(maxVal) || maxVal < 0)) {
      errors.salary_max = 'Maximum salary must be a non-negative whole number';
    }
    if (
      hasMin &&
      hasMax &&
      Number.isInteger(minVal) &&
      Number.isInteger(maxVal) &&
      maxVal < minVal
    ) {
      errors.salary_max = 'Maximum salary must be greater than or equal to minimum salary';
    }

    return errors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const payload = {
      company: values.company.trim(),
      role_title: values.role_title.trim(),
      status: values.status,
      applied_date: values.applied_date.trim() || null,
      work_mode: values.work_mode,
      location: values.location.trim(),
      job_url: values.job_url.trim(),
      salary_min: values.salary_min.trim() !== '' ? Number(values.salary_min) : null,
      salary_max: values.salary_max.trim() !== '' ? Number(values.salary_max) : null,
      source: values.source.trim(),
      notes: values.notes.trim(),
    };

    if (isEditing && values.status !== initialValues.status && values.status_note.trim()) {
      payload.status_note = values.status_note.trim();
    }

    if ((isEditing && docsModified) || (!isEditing && selectedDocIds.length > 0)) {
      payload.document_ids = selectedDocIds;
    }

    if ((isEditing && contactsModified) || (!isEditing && selectedContactIds.length > 0)) {
      payload.contact_ids = selectedContactIds;
    }

    await onSubmit(payload);
  };

  const toggleDocument = (docId) => {
    const idNum = Number(docId);
    setDocsModified(true);
    setSelectedDocIds((prev) =>
      prev.includes(idNum) ? prev.filter((item) => item !== idNum) : [...prev, idNum]
    );
  };

  const toggleContact = (contactId) => {
    const idNum = Number(contactId);
    setContactsModified(true);
    setSelectedContactIds((prev) =>
      prev.includes(idNum) ? prev.filter((item) => item !== idNum) : [...prev, idNum]
    );
  };

  const statusChanged = isEditing && values.status !== initialValues.status;

  return (
    <form className="form-stack" onSubmit={handleSubmit} noValidate>
      {serverError?.message ? (
        <div className="alert alert-error" role="alert">
          {serverError.message}
        </div>
      ) : null}

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="app-company" className="label">
            Company *
          </label>
          <input
            id="app-company"
            name="company"
            type="text"
            className="input"
            value={values.company}
            onChange={handleChange}
            placeholder="e.g. Acme Corp"
            required
          />
          {fieldErrors.company ? <span className="form-error">{fieldErrors.company}</span> : null}
        </div>

        <div className="form-group">
          <label htmlFor="app-role" className="label">
            Role Title *
          </label>
          <input
            id="app-role"
            name="role_title"
            type="text"
            className="input"
            value={values.role_title}
            onChange={handleChange}
            placeholder="e.g. Senior Software Engineer"
            required
          />
          {fieldErrors.role_title ? (
            <span className="form-error">{fieldErrors.role_title}</span>
          ) : null}
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="app-status" className="label">
            Status
          </label>
          <select
            id="app-status"
            name="status"
            className="select"
            value={values.status}
            onChange={handleChange}
          >
            {APPLICATION_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          {fieldErrors.status ? <span className="form-error">{fieldErrors.status}</span> : null}
        </div>

        <div className="form-group">
          <label htmlFor="app-applied-date" className="label">
            Applied Date
          </label>
          <input
            id="app-applied-date"
            name="applied_date"
            type="date"
            className="input"
            value={values.applied_date}
            onChange={handleChange}
          />
          {fieldErrors.applied_date ? (
            <span className="form-error">{fieldErrors.applied_date}</span>
          ) : (
            <span className="form-hint">Optional for Saved; defaults to today if submitted.</span>
          )}
        </div>
      </div>

      {statusChanged ? (
        <div className="form-group">
          <label htmlFor="app-status-note" className="label">
            Status Change Note
          </label>
          <input
            id="app-status-note"
            name="status_note"
            type="text"
            className="input"
            value={values.status_note}
            onChange={handleChange}
            placeholder="e.g. Completed technical screen with hiring manager"
          />
        </div>
      ) : null}

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="app-work-mode" className="label">
            Work Mode
          </label>
          <select
            id="app-work-mode"
            name="work_mode"
            className="select"
            value={values.work_mode}
            onChange={handleChange}
          >
            {WORK_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {mode}
              </option>
            ))}
          </select>
          {fieldErrors.work_mode ? (
            <span className="form-error">{fieldErrors.work_mode}</span>
          ) : null}
        </div>

        <div className="form-group">
          <label htmlFor="app-location" className="label">
            Location
          </label>
          <input
            id="app-location"
            name="location"
            type="text"
            className="input"
            value={values.location}
            onChange={handleChange}
            placeholder="e.g. Seattle, WA or Remote"
          />
          {fieldErrors.location ? <span className="form-error">{fieldErrors.location}</span> : null}
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="app-salary-min" className="label">
            Salary Min (USD)
          </label>
          <input
            id="app-salary-min"
            name="salary_min"
            type="number"
            min="0"
            step="1000"
            className="input"
            value={values.salary_min}
            onChange={handleChange}
            placeholder="e.g. 130000"
          />
          {fieldErrors.salary_min ? (
            <span className="form-error">{fieldErrors.salary_min}</span>
          ) : null}
        </div>

        <div className="form-group">
          <label htmlFor="app-salary-max" className="label">
            Salary Max (USD)
          </label>
          <input
            id="app-salary-max"
            name="salary_max"
            type="number"
            min="0"
            step="1000"
            className="input"
            value={values.salary_max}
            onChange={handleChange}
            placeholder="e.g. 165000"
          />
          {fieldErrors.salary_max ? (
            <span className="form-error">{fieldErrors.salary_max}</span>
          ) : null}
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="app-source" className="label">
            Source
          </label>
          <input
            id="app-source"
            name="source"
            type="text"
            className="input"
            value={values.source}
            onChange={handleChange}
            placeholder="e.g. LinkedIn, Referral, Company Site"
          />
          {fieldErrors.source ? <span className="form-error">{fieldErrors.source}</span> : null}
        </div>

        <div className="form-group">
          <label htmlFor="app-job-url" className="label">
            Job Posting URL
          </label>
          <input
            id="app-job-url"
            name="job_url"
            type="url"
            className="input"
            value={values.job_url}
            onChange={handleChange}
            placeholder="https://company.example/jobs/123"
          />
          {fieldErrors.job_url ? <span className="form-error">{fieldErrors.job_url}</span> : null}
        </div>
      </div>

      <div className="form-group">
        <label htmlFor="app-notes" className="label">
          Notes
        </label>
        <textarea
          id="app-notes"
          name="notes"
          className="textarea"
          value={values.notes}
          onChange={handleChange}
          placeholder="Interview contacts, role highlights, next steps..."
        />
        {fieldErrors.notes ? <span className="form-error">{fieldErrors.notes}</span> : null}
      </div>

      {availableDocs.length > 0 ? (
        <div className="form-group">
          <span className="label">Linked Resumes &amp; Cover Letters (Optional)</span>
          <div className="checklist-list">
            {availableDocs.map((doc) => {
              const checked = selectedDocIds.includes(Number(doc.id));
              return (
                <label key={doc.id} className="checklist-item" style={{ cursor: 'pointer' }}>
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleDocument(doc.id)}
                    />
                    <span>{doc.name}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span
                      className={`document-type-badge ${
                        doc.document_type === 'resume'
                          ? 'document-type-resume'
                          : 'document-type-cover-letter'
                      }`}
                    >
                      {doc.document_type === 'resume' ? 'Resume' : 'Cover Letter'}
                    </span>
                    {doc.is_default ? (
                      <span className="document-default-badge">Default</span>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
          {fieldErrors.document_ids ? (
            <span className="form-error">{fieldErrors.document_ids}</span>
          ) : null}
        </div>
      ) : null}

      {availableContacts.length > 0 ? (
        <div className="form-group">
          <span className="label">Linked Recruiter Contacts (Optional)</span>
          <div className="checklist-list">
            {availableContacts.map((contact) => {
              const checked = selectedContactIds.includes(Number(contact.id));
              return (
                <label key={contact.id} className="checklist-item" style={{ cursor: 'pointer' }}>
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleContact(contact.id)}
                    />
                    <span>
                      {contact.name} ({contact.company})
                    </span>
                  </span>
                  <span className={`badge badge-contact-${contact.status}`}>
                    {contact.status}
                  </span>
                </label>
              );
            })}
          </div>
          {fieldErrors.contact_ids ? (
            <span className="form-error">{fieldErrors.contact_ids}</span>
          ) : null}
        </div>
      ) : null}

      <div className="flex justify-end gap-3 mt-2">
        {onCancel ? (
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </button>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
          {isSubmitting ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
