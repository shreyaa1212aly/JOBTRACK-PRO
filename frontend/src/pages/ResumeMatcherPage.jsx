import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { applicationsApi, documentsApi, resumeMatcherApi } from '../api/client.js';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/EmptyState.jsx';
import { GlowCard } from '../components/common/GlowCard.jsx';
import { DocumentUploadModal } from '../components/documents/DocumentUploadModal.jsx';
import { BulletImprovementsCard } from '../components/resumeMatcher/BulletImprovementsCard.jsx';
import { KeywordBreakdownCard } from '../components/resumeMatcher/KeywordBreakdownCard.jsx';
import { MatchHistoryCard } from '../components/resumeMatcher/MatchHistoryCard.jsx';
import { MatchScoreCard } from '../components/resumeMatcher/MatchScoreCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export function ResumeMatcherPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialApplicationId = useMemo(() => {
    const raw = searchParams.get('applicationId');
    return raw && /^\d+$/.test(raw) ? raw : '';
  }, [searchParams]);

  const initialDocumentId = useMemo(() => {
    const raw = searchParams.get('documentId');
    return raw && /^\d+$/.test(raw) ? raw : '';
  }, [searchParams]);

  const [loadingInit, setLoadingInit] = useState(true);
  const [initError, setInitError] = useState('');
  const [providerStatus, setProviderStatus] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [applications, setApplications] = useState([]);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [documentId, setDocumentId] = useState(initialDocumentId);
  const [applicationId, setApplicationId] = useState(initialApplicationId);
  const [targetRole, setTargetRole] = useState(user?.target_role || '');
  const [companyName, setCompanyName] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [validationError, setValidationError] = useState('');
  const [analyzeError, setAnalyzeError] = useState('');
  const [analyzing, setAnalyzing] = useState(false);

  const [activeAnalysis, setActiveAnalysis] = useState(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadError, setUploadError] = useState(null);

  const resumeDocuments = useMemo(
    () =>
      documents.filter((doc) => {
        const type = String(doc.document_type || '').toLowerCase();
        return !type || type === 'resume' || type === 'cv' || type === 'portfolio' || type === 'other';
      }),
    [documents]
  );

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await resumeMatcherApi.listAnalyses({ limit: 25 });
      setHistory(Array.isArray(res?.analyses) ? res.analyses : []);
    } catch (err) {
      toast.error('Failed to load match history', err.message || 'Please try again.');
    } finally {
      setHistoryLoading(false);
    }
  }, [toast]);

  const loadInitialData = useCallback(async () => {
    setLoadingInit(true);
    setInitError('');
    try {
      const [statusRes, docsRes, appsRes, historyRes] = await Promise.all([
        resumeMatcherApi.status(),
        documentsApi.list(),
        applicationsApi.list({ limit: 50, sort_by: 'updated_at', sort_order: 'desc' }),
        resumeMatcherApi.listAnalyses({ limit: 25 }),
      ]);

      const nextDocs = Array.isArray(docsRes?.documents) ? docsRes.documents : [];
      const nextApps = Array.isArray(appsRes?.applications) ? appsRes.applications : [];
      const nextHistory = Array.isArray(historyRes?.analyses) ? historyRes.analyses : [];

      setProviderStatus(statusRes || null);
      setDocuments(nextDocs);
      setApplications(nextApps);
      setHistory(nextHistory);

      if (!initialDocumentId && nextDocs.length > 0) {
        const preferredResume =
          nextDocs.find((d) => String(d.document_type || '').toLowerCase() === 'resume') ||
          nextDocs[0];
        setDocumentId((prev) => prev || String(preferredResume.id));
      }

      if (initialApplicationId) {
        const linkedApp = nextApps.find((a) => String(a.id) === String(initialApplicationId));
        if (linkedApp) {
          setTargetRole((prev) =>
            !prev || prev === user?.target_role ? linkedApp.role_title || prev : prev
          );
          setCompanyName((prev) => prev || linkedApp.company || '');
        }
      }

      if (nextHistory.length > 0) {
        setActiveAnalysis((prev) => prev || nextHistory[0]);
      }
    } catch (err) {
      setInitError(err.message || 'Unable to load AI Resume & Job Matcher.');
    } finally {
      setLoadingInit(false);
    }
  }, [initialApplicationId, initialDocumentId]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const handleApplicationChange = (e) => {
    const nextId = e.target.value;
    setApplicationId(nextId);
    if (nextId) {
      const app = applications.find((a) => String(a.id) === nextId);
      if (app) {
        if (!targetRole.trim() || targetRole === user?.target_role) {
          setTargetRole(app.role_title || '');
        }
        if (!companyName.trim()) {
          setCompanyName(app.company || '');
        }
      }
    }
  };

  const handleUploadSubmit = async (formData) => {
    setUploadingDoc(true);
    setUploadError(null);
    try {
      const res = await documentsApi.upload(formData);
      const uploaded = res?.document;
      if (uploaded) {
        const uploadedLabel =
          uploaded.latestVersion?.original_filename || uploaded.name || 'Resume document';
        setDocuments((prev) => [uploaded, ...prev]);
        setDocumentId(String(uploaded.id));
        toast.success('Resume uploaded', `${uploadedLabel} selected for matching.`);
      }
      setUploadOpen(false);
    } catch (err) {
      setUploadError(err);
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleAnalyze = async (e) => {
    e.preventDefault();
    if (!documentId) {
      setValidationError('Please select or upload a resume document first.');
      return;
    }
    const trimmedJd = jobDescription.trim();
    if (trimmedJd.length < 30 || trimmedJd.length > 6000) {
      setValidationError('Please paste a job description (30–6000 characters).');
      return;
    }

    setValidationError('');
    setAnalyzeError('');
    setAnalyzing(true);
    try {
      const payload = {
        document_id: Number(documentId),
        job_description: trimmedJd,
      };
      if (applicationId) payload.application_id = Number(applicationId);
      if (targetRole.trim()) payload.target_role = targetRole.trim();
      if (companyName.trim()) payload.company_name = companyName.trim();

      const res = await resumeMatcherApi.analyze(payload);
      if (res?.analysis) {
        setActiveAnalysis(res.analysis);
        setHistory((prev) => [
          res.analysis,
          ...prev.filter((item) => Number(item.id) !== Number(res.analysis.id)),
        ]);
        toast.success(
          'Resume match complete',
          `Estimated compatibility: ${res.analysis.compatibility_score}%`
        );
      }
    } catch (err) {
      const msg = err.message || 'Unable to analyze resume against job description.';
      setAnalyzeError(msg);
      toast.error('Match analysis failed', msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSelectHistory = async (id) => {
    try {
      const res = await resumeMatcherApi.getAnalysis(id);
      if (res?.analysis) {
        setActiveAnalysis(res.analysis);
      }
    } catch (err) {
      toast.error('Unable to open analysis', err.message || 'Please try again.');
    }
  };

  const handleDeleteHistory = async (id) => {
    try {
      await resumeMatcherApi.deleteAnalysis(id);
      setHistory((prev) => prev.filter((item) => Number(item.id) !== Number(id)));
      setActiveAnalysis((prev) => (prev && Number(prev.id) === Number(id) ? null : prev));
      toast.success('Analysis deleted', 'Removed from your match history.');
    } catch (err) {
      toast.error('Delete failed', err.message || 'Unable to delete analysis.');
    }
  };

  const handleOpenCopilot = (analysis) => {
    const query = new URLSearchParams();
    if (analysis.application_id) query.set('applicationId', String(analysis.application_id));
    if (analysis.document_id) query.set('documentId', String(analysis.document_id));
    const missingList = (analysis.missing_keywords || []).slice(0, 6).join(', ');
    navigate(`/copilot${query.toString() ? `?${query.toString()}` : ''}`, {
      state: {
        jobDescription: analysis.job_description,
        initialPrompt: `Help me tailor my resume (${analysis.resume_filename}) for ${
          analysis.target_role || 'this role'
        }. My estimated compatibility was ${analysis.compatibility_score}%. Key missing keywords: ${
          missingList || 'none listed'
        }.`,
      },
    });
  };

  const handlePracticeInterview = (analysis) => {
    const focusTopics = analysis.interview_prep_focus?.focus_topics || analysis.missing_keywords || [];
    const focusSummary = focusTopics.length
      ? `\n\nFocus especially on these skill gaps from my resume match: ${focusTopics.join(', ')}.`
      : '';
    const combinedJd = `${analysis.job_description || ''}${focusSummary}`.slice(0, 6000);

    navigate('/interview-trainer', {
      state: {
        prefill: {
          target_role: analysis.target_role || user?.target_role || '',
          interview_type: analysis.interview_prep_focus?.recommended_type || 'Technical',
          difficulty: analysis.interview_prep_focus?.suggested_difficulty || 'medium',
          application_id: analysis.application_id ? String(analysis.application_id) : '',
          document_id: analysis.document_id ? String(analysis.document_id) : '',
          job_description: combinedJd,
          sourceLabel: `Prefilled from Resume Match #${analysis.id} (${focusTopics.slice(0, 4).join(', ') || 'JD focus'})`,
        },
      },
    });
  };

  if (loadingInit) {
    return <LoadingState label="Loading AI Resume & Job Matcher..." />;
  }

  return (
    <div className="jt-matcher-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">AI Resume & Job Matcher</h1>
          <p className="page-subtitle">
            Compare your resume against any job description for keyword gaps, explainable alignment estimates, and tailored bullet improvements.
          </p>
        </div>
        <div className="page-actions">
          {providerStatus ? (
            <span
              className={`jt-copilot-badge ${
                providerStatus.configured ? '' : 'jt-trainer-badge--warn'
              }`}
            >
              <span className="jt-copilot-badge-dot" aria-hidden="true" />
              {providerStatus.configured
                ? `Gemini Ready · ${providerStatus.model}`
                : 'AI Provider Unconfigured'}
            </span>
          ) : null}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setUploadError(null);
              setUploadOpen(true);
            }}
          >
            Upload New Resume
          </button>
        </div>
      </div>

      <ErrorBanner message={initError} onRetry={loadInitialData} />

      {providerStatus && !providerStatus.configured ? (
        <div className="alert alert-warning" role="status">
          <strong>AI matching is currently unavailable:</strong>{' '}
          {providerStatus.reason || 'Configure GEMINI_API_KEY in backend/.env to enable AI resume matching.'}
        </div>
      ) : null}

      <div className="jt-matcher-layout">
        <div className="jt-matcher-main">
          <GlowCard as="section" tilt={false} className="card jt-matcher-form-card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Configure Resume Comparison</h2>
                <p className="card-subtitle">
                  Supports PDF, DOCX, TXT, and MD resumes stored in your Document Library.
                </p>
              </div>
            </div>

            <form className="jt-matcher-form" onSubmit={handleAnalyze} noValidate>
              <div className="jt-matcher-form-grid">
                <div className="form-group">
                  <label className="label" htmlFor="matcher-document">Select Resume</label>
                  <select
                    id="matcher-document"
                    className="select"
                    value={documentId}
                    onChange={(e) => setDocumentId(e.target.value)}
                  >
                    <option value="">Choose a resume document...</option>
                    {resumeDocuments.map((doc) => {
                      const fileLabel = doc.latestVersion?.original_filename;
                      const displayLabel =
                        fileLabel && doc.name && fileLabel !== doc.name
                          ? `${doc.name} — ${fileLabel}`
                          : doc.name || fileLabel || `Document #${doc.id}`;
                      return (
                        <option key={doc.id} value={String(doc.id)}>
                          {displayLabel} ({doc.document_type})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="form-group">
                  <label className="label" htmlFor="matcher-application">Link Job Application (Optional)</label>
                  <select
                    id="matcher-application"
                    className="select"
                    value={applicationId}
                    onChange={handleApplicationChange}
                  >
                    <option value="">None (standalone JD)</option>
                    {applications.map((app) => (
                      <option key={app.id} value={String(app.id)}>
                        {app.company} — {app.role_title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="label" htmlFor="matcher-role">Target Role</label>
                  <input
                    id="matcher-role"
                    className="input"
                    type="text"
                    placeholder="e.g. Senior Backend Engineer"
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    maxLength={120}
                  />
                </div>

                <div className="form-group">
                  <label className="label" htmlFor="matcher-company">Company Name (Optional)</label>
                  <input
                    id="matcher-company"
                    className="input"
                    type="text"
                    placeholder="e.g. Northwind Labs"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    maxLength={120}
                  />
                </div>
              </div>

              <div className="form-group">
                <div className="jt-matcher-label-row">
                  <label className="label" htmlFor="matcher-jd">Job Description</label>
                  <span className="jt-matcher-char-count">{jobDescription.trim().length} / 6000</span>
                </div>
                <textarea
                  id="matcher-jd"
                  className="textarea"
                  rows={7}
                  placeholder="Paste the full job description, required skills, and responsibilities here..."
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  maxLength={6000}
                />
              </div>

              {validationError ? (
                <div className="alert alert-error" role="alert">
                  {validationError}
                </div>
              ) : null}
              {analyzeError ? (
                <ErrorBanner message={analyzeError} />
              ) : null}

              <div className="jt-matcher-form-actions">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={analyzing}
                >
                  {analyzing ? 'Analyzing Resume & JD...' : 'Analyze Compatibility'}
                </button>
              </div>
            </form>
          </GlowCard>

          {activeAnalysis ? (
            <div className="jt-matcher-results-stack">
              <MatchScoreCard analysis={activeAnalysis} />
              <KeywordBreakdownCard analysis={activeAnalysis} />
              <BulletImprovementsCard
                analysis={activeAnalysis}
                onOpenCopilot={handleOpenCopilot}
                onPracticeInterview={handlePracticeInterview}
              />
            </div>
          ) : (
            <GlowCard as="section" tilt={false} className="card">
              <EmptyState
                title="Ready to analyze your resume fit"
                description="Select or upload a resume, paste a job description, and run an analysis to see your compatibility breakdown and tailored bullet suggestions."
              />
            </GlowCard>
          )}
        </div>

        <MatchHistoryCard
          analyses={history}
          activeId={activeAnalysis?.id || null}
          loading={historyLoading}
          onSelect={handleSelectHistory}
          onDelete={handleDeleteHistory}
        />
      </div>

      <DocumentUploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onSubmit={handleUploadSubmit}
        submitting={uploadingDoc}
        serverError={uploadError}
      />
    </div>
  );
}
