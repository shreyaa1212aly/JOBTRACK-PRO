import { useEffect, useState } from 'react';
import { extractFieldErrors } from '../../api/client.js';
import { Modal } from '../common/Modal.jsx';
import { validateDocumentFile } from './DocumentUploadModal.jsx';

export function DocumentVersionModal({
  isOpen,
  documentItem,
  onClose,
  onSubmit,
  submitting = false,
  serverError = null,
}) {
  const [file, setFile] = useState(null);
  const [versionNote, setVersionNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (isOpen) {
      setFile(null);
      setVersionNote('');
      setFieldErrors({});
    }
  }, [isOpen, documentItem?.id]);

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

    if (versionNote.trim().length > 500) {
      errors.version_note = 'Version note must be 500 characters or fewer';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    if (versionNote.trim()) {
      formData.append('version_note', versionNote.trim());
    }

    await onSubmit(formData);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose?.()}
      title={
        documentItem
          ? `Upload New Version — ${documentItem.name} (v${(documentItem.current_version || 1) + 1})`
          : 'Upload New Version'
      }
    >
      <form className="form-stack" onSubmit={handleSubmit} noValidate>
        {serverError?.message ? (
          <div className="alert alert-error" role="alert">
            {serverError.message}
          </div>
        ) : null}

        <div className="form-group">
          <label htmlFor="doc-version-file" className="label">
            Updated File *
          </label>
          <div className="document-dropzone">
            <input
              id="doc-version-file"
              type="file"
              accept=".pdf,.docx,.txt,.md"
              onChange={(e) => {
                const selected = e.target.files?.[0] || null;
                setFile(selected);
                setFieldErrors((prev) => ({ ...prev, file: '' }));
              }}
            />
            <span className="text-xs text-muted">
              Allowed formats: PDF, DOCX, TXT, MD (max 5 MB). Existing application links stay intact.
            </span>
          </div>
          {fieldErrors.file ? <span className="form-error">{fieldErrors.file}</span> : null}
        </div>

        <div className="form-group">
          <label htmlFor="doc-version-note" className="label">
            Version Note
          </label>
          <input
            id="doc-version-note"
            type="text"
            className="input"
            value={versionNote}
            onChange={(e) => {
              setVersionNote(e.target.value);
              if (fieldErrors.version_note) {
                setFieldErrors((prev) => ({ ...prev, version_note: '' }));
              }
            }}
            placeholder="e.g. Updated metrics and Q4 projects"
          />
          {fieldErrors.version_note ? (
            <span className="form-error">{fieldErrors.version_note}</span>
          ) : null}
        </div>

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
            {submitting ? 'Uploading...' : 'Upload New Version'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
