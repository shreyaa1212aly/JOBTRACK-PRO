import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { applicationsApi, documentsApi, interviewTrainerApi } from '../api/client.js';
import { ErrorBanner, LoadingState } from '../components/common/EmptyState.jsx';
import { GlowCard } from '../components/common/GlowCard.jsx';
import { InterviewHistoryView } from '../components/interviewTrainer/InterviewHistoryView.jsx';
import { InterviewResultsView } from '../components/interviewTrainer/InterviewResultsView.jsx';
import { InterviewSessionView } from '../components/interviewTrainer/InterviewSessionView.jsx';
import { InterviewSetupCard } from '../components/interviewTrainer/InterviewSetupCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export function InterviewTrainerPage() {
  const { user } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const prefill = location.state?.prefill || null;

  const [viewMode, setViewMode] = useState('setup'); // 'setup' | 'session' | 'results' | 'history'
  const [loadingInit, setLoadingInit] = useState(true);
  const [initError, setInitError] = useState('');

  const [providerStatus, setProviderStatus] = useState(null);
  const [applications, setApplications] = useState([]);
  const [documents, setDocuments] = useState([]);

  const [activeSession, setActiveSession] = useState(null);
  const [activeTurns, setActiveTurns] = useState([]);
  const [currentTurn, setCurrentTurn] = useState(null);

  const [starting, setStarting] = useState(false);
  const [setupError, setSetupError] = useState('');
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [sessionError, setSessionError] = useState('');

  const [historySessions, setHistorySessions] = useState([]);
  const [historySummary, setHistorySummary] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const loadHistory = useCallback(async (nextStatus = statusFilter, nextType = typeFilter) => {
    setHistoryLoading(true);
    try {
      const res = await interviewTrainerApi.listSessions({
        status: nextStatus || undefined,
        interview_type: nextType || undefined,
        limit: 25,
      });
      setHistorySessions(Array.isArray(res?.sessions) ? res.sessions : []);
      setHistorySummary(res?.summary || null);
    } catch (err) {
      toast.error('Failed to load interview history', err.message || 'Please try again.');
    } finally {
      setHistoryLoading(false);
    }
  }, [statusFilter, typeFilter, toast]);

  const loadInitialData = useCallback(async () => {
    setLoadingInit(true);
    setInitError('');
    try {
      const [statusRes, appsRes, docsRes, sessionsRes] = await Promise.all([
        interviewTrainerApi.status(),
        applicationsApi.list({ limit: 50, sort_by: 'updated_at', sort_order: 'desc' }),
        documentsApi.list(),
        interviewTrainerApi.listSessions({ limit: 25 }),
      ]);
      setProviderStatus(statusRes || null);
      setApplications(Array.isArray(appsRes?.applications) ? appsRes.applications : []);
      setDocuments(Array.isArray(docsRes?.documents) ? docsRes.documents : []);
      setHistorySessions(Array.isArray(sessionsRes?.sessions) ? sessionsRes.sessions : []);
      setHistorySummary(sessionsRes?.summary || null);
    } catch (err) {
      setInitError(err.message || 'Unable to load AI Interview Trainer.');
    } finally {
      setLoadingInit(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const handleStartSession = async (payload) => {
    setStarting(true);
    setSetupError('');
    try {
      const res = await interviewTrainerApi.createSession(payload);
      setActiveSession(res.session);
      setActiveTurns(res.turns || []);
      setCurrentTurn(res.currentTurn || null);
      setSessionError('');
      setViewMode('session');
      toast.success('Mock interview started', 'Question 1 is ready.');
      loadHistory();
    } catch (err) {
      const msg = err.message || 'Unable to start AI mock interview.';
      setSetupError(msg);
      toast.error('Interview Trainer error', msg);
    } finally {
      setStarting(false);
    }
  };

  const handleSubmitAnswer = async (answerText, meta = {}) => {
    if (!activeSession) return false;
    setSubmittingAnswer(true);
    setSessionError('');
    try {
      const res = await interviewTrainerApi.submitAnswer(activeSession.id, {
        answer: answerText,
        answer_source: meta.answer_source || 'text',
        turn_id: meta.turn_id,
      });
      setActiveSession(res.session);
      setActiveTurns(res.turns || []);
      setCurrentTurn(res.currentTurn || null);
      if (res.session?.status === 'completed') {
        setViewMode('results');
        toast.success('Interview completed', `Final score: ${res.session.overall_score}/100`);
      } else {
        toast.info('Answer evaluated', 'Next question ready.');
      }
      loadHistory();
      return true;
    } catch (err) {
      const msg = err.message || 'Failed to evaluate your answer.';
      setSessionError(msg);
      toast.error('Evaluation error', msg);
      return false;
    } finally {
      setSubmittingAnswer(false);
    }
  };

  const handleFinishEarly = async () => {
    if (!activeSession) return;
    setFinishing(true);
    setSessionError('');
    try {
      const res = await interviewTrainerApi.finishSession(activeSession.id);
      setActiveSession(res.session);
      setActiveTurns(res.turns || []);
      setCurrentTurn(null);
      setViewMode('results');
      toast.success('Interview completed', `Final score: ${res.session.overall_score}/100`);
      loadHistory();
    } catch (err) {
      const msg = err.message || 'Failed to generate final report.';
      setSessionError(msg);
      toast.error('Finish failed', msg);
    } finally {
      setFinishing(false);
    }
  };

  const handleOpenSession = async (sessionId) => {
    try {
      const res = await interviewTrainerApi.getSession(sessionId);
      setActiveSession(res.session);
      setActiveTurns(res.turns || []);
      setCurrentTurn(res.currentTurn || null);
      setSessionError('');
      setViewMode(res.session?.status === 'completed' ? 'results' : 'session');
    } catch (err) {
      toast.error('Unable to open session', err.message || 'Session not found.');
    }
  };

  const handleDeleteSession = async (sessionId) => {
    try {
      await interviewTrainerApi.deleteSession(sessionId);
      if (activeSession?.id === sessionId) {
        setActiveSession(null);
        setActiveTurns([]);
        setCurrentTurn(null);
        if (viewMode === 'session' || viewMode === 'results') {
          setViewMode('history');
        }
      }
      toast.success('Interview session deleted');
      loadHistory();
    } catch (err) {
      toast.error('Delete failed', err.message || 'Unable to delete session.');
    }
  };

  if (loadingInit) {
    return <LoadingState label="Loading AI Interview Trainer..." />;
  }

  return (
    <div className="jt-trainer-workspace">
      <GlowCard as="section" tilt={false} className="card">
        <div className="jt-copilot-header-row">
          <div>
            <h1 className="page-title">AI Interview Trainer</h1>
            <p className="page-subtitle">
              Practice role-specific mock interviews with adaptive follow-ups, scoring, and progress tracking.
            </p>
          </div>

          <div className="jt-trainer-nav-tabs" role="tablist" aria-label="Interview trainer views">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'setup'}
              className={`btn btn-sm ${viewMode === 'setup' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setViewMode('setup')}
            >
              New Interview
            </button>
            {activeSession && activeSession.status === 'in_progress' ? (
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'session'}
                className={`btn btn-sm ${viewMode === 'session' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setViewMode('session')}
              >
                Active Session
              </button>
            ) : null}
            {activeSession && activeSession.status === 'completed' ? (
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'results'}
                className={`btn btn-sm ${viewMode === 'results' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setViewMode('results')}
              >
                Latest Results
              </button>
            ) : null}
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'history'}
              className={`btn btn-sm ${viewMode === 'history' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setViewMode('history');
                loadHistory();
              }}
            >
              History ({historySummary?.totalSessions ?? historySessions.length})
            </button>
          </div>
        </div>
      </GlowCard>

      <ErrorBanner message={initError} onRetry={loadInitialData} />

      {viewMode === 'setup' ? (
        <InterviewSetupCard
          defaultRole={user?.target_role || ''}
          prefill={prefill}
          applications={applications}
          documents={documents}
          providerStatus={providerStatus}
          starting={starting}
          error={setupError}
          onStart={handleStartSession}
        />
      ) : null}

      {viewMode === 'session' && activeSession ? (
        <InterviewSessionView
          session={activeSession}
          turns={activeTurns}
          currentTurn={currentTurn}
          voiceStatus={providerStatus?.voice || null}
          submitting={submittingAnswer}
          finishing={finishing}
          error={sessionError}
          onSubmitAnswer={handleSubmitAnswer}
          onFinishEarly={handleFinishEarly}
        />
      ) : null}

      {viewMode === 'results' && activeSession ? (
        <InterviewResultsView
          session={activeSession}
          turns={activeTurns}
          onStartNew={() => setViewMode('setup')}
          onBackToHistory={() => {
            setViewMode('history');
            loadHistory();
          }}
        />
      ) : null}

      {viewMode === 'history' ? (
        <InterviewHistoryView
          sessions={historySessions}
          summary={historySummary}
          statusFilter={statusFilter}
          typeFilter={typeFilter}
          loading={historyLoading}
          onStatusFilterChange={(val) => {
            setStatusFilter(val);
            loadHistory(val, typeFilter);
          }}
          onTypeFilterChange={(val) => {
            setTypeFilter(val);
            loadHistory(statusFilter, val);
          }}
          onOpenSession={handleOpenSession}
          onDeleteSession={handleDeleteSession}
          onStartNew={() => setViewMode('setup')}
        />
      ) : null}
    </div>
  );
}
