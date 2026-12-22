import { useEffect, useState } from 'react';
import { extractFieldErrors } from '../../api/client.js';
import { Modal } from '../common/Modal.jsx';

export const ALLOWED_DOCUMENT_EXTENSIONS = ['.pdf', '.docx', '.txt', '.md'];
export const MAX_DOCUMENT_SIZE_BYTES = 5 * 1024 * 1024;

export function validateDocumentFile(file) {
  if (!file) {
    return 'Please select a file to upload';
  }
  const lowerName = String(file.name || '').toLowerCase();
  const hasAllowedExt = ALLOWED_DOCUMENT_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!hasAllowedExt) {
    return 'Only .pdf, .docx, .txt, and .md files are allowed';
  }
  if (file.size <= 0) {
    return 'Selected file cannot be empty';
  }
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    return 'File size must be 5 MB or smaller';
  }
  return '';
}

export function DocumentUploadModal({
  isOpen,
  onClose,
  onSubmit,
  submitting = false,
  serverError = null,
}) {
  const [documentType, setDocumentType] = useState('resume');
  const [name, setName] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [versionNote, setVersionNote] = useState('');
  const [file, setFile] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (isOpen) {
      setDocumentType('resume');
      setName('');
      setIsDefault(false);
      setVersionNote('');
      setFile(null);
      setFieldErrors({});
    }
  }, [isOpen]);

  useEffect(() => {
    if (serverError) {
      const mapped = extractFieldErrors(serverError);
      if (Object.keys(mapped).length > 0) {
        setFieldErrors((prev) => ({ ...prev, ...mapped }));
      }
    }
  }, [serverError]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errors = {};

    const fileError = validateDocumentFile(file);
    if (fileError) {
      errors.file = fileError;
    }

    if (name.trim().length > 150) {
      errors.name = 'Document name must be 150 characters or fewer';
    }

    if (versionNote.trim().length > 500) {
      errors.version_note = 'Version note must be 500 characters or fewer';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('document_type', documentType);
    if (name.trim()) {
      formData.append('name', name.trim());
    }
    if (documentType === 'resume') {
      formData.append('is_default', isDefault ? 'true' : 'false');
    }
    if (versionNote.trim()) {
      formData.append('version_note', versionNote.trim());
    }

    await onSubmit(formData);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose?.()}
      title="Upload Document"
    >
      <form className="form-stack" onSubmit={handleSubmit} noValidate>
        {serverError?.message ? (
          <div className="alert alert-error" role="alert">
            {serverError.message}
          </div>
        ) : null}

        <div className="form-row">
          <div className="form-group">
            <label htmlFor="doc-upload-type" className="label">
              Document Type *
            </label>
            <select
              id="doc-upload-type"
              className="select"
              value={documentType}
              onChange={(e) => {
                const nextType = e.target.value;
                setDocumentType(nextType);
                if (nextType !== 'resume') {
                  setIsDefault(false);
                }
              }}
            >
              <option value="resume">Resume</option>
              <option value="cover_letter">Cover Letter</option>
            </select>
            {fieldErrors.document_type ? (
              <span className="form-error">{fieldErrors.document_type}</span>
            ) : null}
          </div>

          <div className="form-group">
            <label htmlFor="doc-upload-name" className="label">
              Display Name
            </label>
            <input
              id="doc-upload-name"
              type="text"
              className="input"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (fieldErrors.name) {
                  setFieldErrors((prev) => ({ ...prev, name: '' }));
                }
              }}
              placeholder="e.g. Senior Backend Resume"
            />
            {fieldErrors.name ? (
              <span className="form-error">{fieldErrors.name}</span>
            ) : (
              <span className="form-hint">Optional; defaults to filename.</span>
            )}
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="doc-upload-file" className="label">
            Document File *
          </label>
          <div className="document-dropzone">
            <input
              id="doc-upload-file"
              type="file"
              accept=".pdf,.docx,.txt,.md"
              onChange={(e) => {
                const selected = e.target.files?.[0] || null;
                setFile(selected);
                setFieldErrors((prev) => ({ ...prev, file: '' }));
              }}
            />
            <span className="text-xs text-muted">
              Allowed formats: PDF, DOCX, TXT, MD (max 5 MB)
            </span>
          </div>
          {fieldErrors.file ? <span className="form-error">{fieldErrors.file}</span> : null}
        </div>

        <div className="form-group">
          <label htmlFor="doc-upload-note" className="label">
            Version Note
          </label>
          <input
            id="doc-upload-note"
            type="text"
            className="input"
            value={versionNote}
            onChange={(e) => {
              setVersionNote(e.target.value);
              if (fieldErrors.version_note) {
                setFieldErrors((prev) => ({ ...prev, version_note: '' }));
              }
            }}
            placeholder="e.g. Tailored for platform engineering roles"
          />
          {fieldErrors.version_note ? (
            <span className="form-error">{fieldErrors.version_note}</span>
          ) : null}
        </div>

        {documentType === 'resume' ? (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
            />
            <span>Set as my default resume</span>
          </label>
        ) : null}

        <div className="flex justify-end gap-3 mt-2">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Uploading...' : 'Upload Document'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
