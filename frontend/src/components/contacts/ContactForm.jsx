import { useEffect, useState } from 'react';
import { extractFieldErrors } from '../../api/client.js';

export const CONTACT_STATUSES = ['active', 'waiting_reply', 'in_touch', 'cold', 'archived'];

export const CONTACT_STATUS_LABELS = {
  active: 'Active',
  waiting_reply: 'Waiting Reply',
  in_touch: 'In Touch',
  cold: 'Cold',
  archived: 'Archived',
};

export const INTERACTION_TYPES = ['call', 'email', 'meeting', 'message', 'follow_up'];

export const INTERACTION_TYPE_LABELS = {
  call: 'Call',
  email: 'Email',
  meeting: 'Meeting',
  message: 'Message',
  follow_up: 'Follow-Up',
};

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function buildInitialState(initialValues) {
  return {
    name: initialValues?.name || '',
    company: initialValues?.company || '',
    designation: initialValues?.designation || '',
    email: initialValues?.email || '',
    phone: initialValues?.phone || '',
    linkedin_url: initialValues?.linkedin_url || '',
    status: initialValues?.status || 'active',
    next_follow_up_date: initialValues?.next_follow_up_date || '',
    notes: initialValues?.notes || '',
  };
}

function extractInitialAppIds(initialValues) {
  if (Array.isArray(initialValues?.application_ids)) {
    return initialValues.application_ids.map((id) => Number(id));
  }
  if (Array.isArray(initialValues?.linkedApplications)) {
    return initialValues.linkedApplications.map((app) => Number(app.id));
  }
  return [];
}

