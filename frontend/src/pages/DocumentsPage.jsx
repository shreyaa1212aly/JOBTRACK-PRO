import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { documentsApi } from '../api/client.js';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/EmptyState.jsx';
import { GlowCard } from '../components/common/GlowCard.jsx';
import { Modal } from '../components/common/Modal.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { DocumentUploadModal } from '../components/documents/DocumentUploadModal.jsx';
import { DocumentVersionModal } from '../components/documents/DocumentVersionModal.jsx';

function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString();
}

function triggerBrowserDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DocumentsPage() {
  const toast = useToast();
  const [documents, setDocuments] = useState([]);
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);

  const [detailDoc, setDetailDoc] = useState(null);
  const [detailVersions, setDetailVersions] = useState([]);
  const [detailLinkedApps, setDetailLinkedApps] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [versionModalDoc, setVersionModalDoc] = useState(null);
  const [uploadingVersion, setUploadingVersion] = useState(false);
  const [versionUploadError, setVersionUploadError] = useState(null);

  const [renamingDoc, setRenamingDoc] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState('');
  const [renaming, setRenaming] = useState(false);

  const [deletingDoc, setDeletingDoc] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [busyDocId, setBusyDocId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [search]);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await documentsApi.list({
        document_type: typeFilter,
        search: debouncedSearch,
      });
      setDocuments(res.documents || []);
    } catch (err) {
      setError(err?.message || 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, debouncedSearch]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const openVersionsDrawer = async (doc) => {
    setDetailDoc(doc);
    setDetailVersions([]);
    setDetailLinkedApps([]);
    setDetailError('');
    setLoadingDetail(true);
    try {
      const res = await documentsApi.getById(doc.id);
      setDetailDoc(res.document || doc);
      setDetailVersions(res.versions || []);
      setDetailLinkedApps(res.linkedApplications || []);
    } catch (err) {
      setDetailError(err?.message || 'Failed to load document version history');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleUploadSubmit = async (formData) => {
    setUploading(true);
    setUploadError(null);
    const toastId = toast.loading('Uploading document...');
    try {
      await documentsApi.upload(formData);
      setUploadOpen(false);
      toast.update(toastId, { type: 'success', message: 'Document uploaded' });
      await loadDocuments();
    } catch (err) {
      setUploadError(err);
      toast.update(toastId, {
        type: 'error',
        message: err?.message || 'Failed to upload document',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleUploadVersionSubmit = async (formData) => {
    if (!versionModalDoc) return;
    setUploadingVersion(true);
    setVersionUploadError(null);
    const toastId = toast.loading('Uploading new version...');
    try {
      const targetId = versionModalDoc.id;
      const res = await documentsApi.uploadVersion(targetId, formData);
      setVersionModalDoc(null);
      toast.update(toastId, { type: 'success', message: 'Document version uploaded' });
      await loadDocuments();
      if (detailDoc?.id === targetId) {
        setDetailDoc(res.document || detailDoc);
        setDetailVersions(res.versions || []);
      }
    } catch (err) {
      setVersionUploadError(err);
      toast.update(toastId, {
        type: 'error',
        message: err?.message || 'Failed to upload version',
      });
    } finally {
      setUploadingVersion(false);
    }
  };

  const handleSetDefault = async (doc) => {
    setBusyDocId(doc.id);
    setError('');
    const toastId = toast.loading('Updating default resume...');
    try {
      await documentsApi.setDefault(doc.id);
      toast.update(toastId, { type: 'success', message: 'Default resume updated' });
      await loadDocuments();
      if (detailDoc?.id === doc.id) {
        setDetailDoc((prev) => (prev ? { ...prev, is_default: true } : prev));
      }
    } catch (err) {
      setError(err?.message || 'Failed to set default resume');
      toast.update(toastId, {
        type: 'error',
        message: err?.message || 'Failed to set default resume',
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDownload = async (docId, version = undefined) => {
    setBusyDocId(docId);
    setError('');
    try {
      const { blob, filename } = await documentsApi.downloadBlob(docId, version);
      triggerBrowserDownload(blob, filename);
      toast.success('Document downloaded', filename);
    } catch (err) {
      setError(err?.message || 'Failed to download document');
      toast.error(err?.message || 'Failed to download document');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleRenameSubmit = async (e) => {
    e.preventDefault();
    if (!renamingDoc) return;
    const trimmed = renameValue.trim();
    if (!trimmed || trimmed.length > 150) {
      setRenameError('Document name must be between 1 and 150 characters');
      return;
    }
    setRenaming(true);
    setRenameError('');
    try {
      const res = await documentsApi.update(renamingDoc.id, { name: trimmed });
      setRenamingDoc(null);
      toast.success('Document renamed');
      await loadDocuments();
      if (detailDoc?.id === res.document?.id) {
        setDetailDoc(res.document);
      }
    } catch (err) {
      setRenameError(err?.message || 'Failed to rename document');
    } finally {
      setRenaming(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingDoc) return;
    setDeleting(true);
    setError('');
    try {
      await documentsApi.remove(deletingDoc.id);
      if (detailDoc?.id === deletingDoc.id) {
        setDetailDoc(null);
      }
      setDeletingDoc(null);
      toast.success('Document deleted');
      await loadDocuments();
    } catch (err) {
      setError(err?.message || 'Failed to delete document');
      toast.error(err?.message || 'Failed to delete document');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Documents</h1>
          <p className="page-subtitle">
            Manage resumes, cover letters, version history, and application attachments (
            {documents.length} total)
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setUploadError(null);
              setUploadOpen(true);
            }}
          >
            + Upload Document
          </button>
        </div>
      </div>

      <div className="card mb-4">
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <div className="document-tabs" role="tablist" aria-label="Document type filter">
            {[
              { value: '', label: 'All' },
              { value: 'resume', label: 'Resumes' },
              { value: 'cover_letter', label: 'Cover Letters' },
            ].map((tab) => (
              <button
                key={tab.value || 'all'}
                type="button"
                role="tab"
                aria-selected={typeFilter === tab.value}
                className={`document-tab ${typeFilter === tab.value ? 'active' : ''}`}
                onClick={() => setTypeFilter(tab.value)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="toolbar-group" style={{ flex: 1, justifyContent: 'flex-end' }}>
            <input
              type="search"
              className="input"
              aria-label="Search documents"
              placeholder="Search by document name or filename..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: '320px' }}
            />
          </div>
        </div>
      </div>

      <ErrorBanner message={error} onRetry={loadDocuments} />

      {loading ? (
        <div className="card">
          <LoadingState label="Loading documents..." />
        </div>
      ) : documents.length === 0 ? (
        <div className="card">
          <EmptyState
            title={debouncedSearch || typeFilter ? 'No matching documents' : 'No documents uploaded yet'}
            description={
              debouncedSearch || typeFilter
                ? 'Try clearing your search query or switching document type tabs.'
                : 'Upload your resumes and cover letters (PDF, DOCX, TXT, MD) to track versions and attach them to applications.'
            }
            action={
              debouncedSearch || typeFilter ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setSearch('');
                    setDebouncedSearch('');
                    setTypeFilter('');
                  }}
                >
                  Clear Filters
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setUploadError(null);
                    setUploadOpen(true);
                  }}
                >
                  + Upload First Document
                </button>
              )
            }
          />
        </div>
      ) : (
        <div className="document-grid">
          {documents.map((doc, idx) => {
            const latest = doc.latestVersion;
            return (
              <GlowCard as="article" key={doc.id} delayIndex={idx} className="document-card">
                <div className="document-card-header">
                  <div style={{ minWidth: 0 }}>
                    <h2 className="card-title truncate">{doc.name}</h2>
                    <div className="flex items-center gap-2 flex-wrap mt-2">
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
                        <span className="document-default-badge">Default Resume</span>
                      ) : null}
                      <span className="badge badge-saved mono">v{doc.current_version}</span>
                    </div>
                  </div>
                </div>

                <div className="document-card-meta">
                  {latest ? (
                    <>
                      <span className="truncate" title={latest.original_filename}>
                        File: <span className="mono">{latest.original_filename}</span>
                      </span>
                      <span>
                        Size: <span className="mono">{formatBytes(latest.file_size)}</span> · Updated{' '}
                        {formatDate(doc.updated_at)}
                      </span>
                    </>
                  ) : null}
                  <span>
                    Versions: <strong className="text-primary">{doc.versionsCount ?? 1}</strong> ·
                    Linked Applications:{' '}
                    <strong className="text-primary">{doc.linkedApplicationsCount ?? 0}</strong>
                  </span>
                </div>

                <div className="document-card-actions">
                  {doc.document_type === 'resume' && !doc.is_default ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busyDocId === doc.id}
                      onClick={() => handleSetDefault(doc)}
                    >
                      Set Default
                    </button>
                  ) : null}

                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openVersionsDrawer(doc)}
                  >
                    Versions ({doc.versionsCount ?? doc.current_version ?? 1})
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={busyDocId === doc.id}
                    onClick={() => handleDownload(doc.id)}
                  >
                    Download
                  </button>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setRenamingDoc(doc);
                      setRenameValue(doc.name);
                      setRenameError('');
                    }}
                  >
                    Rename
                  </button>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm text-danger"
                    onClick={() => setDeletingDoc(doc)}
                  >
                    Delete
                  </button>
                </div>
              </GlowCard>
            );
          })}
        </div>
      )}

      <DocumentUploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onSubmit={handleUploadSubmit}
        submitting={uploading}
        serverError={uploadError}
      />

      <DocumentVersionModal
        isOpen={Boolean(versionModalDoc)}
        documentItem={versionModalDoc}
        onClose={() => setVersionModalDoc(null)}
        onSubmit={handleUploadVersionSubmit}
        submitting={uploadingVersion}
        serverError={versionUploadError}
      />

      <Modal
        isOpen={Boolean(detailDoc)}
        onClose={() => setDetailDoc(null)}
        title={detailDoc ? `Version History — ${detailDoc.name}` : 'Version History'}
        footer={
          detailDoc ? (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setDetailDoc(null)}
              >
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setVersionUploadError(null);
                  setVersionModalDoc(detailDoc);
                }}
              >
                + Upload New Version
              </button>
            </>
          ) : null
        }
      >
        {detailDoc ? (
          <div className="form-stack">
            <ErrorBanner message={detailError} />
            {loadingDetail ? (
              <LoadingState label="Loading version history..." />
            ) : (
              <>
                <div>
                  <div className="label mb-2">Versions ({detailVersions.length})</div>
                  {detailVersions.length === 0 ? (
                    <p className="text-xs text-muted">No versions available.</p>
                  ) : (
                    <ul className="version-list">
                      {detailVersions.map((ver) => {
                        const isCurrent = ver.version_number === detailDoc.current_version;
                        return (
                          <li
                            key={ver.id}
                            className={`version-item ${isCurrent ? 'version-item-current' : ''}`}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="mono font-semibold text-sm">
                                  v{ver.version_number}
                                </span>
                                <span className="text-xs text-primary truncate">
                                  {ver.original_filename}
                                </span>
                                {isCurrent ? (
                                  <span className="document-default-badge">Current</span>
                                ) : null}
                              </div>
                              <div className="text-xs text-muted mt-1">
                                {formatBytes(ver.file_size)} · {formatDate(ver.created_at)}
                                {ver.version_note ? ` · ${ver.version_note}` : ''}
                              </div>
                            </div>

                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleDownload(detailDoc.id, ver.version_number)}
                            >
                              Download v{ver.version_number}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                <div>
                  <div className="label mb-2">
                    Linked Applications ({detailLinkedApps.length})
                  </div>
                  {detailLinkedApps.length === 0 ? (
                    <p className="text-xs text-muted">
                      Not linked to any job applications yet.
                    </p>
                  ) : (
                    <div className="doc-chip-list">
                      {detailLinkedApps.map((app) => (
                        <Link
                          key={app.id}
                          to={`/applications/${app.id}`}
                          className="doc-chip"
                          onClick={() => setDetailDoc(null)}
                        >
                          <span>
                            {app.company} — {app.role_title}
                          </span>
                          <StatusBadge status={app.status} />
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={Boolean(renamingDoc)}
        onClose={() => !renaming && setRenamingDoc(null)}
        title="Rename Document"
      >
        <form className="form-stack" onSubmit={handleRenameSubmit} noValidate>
          <div className="form-group">
            <label htmlFor="rename-doc-input" className="label">
              Document Name *
            </label>
            <input
              id="rename-doc-input"
              type="text"
              className="input"
              value={renameValue}
              onChange={(e) => {
                setRenameValue(e.target.value);
                setRenameError('');
              }}
              required
            />
            {renameError ? <span className="form-error">{renameError}</span> : null}
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setRenamingDoc(null)}
              disabled={renaming}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={renaming}>
              {renaming ? 'Saving...' : 'Save Name'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(deletingDoc)}
        onClose={() => !deleting && setDeletingDoc(null)}
        title="Delete Document"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDeletingDoc(null)}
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
              {deleting ? 'Deleting...' : 'Delete Document'}
            </button>
          </>
        }
      >
        <p className="text-sm text-secondary">
          Are you sure you want to delete <strong className="text-primary">{deletingDoc?.name}</strong>{' '}
          and all its uploaded versions? Any linked job applications will remain intact.
        </p>
      </Modal>
    </div>
  );
}
