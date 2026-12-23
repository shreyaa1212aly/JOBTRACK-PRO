import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { analyticsApi, applicationsApi, contactsApi, documentsApi, exportsApi, interviewsApi } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { AnalyticsMetricsGrid } from '../components/analytics/AnalyticsMetricsGrid.jsx';
import { StatusDistributionChart } from '../components/analytics/StatusDistributionChart.jsx';
import { ApplicationTrendsChart } from '../components/analytics/ApplicationTrendsChart.jsx';
import { ApplicationForm } from '../components/applications/ApplicationForm.jsx';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/EmptyState.jsx';
import { GlowCard } from '../components/common/GlowCard.jsx';
import { Modal } from '../components/common/Modal.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { CONTACT_STATUS_LABELS } from '../components/contacts/ContactForm.jsx';
import {
  INTERVIEW_STATUS_LABELS,
  INTERVIEW_TYPE_LABELS,
} from '../components/interviews/InterviewForm.jsx';

function isHttpUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

export function DashboardPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [summary, setSummary] = useState(null);
  const [distribution, setDistribution] = useState([]);
  const [workModes, setWorkModes] = useState([]);
  const [trends, setTrends] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [recentApps, setRecentApps] = useState([]);
  const [upcomingInterviews, setUpcomingInterviews] = useState([]);
  const [upcomingError, setUpcomingError] = useState('');
  const [documents, setDocuments] = useState([]);
  const [upcomingContacts, setUpcomingContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [exportingType, setExportingType] = useState(null);
  const [exportError, setExportError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    setUpcomingError('');
    try {
      const [summaryRes, distRes, trendsRes, appsRes] = await Promise.all([
        analyticsApi.summary(),
        analyticsApi.distribution(),
        analyticsApi.trends(6),
        applicationsApi.list({ limit: 5, sort_by: 'updated_at', sort_order: 'desc' }),
      ]);
      setSummary(summaryRes.summary || null);
      setDistribution(distRes.distribution || []);
      setWorkModes(distRes.workModes || []);
      setTrends(trendsRes.trends || []);
      setRecentActivity(trendsRes.recentActivity || []);
      setRecentApps(appsRes.applications || []);

      try {
        const upcomingRes = await interviewsApi.upcoming(5);
        setUpcomingInterviews(upcomingRes.interviews || []);
      } catch (upcomingErr) {
        setUpcomingInterviews([]);
        if (upcomingErr?.status !== 404) {
          setUpcomingError(upcomingErr?.message || 'Failed to load upcoming interviews');
        }
      }

      try {
        const docsRes = await documentsApi.list();
        setDocuments(Array.isArray(docsRes?.documents) ? docsRes.documents : []);
      } catch {
        setDocuments([]);
      }

      try {
        const followUpsRes = await contactsApi.upcoming(5);
        setUpcomingContacts(Array.isArray(followUpsRes?.contacts) ? followUpsRes.contacts : []);
      } catch {
        setUpcomingContacts([]);
      }
    } catch (err) {
      setError(err.message || 'Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleCreate = async (payload) => {
    setSaving(true);
    setSaveError(null);
    const toastId = toast.loading('Adding application...');
    try {
      await applicationsApi.create(payload);
      setCreateOpen(false);
      toast.update(toastId, {
        type: 'success',
        message: 'Application added successfully',
        detail: `${payload.role_title} at ${payload.company}`,
      });
      await loadDashboard();
    } catch (err) {
      setSaveError(err);
      toast.update(toastId, {
        type: 'error',
        message: err?.message || 'Unable to add application',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickExport = async (type) => {
    setExportingType(type);
    setExportError('');
    const toastId = toast.loading('Preparing export...');
    try {
      if (type === 'analytics-pdf') {
        await exportsApi.downloadAnalyticsPdf({ months: 6 });
        toast.update(toastId, { type: 'success', message: 'Analytics PDF exported' });
      } else {
        await exportsApi.downloadApplicationsCsv();
        toast.update(toastId, { type: 'success', message: 'Applications CSV exported' });
      }
    } catch (err) {
      setExportError(err?.message || 'Failed to export report');
      toast.update(toastId, {
        type: 'error',
        message: 'Report export failed',
      });
    } finally {
      setExportingType(null);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Welcome back, {user?.name || 'there'}</h1>
          <p className="page-subtitle">
            {user?.target_role
              ? `Tracking opportunities for ${user.target_role}`
              : 'Live overview of your job application pipeline and response metrics.'}
          </p>
        </div>

        <div className="page-actions">
          <div className="export-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(exportingType)}
              onClick={() => handleQuickExport('analytics-pdf')}
            >
              {exportingType === 'analytics-pdf' ? 'Exporting...' : 'Export Report PDF'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(exportingType)}
              onClick={() => handleQuickExport('applications-csv')}
            >
              {exportingType === 'applications-csv' ? 'Exporting...' : 'Export Apps CSV'}
            </button>
          </div>
          <Link to="/applications" className="btn btn-secondary">
            View Pipeline
          </Link>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setSaveError(null);
              setCreateOpen(true);
            }}
          >
            + Add Application
          </button>
        </div>
      </div>

      <ErrorBanner message={error || exportError} onRetry={loadDashboard} />

      <AnalyticsMetricsGrid summary={summary} loading={loading} />

      <GlowCard as="section" tilt={false} delayIndex={1} className="card jt-dashboard-copilot-banner mb-6">
        <div className="jt-dashboard-copilot-copy">
          <span className="jt-copilot-badge">
            <span className="jt-copilot-badge-dot" aria-hidden="true" />
            AI Career Copilot
          </span>
          <div>
            <h2 className="card-title">Get personalized career insights &amp; interview prep</h2>
            <p className="card-subtitle">
              Analyze your response rates, prepare for upcoming rounds, or draft follow-up emails
              grounded in your tracked pipeline.
            </p>
          </div>
        </div>
        <Link to="/copilot" className="btn btn-primary btn-sm">
          Ask Career Copilot →
        </Link>
      </GlowCard>

      <div className="charts-grid mb-6">
        <StatusDistributionChart
          distribution={distribution}
          workModes={workModes}
          loading={loading}
        />
        <ApplicationTrendsChart
          trends={trends}
          recentActivity={recentActivity}
          loading={loading}
        />
      </div>

      <GlowCard as="section" tilt={false} delayIndex={4} className="card mb-6">
        <div className="card-header">
          <div>
            <h2 className="card-title">Upcoming Interviews</h2>
            <p className="card-subtitle">Your next scheduled interview rounds</p>
          </div>
          <Link to="/interviews" className="btn btn-ghost btn-sm">
            View Calendar →
          </Link>
        </div>

        <ErrorBanner message={upcomingError} onRetry={loadDashboard} />

        {loading ? (
          <LoadingState label="Loading upcoming interviews..." />
        ) : upcomingInterviews.length === 0 ? (
          <EmptyState
            title="No upcoming interviews scheduled"
            description="Schedule an interview round to track prep checklists, links, and dates."
            action={
              <Link to="/interviews" className="btn btn-secondary btn-sm">
                Open Interviews Calendar
              </Link>
            }
          />
        ) : (
          <div className="upcoming-interviews-list">
            {upcomingInterviews.map((item, idx) => (
              <GlowCard key={item.id} delayIndex={idx} className="upcoming-interview-item">
                <div className="upcoming-interview-date">
                  <span>{item.scheduled_date}</span>
                  <span>{item.scheduled_time}</span>
                </div>

                <div className="upcoming-interview-meta">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link to={`/applications/${item.application_id}`} className="font-semibold">
                      {item.role_title}
                    </Link>
                    <span className="text-xs text-secondary">· {item.company}</span>
                  </div>
                  <div className="text-xs text-muted">
                    {INTERVIEW_TYPE_LABELS[item.interview_type] || item.interview_type} ·{' '}
                    {item.duration_minutes} min
                    {item.interviewer_name ? ` · ${item.interviewer_name}` : ''}
                    {item.location_or_link ? (
                      <>
                        {' · '}
                        {isHttpUrl(item.location_or_link) ? (
                          <a href={item.location_or_link} target="_blank" rel="noreferrer">
                            Join Meeting
                          </a>
                        ) : (
                          <span>{item.location_or_link}</span>
                        )}
                      </>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`badge badge-${item.status}`}>
                    {INTERVIEW_STATUS_LABELS[item.status] || item.status}
                  </span>
                  <Link to={`/interviews?interview=${item.id}`} className="btn btn-ghost btn-sm">
                    Prep
                  </Link>
                </div>
              </GlowCard>
            ))}
          </div>
        )}
      </GlowCard>

      <GlowCard as="section" tilt={false} delayIndex={5} className="card mb-6">
        <div className="card-header">
          <div>
            <h2 className="card-title">Upcoming Follow-Ups</h2>
            <p className="card-subtitle">Scheduled recruiter outreach and follow-up dates</p>
          </div>
          <Link to="/contacts" className="btn btn-ghost btn-sm">
            View Contacts →
          </Link>
        </div>

        {loading ? (
          <LoadingState label="Loading upcoming follow-ups..." />
        ) : upcomingContacts.length === 0 ? (
          <EmptyState
            title="No upcoming follow-ups scheduled"
            description="Add a follow-up date to any recruiter contact to track outreach reminders."
            action={
              <Link to="/contacts" className="btn btn-secondary btn-sm">
                Open Recruiter Contacts
              </Link>
            }
          />
        ) : (
          <div className="upcoming-interviews-list">
            {upcomingContacts.map((contact, idx) => (
              <GlowCard key={contact.id} delayIndex={idx} className="upcoming-interview-item">
                <div className="upcoming-interview-date">
                  <span>{contact.next_follow_up_date}</span>
                </div>

                <div className="upcoming-interview-meta">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link to={`/contacts/${contact.id}`} className="font-semibold">
                      {contact.name}
                    </Link>
                    <span className="text-xs text-secondary">· {contact.company}</span>
                  </div>
                  <div className="text-xs text-muted">
                    {contact.designation || 'Recruiter'}
                    {contact.email ? ` · ${contact.email}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`badge badge-contact-${contact.status}`}>
                    {CONTACT_STATUS_LABELS[contact.status] || contact.status}
                  </span>
                  <Link to={`/contacts/${contact.id}`} className="btn btn-ghost btn-sm">
                    Open
                  </Link>
                </div>
              </GlowCard>
            ))}
          </div>
        )}
      </GlowCard>

      <GlowCard as="section" tilt={false} delayIndex={6} className="card mb-6">
        <div className="card-header">
          <div>
            <h2 className="card-title">Document Library</h2>
            <p className="card-subtitle">Resumes and cover letters ready for applications</p>
          </div>
          <Link to="/documents" className="btn btn-ghost btn-sm">
            Manage Documents →
          </Link>
        </div>

        {loading ? (
          <LoadingState label="Loading document summary..." />
        ) : (
          (() => {
            const resumes = documents.filter((d) => d.document_type === 'resume');
            const coverLetters = documents.filter((d) => d.document_type === 'cover_letter');
            const defaultResume = resumes.find((d) => d.is_default);

            return (
              <div className="flex items-center justify-between flex-wrap gap-4">
                <div className="doc-chip-list">
                  <span className="doc-chip">
                    <span className="document-type-badge document-type-resume">Resumes</span>
                    <strong className="mono">{resumes.length}</strong>
                  </span>
                  <span className="doc-chip">
                    <span className="document-type-badge document-type-cover-letter">
                      Cover Letters
                    </span>
                    <strong className="mono">{coverLetters.length}</strong>
                  </span>
                  {defaultResume ? (
                    <span className="doc-chip">
                      <span className="document-default-badge">Default</span>
                      <span>
                        {defaultResume.name} (v{defaultResume.current_version})
                      </span>
                    </span>
                  ) : (
                    <span className="text-xs text-muted">No default resume selected yet</span>
                  )}
                </div>

                <Link to="/documents" className="btn btn-secondary btn-sm">
                  Open Documents
                </Link>
              </div>
            );
          })()
        )}
      </GlowCard>

      <GlowCard as="section" tilt={false} delayIndex={7} className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Recent Applications</h2>
            <p className="card-subtitle">Most recently updated roles in your pipeline</p>
          </div>
          <Link to="/applications" className="btn btn-ghost btn-sm">
            See all →
          </Link>
        </div>

        {loading ? (
          <LoadingState label="Loading recent applications..." />
        ) : recentApps.length === 0 ? (
          <EmptyState
            title="No applications yet"
            description="Add your first job application to start tracking interview stages, notes, and real-time analytics."
            action={
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setCreateOpen(true)}
              >
                + Add First Application
              </button>
            }
          />
        ) : (
          <div className="table-wrapper" style={{ boxShadow: 'none', border: 'none' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Role & Company</th>
                  <th>Status</th>
                  <th className="hide-mobile">Work Mode</th>
                  <th>Applied Date</th>
                  <th className="text-right">Details</th>
                </tr>
              </thead>
              <tbody>
                {recentApps.map((app) => (
                  <tr key={app.id}>
                    <td>
                      <div className="flex flex-col">
                        <Link to={`/applications/${app.id}`} className="font-semibold">
                          {app.role_title}
                        </Link>
                        <span className="text-xs text-secondary">{app.company}</span>
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={app.status} />
                    </td>
                    <td className="hide-mobile">
                      <span>{app.work_mode}</span>
                      {app.location ? (
                        <span className="text-xs text-muted"> · {app.location}</span>
                      ) : null}
                    </td>
                    <td className="mono text-xs">{app.applied_date || 'Saved'}</td>
                    <td className="text-right">
                      <Link to={`/applications/${app.id}`} className="btn btn-ghost btn-sm">
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlowCard>

      <Modal
        isOpen={createOpen}
        onClose={() => !saving && setCreateOpen(false)}
        title="Add Job Application"
      >
        <ApplicationForm
          onSubmit={handleCreate}
          onCancel={() => setCreateOpen(false)}
          submitLabel="Create Application"
          isSubmitting={saving}
          serverError={saveError}
        />
      </Modal>
    </div>
  );
}