export function ContactForm({
  applications = [],
  initialValues = null,
  onSubmit,
  onCancel,
  submitLabel = 'Save Contact',
  submitting = false,
  isSubmitting = false,
  serverError = null,
}) {
  const busy = submitting || isSubmitting;
  const isEditing = Boolean(initialValues?.id);

  const [values, setValues] = useState(() => buildInitialState(initialValues));
  const [selectedAppIds, setSelectedAppIds] = useState(() =>
    extractInitialAppIds(initialValues)
  );
  const [appsModified, setAppsModified] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    setValues(buildInitialState(initialValues));
    setSelectedAppIds(extractInitialAppIds(initialValues));
    setAppsModified(false);
    setFieldErrors({});
  }, [initialValues]);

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

  const toggleApplication = (appId) => {
    const idNum = Number(appId);
    setAppsModified(true);
    setSelectedAppIds((prev) =>
      prev.includes(idNum) ? prev.filter((item) => item !== idNum) : [...prev, idNum]
    );
  };

  const validate = () => {
    const errors = {};
    const name = values.name.trim();
    const company = values.company.trim();
    const designation = values.designation.trim();
    const email = values.email.trim();
    const phone = values.phone.trim();
    const linkedin = values.linkedin_url.trim();
    const followUp = values.next_follow_up_date.trim();

    if (!name) {
      errors.name = 'Contact name is required';
    } else if (name.length > 150) {
      errors.name = 'Name must be 150 characters or fewer';
    }

    if (!company) {
      errors.company = 'Company is required';
    } else if (company.length > 150) {
      errors.company = 'Company must be 150 characters or fewer';
    }

    if (designation.length > 120) {
      errors.designation = 'Designation must be 120 characters or fewer';
    }

    if (email && !isValidEmail(email)) {
      errors.email = 'Please enter a valid email address';
    }

    if (phone.length > 40) {
      errors.phone = 'Phone must be 40 characters or fewer';
    }

    if (linkedin && !isValidHttpUrl(linkedin)) {
      errors.linkedin_url = 'Enter a valid http:// or https:// LinkedIn URL';
    }

    if (!CONTACT_STATUSES.includes(values.status)) {
      errors.status = 'Select a valid contact status';
    }

    if (followUp && !isValidIsoDate(followUp)) {
      errors.next_follow_up_date = 'Follow-up date must be a valid YYYY-MM-DD date';
    }

    if (values.notes.length > 5000) {
      errors.notes = 'Notes must be 5000 characters or fewer';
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
      name: values.name.trim(),
      company: values.company.trim(),
      designation: values.designation.trim(),
      email: values.email.trim(),
      phone: values.phone.trim(),
      linkedin_url: values.linkedin_url.trim(),
      status: values.status,
      next_follow_up_date: values.next_follow_up_date.trim() || null,
      notes: values.notes.trim(),
    };

    if ((isEditing && appsModified) || (!isEditing && selectedAppIds.length > 0)) {
      payload.application_ids = selectedAppIds;
    }

    await onSubmit(payload);
  };

  return (
    <form className="form-stack" onSubmit={handleSubmit} noValidate>
      {serverError?.message ? (
        <div className="alert alert-error" role="alert">
          {serverError.message}
        </div>
      ) : null}

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="contact-name" className="label">
            Name *
          </label>
          <input
            id="contact-name"
            name="name"
            type="text"
            className="input"
            value={values.name}
            onChange={handleChange}
            placeholder="e.g. Jordan Lee"
            required
          />
          {fieldErrors.name ? <span className="form-error">{fieldErrors.name}</span> : null}
        </div>

        <div className="form-group">
          <label htmlFor="contact-company" className="label">
            Company *
          </label>
          <input
            id="contact-company"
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
      </div>

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="contact-designation" className="label">
            Designation / Role
          </label>
          <input
            id="contact-designation"
            name="designation"
            type="text"
            className="input"
            value={values.designation}
            onChange={handleChange}
            placeholder="e.g. Technical Recruiter"
          />
          {fieldErrors.designation ? (
            <span className="form-error">{fieldErrors.designation}</span>
          ) : null}
        </div>

        <div className="form-group">
          <label htmlFor="contact-status" className="label">
            Relationship Status
          </label>
          <select
            id="contact-status"
            name="status"
            className="select"
            value={values.status}
            onChange={handleChange}
          >
            {CONTACT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {CONTACT_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
          {fieldErrors.status ? <span className="form-error">{fieldErrors.status}</span> : null}
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="contact-email" className="label">
            Email
          </label>
          <input
            id="contact-email"
            name="email"
            type="email"
            className="input"
            value={values.email}
            onChange={handleChange}
            placeholder="jordan@acme.example"
          />
          {fieldErrors.email ? <span className="form-error">{fieldErrors.email}</span> : null}
        </div>

        <div className="form-group">
          <label htmlFor="contact-phone" className="label">
            Phone
          </label>
          <input
            id="contact-phone"
            name="phone"
            type="tel"
            className="input"
            value={values.phone}
            onChange={handleChange}
            placeholder="+1 555-0199"
          />
          {fieldErrors.phone ? <span className="form-error">{fieldErrors.phone}</span> : null}
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="contact-linkedin" className="label">
            LinkedIn URL
          </label>
          <input
            id="contact-linkedin"
            name="linkedin_url"
            type="url"
            className="input"
            value={values.linkedin_url}
            onChange={handleChange}
            placeholder="https://linkedin.com/in/jordan-lee"
          />
          {fieldErrors.linkedin_url ? (
            <span className="form-error">{fieldErrors.linkedin_url}</span>
          ) : null}
        </div>

        <div className="form-group">
          <label htmlFor="contact-followup" className="label">
            Next Follow-Up Date
          </label>
          <input
            id="contact-followup"
            name="next_follow_up_date"
            type="date"
            className="input"
            value={values.next_follow_up_date}
            onChange={handleChange}
          />
          {fieldErrors.next_follow_up_date ? (
            <span className="form-error">{fieldErrors.next_follow_up_date}</span>
          ) : (
            <span className="form-hint">Schedules an automatic reminder for you at 09:00.</span>
          )}
        </div>
      </div>

      <div className="form-group">
        <label htmlFor="contact-notes" className="label">
          Notes
        </label>
        <textarea
          id="contact-notes"
          name="notes"
          className="textarea"
          value={values.notes}
          onChange={handleChange}
          placeholder="Context from outreach, mutual connections, referral notes..."
        />
        {fieldErrors.notes ? <span className="form-error">{fieldErrors.notes}</span> : null}
      </div>

      {applications.length > 0 ? (
        <div className="form-group">
          <span className="label">Linked Job Applications (Optional)</span>
          <div className="checklist-list">
            {applications.map((app) => {
              const checked = selectedAppIds.includes(Number(app.id));
              return (
                <label key={app.id} className="checklist-item" style={{ cursor: 'pointer' }}>
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleApplication(app.id)}
                    />
                    <span>
                      {app.company} — {app.role_title}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="flex justify-end gap-3 mt-2">
        {onCancel ? (
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
