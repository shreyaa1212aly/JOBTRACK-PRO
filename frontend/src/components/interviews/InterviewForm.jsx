import { useEffect, useState } from 'react';
import { extractFieldErrors } from '../../api/client.js';

export const INTERVIEW_TYPES = ['phone', 'video', 'technical', 'behavioral', 'hr', 'final'];
export const INTERVIEW_STATUSES = ['upcoming', 'completed', 'missed', 'cancelled'];

export const INTERVIEW_TYPE_LABELS = {
  phone: 'Phone Screen',
  video: 'Video Call',
  technical: 'Technical',
  behavioral: 'Behavioral',
  hr: 'HR Screen',
  final: 'Final Round',
};

export const INTERVIEW_STATUS_LABELS = {
  upcoming: 'Upcoming',
  completed: 'Completed',
  missed: 'Missed',
  cancelled: 'Cancelled',
};

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isValidTime24(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function buildInitialState(initialValues, initialApplicationId, applications) {
  const defaultAppId =
    initialApplicationId != null
      ? String(initialApplicationId)
      : initialValues?.application_id != null
        ? String(initialValues.application_id)
        : applications?.[0]?.id != null
          ? String(applications[0].id)
          : '';

  const checklist = Array.isArray(initialValues?.prep_checklist)
    ? initialValues.prep_checklist.map((item, index) => ({
        id: String(item.id || `prep-${index + 1}`),
        label: String(item.label || ''),
        done: Boolean(item.done),
      }))
    : [];

  return {
    application_id: defaultAppId,
    interview_type: initialValues?.interview_type || 'technical',
    status: initialValues?.status || 'upcoming',
    scheduled_date: initialValues?.scheduled_date || '',
    scheduled_time: initialValues?.scheduled_time || '10:00',
    duration_minutes:
      initialValues?.duration_minutes != null ? String(initialValues.duration_minutes) : '45',
    location_or_link: initialValues?.location_or_link || '',
    interviewer_name: initialValues?.interviewer_name || '',
    prep_checklist: checklist,
    questions: initialValues?.questions || '',
    feedback: initialValues?.feedback || '',
    notes: initialValues?.notes || '',
  };
}

export function InterviewForm({
  applications = [],
  initialValues = null,
  initialApplicationId = null,
  onSubmit,
  onCancel,
  submitLabel = 'Save Interview',
  serverError = null,
  fieldErrors: externalFieldErrors = null,
  submitting = false,
  isSubmitting = false,
}) {
  const busy = submitting || isSubmitting;
  const [values, setValues] = useState(() =>
    buildInitialState(initialValues, initialApplicationId, applications)
  );
  const [newChecklistLabel, setNewChecklistLabel] = useState('');
  const [checklistError, setChecklistError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    setValues(buildInitialState(initialValues, initialApplicationId, applications));
    setFieldErrors({});
    setChecklistError('');
    setNewChecklistLabel('');
  }, [initialValues, initialApplicationId]);

  useEffect(() => {
    if (!values.application_id && applications.length > 0 && initialApplicationId == null) {
      setValues((prev) => ({ ...prev, application_id: String(applications[0].id) }));
    }
  }, [applications, initialApplicationId, values.application_id]);

  useEffect(() => {
    const merged = {
      ...extractFieldErrors(serverError),
      ...(externalFieldErrors || {}),
    };
    if (Object.keys(merged).length > 0) {
      setFieldErrors((prev) => ({ ...prev, ...merged }));
    }
  }, [serverError, externalFieldErrors]);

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

  const handleAddChecklistItem = () => {
    const label = newChecklistLabel.trim();
    if (!label) {
      setChecklistError('Enter a preparation task before adding');
      return;
    }
    if (label.length > 200) {
      setChecklistError('Checklist item must be 200 characters or fewer');
      return;
    }
    if (values.prep_checklist.length >= 50) {
      setChecklistError('Maximum of 50 checklist items reached');
      return;
    }

    const id = `prep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setValues((prev) => ({
      ...prev,
      prep_checklist: [...prev.prep_checklist, { id, label, done: false }],
    }));
    setNewChecklistLabel('');
    setChecklistError('');
  };

  const handleToggleChecklistItem = (id) => {
    setValues((prev) => ({
      ...prev,
      prep_checklist: prev.prep_checklist.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item
      ),
    }));
  };

  const handleRemoveChecklistItem = (id) => {
    setValues((prev) => ({
      ...prev,
      prep_checklist: prev.prep_checklist.filter((item) => item.id !== id),
    }));
  };

  const validate = () => {
    const errors = {};
    const appIdNum = Number(values.application_id);
    if (!values.application_id || !Number.isInteger(appIdNum) || appIdNum <= 0) {
      errors.application_id = 'Please select a job application';
    }

    if (!INTERVIEW_TYPES.includes(values.interview_type)) {
      errors.interview_type = 'Select a valid interview type';
    }

    if (!INTERVIEW_STATUSES.includes(values.status)) {
      errors.status = 'Select a valid interview status';
    }

    if (!values.scheduled_date || !isValidIsoDate(values.scheduled_date.trim())) {
      errors.scheduled_date = 'Enter a valid YYYY-MM-DD interview date';
    }

    if (!values.scheduled_time || !isValidTime24(values.scheduled_time.trim())) {
      errors.scheduled_time = 'Enter a valid 24-hour HH:MM time';
    }

    const durationNum = Number(values.duration_minutes);
    if (!Number.isInteger(durationNum) || durationNum < 5 || durationNum > 480) {
      errors.duration_minutes = 'Duration must be a whole number between 5 and 480 minutes';
    }

    if (values.interviewer_name.trim().length > 150) {
      errors.interviewer_name = 'Interviewer name must be 150 characters or fewer';
    }

    if (values.location_or_link.trim().length > 500) {
      errors.location_or_link = 'Location or link must be 500 characters or fewer';
    }

    if (values.questions.length > 5000) {
      errors.questions = 'Questions must be 5000 characters or fewer';
    }

    if (values.feedback.length > 5000) {
      errors.feedback = 'Feedback must be 5000 characters or fewer';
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
      application_id: Number(values.application_id),
      interview_type: values.interview_type,
      status: values.status,
      scheduled_date: values.scheduled_date.trim(),
      scheduled_time: values.scheduled_time.trim(),
      duration_minutes: Number(values.duration_minutes),
      location_or_link: values.location_or_link.trim(),
      interviewer_name: values.interviewer_name.trim(),
      prep_checklist: values.prep_checklist.map((item) => ({
        id: item.id,
        label: item.label.trim(),
        done: Boolean(item.done),
      })),
      questions: values.questions,
      feedback: values.feedback,
      notes: values.notes,
    };

    await onSubmit(payload);
  };

  const lockedApp = initialApplicationId != null;
  const appOptions = [...applications];
  if (
    initialValues?.application_id &&
    !appOptions.some((app) => String(app.id) === String(initialValues.application_id))
  ) {
    appOptions.unshift({
      id: initialValues.application_id,
      company: initialValues.company || 'Application',
      role_title: initialValues.role_title || `#${initialValues.application_id}`,
    });
  }

  return (
    <form className="form-stack" onSubmit={handleSubmit} noValidate>
      {serverError?.message ? (
        <div className="alert alert-error" role="alert">
          {serverError.message}
        </div>
      ) : null}

      <div className="form-group">
        <label htmlFor="interview-application" className="label">
          Job Application *
        </label>
        <select
          id="interview-application"
          name="application_id"
          className="select"
          value={values.application_id}
          onChange={handleChange}
          disabled={lockedApp || appOptions.length === 0}
          required
        >
          {appOptions.length === 0 ? (
            <option value="">No applications available — add an application first</option>
          ) : (
            appOptions.map((app) => (
              <option key={app.id} value={String(app.id)}>
                {app.company} — {app.role_title}
              </option>
            ))
          )}
        </select>
        {fieldErrors.application_id ? (
          <span className="form-error">{fieldErrors.application_id}</span>
        ) : null}
      </div>

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="interview-type" className="label">
            Interview Type *
          </label>
          <select
            id="interview-type"
            name="interview_type"
            className="select"
            value={values.interview_type}
            onChange={handleChange}
          >
            {INTERVIEW_TYPES.map((type) => (
              <option key={type} value={type}>
                {INTERVIEW_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
          {fieldErrors.interview_type ? (
            <span className="form-error">{fieldErrors.interview_type}</span>
          ) : null}
        </div>

        <div className="form-group">
          <label htmlFor="interview-status" className="label">
            Status
          </label>
          <select
            id="interview-status"
            name="status"
            className="select"
            value={values.status}
            onChange={handleChange}
          >
            {INTERVIEW_STATUSES.map((status) => (
              <option key={status} value={status}>
                {INTERVIEW_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
          {fieldErrors.status ? <span className="form-error">{fieldErrors.status}</span> : null}
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="interview-date" className="label">
            Date *
          </label>
          <input
            id="interview-date"
            name="scheduled_date"
            type="date"
            className="input"
            value={values.scheduled_date}
            onChange={handleChange}
            required
          />
          {fieldErrors.scheduled_date ? (
            <span className="form-error">{fieldErrors.scheduled_date}</span>
          ) : null}
        </div>

        <div className="form-group">
          <label htmlFor="interview-time" className="label">
            Time *
          </label>
          <input
            id="interview-time"
            name="scheduled_time"
            type="time"
            className="input"
            value={values.scheduled_time}
            onChange={handleChange}
            required
          />
          {fieldErrors.scheduled_time ? (
            <span className="form-error">{fieldErrors.scheduled_time}</span>
          ) : null}
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="interview-duration" className="label">
            Duration (minutes)
          </label>
          <input
            id="interview-duration"
            name="duration_minutes"
            type="number"
            min="5"
            max="480"
            step="5"
            className="input"
            value={values.duration_minutes}
            onChange={handleChange}
          />
          {fieldErrors.duration_minutes ? (
            <span className="form-error">{fieldErrors.duration_minutes}</span>
          ) : null}
        </div>

        <div className="form-group">
          <label htmlFor="interview-interviewer" className="label">
            Interviewer Name
          </label>
          <input
            id="interview-interviewer"
            name="interviewer_name"
            type="text"
            className="input"
            value={values.interviewer_name}
            onChange={handleChange}
            placeholder="e.g. Jordan Lee, Staff Engineer"
          />
          {fieldErrors.interviewer_name ? (
            <span className="form-error">{fieldErrors.interviewer_name}</span>
          ) : null}
        </div>
      </div>

      <div className="form-group">
        <label htmlFor="interview-location" className="label">
          Meeting Link or Location
        </label>
        <input
          id="interview-location"
          name="location_or_link"
          type="text"
          className="input"
          value={values.location_or_link}
          onChange={handleChange}
          placeholder="https://meet.example.com/room or 123 Main St, Suite 400"
        />
        {fieldErrors.location_or_link ? (
          <span className="form-error">{fieldErrors.location_or_link}</span>
        ) : null}
      </div>

      <div className="form-group">
        <label htmlFor="interview-checklist-input" className="label">
          Prep Checklist
        </label>
        <div className="flex gap-2">
          <input
            id="interview-checklist-input"
            type="text"
            className="input"
            value={newChecklistLabel}
            onChange={(e) => {
              setNewChecklistLabel(e.target.value);
              if (checklistError) setChecklistError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddChecklistItem();
              }
            }}
            placeholder="Add a prep item (e.g. Review system design notes)"
          />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleAddChecklistItem}
          >
            Add Item
          </button>
        </div>
        {checklistError ? <span className="form-error">{checklistError}</span> : null}

        {values.prep_checklist.length > 0 ? (
          <ul className="checklist-list mt-2">
            {values.prep_checklist.map((item) => (
              <li
                key={item.id}
                className={`checklist-item ${item.done ? 'checklist-item-done' : ''}`}
              >
                <label>
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={() => handleToggleChecklistItem(item.id)}
                  />
                  <span>{item.label}</span>
                </label>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm text-danger"
                  onClick={() => handleRemoveChecklistItem(item.id)}
                  aria-label={`Remove ${item.label}`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="form-group">
        <label htmlFor="interview-questions" className="label">
          Questions to Ask / Topics
        </label>
        <textarea
          id="interview-questions"
          name="questions"
          className="textarea"
          value={values.questions}
          onChange={handleChange}
          placeholder="Questions for the interviewer, technical focus areas..."
        />
        {fieldErrors.questions ? <span className="form-error">{fieldErrors.questions}</span> : null}
      </div>

      <div className="form-group">
        <label htmlFor="interview-feedback" className="label">
          Interview Feedback &amp; Reflection
        </label>
        <textarea
          id="interview-feedback"
          name="feedback"
          className="textarea"
          value={values.feedback}
          onChange={handleChange}
          placeholder="How did the round go? Follow-ups or feedback received..."
        />
        {fieldErrors.feedback ? <span className="form-error">{fieldErrors.feedback}</span> : null}
      </div>

      <div className="form-group">
        <label htmlFor="interview-notes" className="label">
          Notes
        </label>
        <textarea
          id="interview-notes"
          name="notes"
          className="textarea"
          value={values.notes}
          onChange={handleChange}
          placeholder="Recruiter details, logistics, reminders..."
        />
        {fieldErrors.notes ? <span className="form-error">{fieldErrors.notes}</span> : null}
      </div>

      <div className="flex justify-end gap-3 mt-2">
        {onCancel ? (
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        ) : null}
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy || appOptions.length === 0}
        >
          {busy ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
