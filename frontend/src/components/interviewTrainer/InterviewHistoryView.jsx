import { EmptyState } from '../common/EmptyState.jsx';
import { GlowCard } from '../common/GlowCard.jsx';
import { TRAINER_INTERVIEW_TYPES } from './InterviewSetupCard.jsx';

export function InterviewHistoryView({
  sessions = [],
  summary = null,
  statusFilter = '',
  typeFilter = '',
  loading = false,
  onStatusFilterChange,
  onTypeFilterChange,
  onOpenSession,
  onDeleteSession,
  onStartNew,
}) {
  const trend = summary?.scoreTrend || [];

  return (
    <div className="jt-trainer-history-stack">
      {summary ? (
        <div className="jt-trainer-kpi-grid">
          <GlowCard className="kpi-card" delayIndex={0}>
            <span className="kpi-label">Completed Interviews</span>
            <span className="kpi-value">{summary.completedCount}</span>
            <span className="text-xs text-muted">
              {summary.totalSessions} total started
            </span>
          </GlowCard>

          <GlowCard className="kpi-card" delayIndex={1}>
            <span className="kpi-label">Average Score</span>
            <span className="kpi-value">
              {summary.averageScore !== null ? `${summary.averageScore}/100` : '—'}
            </span>
            <span className="text-xs text-muted">Across completed sessions</span>
          </GlowCard>

          <GlowCard className="kpi-card" delayIndex={2}>
            <span className="kpi-label">Personal Best</span>
            <span className="kpi-value">
              {summary.bestScore !== null ? `${summary.bestScore}/100` : '—'}
            </span>
            <span className="text-xs text-muted">Highest overall rating</span>
          </GlowCard>

          <GlowCard className="kpi-card" delayIndex={3}>
            <span className="kpi-label">Recent Improvement</span>
            <span className="kpi-value">
              {summary.scoreDelta === null
                ? '—'
                : summary.scoreDelta >= 0
                  ? `+${summary.scoreDelta} pts`
                  : `${summary.scoreDelta} pts`}
            </span>
            <span className="text-xs text-muted">vs previous completed session</span>
          </GlowCard>
        </div>
      ) : null}

      {trend.length > 0 ? (
        <GlowCard as="section" tilt={false} className="card">
          <h3 className="card-title mb-1">Score Progression</h3>
          <p className="card-subtitle mb-4">
            Recent completed mock interview scores ({trend.length} session{trend.length === 1 ? '' : 's'})
          </p>
          <div className="jt-trainer-trend-bars" role="img" aria-label="Interview score progression chart">
            {trend.map((pt, idx) => (
              <div key={pt.sessionId} className="jt-trainer-trend-col">
                <span className="text-xs mono font-semibold">{pt.overallScore}</span>
                <div className="jt-trainer-trend-track">
                  <div
                    className="jt-trainer-trend-bar"
                    style={{ height: `${Math.max(8, pt.overallScore)}%` }}
                    title={`${pt.targetRole} (${pt.interviewType}): ${pt.overallScore}/100`}
                  />
                </div>
                <span className="text-xs text-muted">#{idx + 1}</span>
              </div>
            ))}
          </div>
        </GlowCard>
      ) : null}

      <GlowCard as="section" tilt={false} className="card">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
          <h3 className="card-title">Past Mock Interviews</h3>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Filter sessions by status"
              className="select"
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="in_progress">In Progress</option>
            </select>

            <select
              aria-label="Filter sessions by interview type"
              className="select"
              value={typeFilter}
              onChange={(e) => onTypeFilterChange(e.target.value)}
            >
              <option value="">All Types</option>
              {TRAINER_INTERVIEW_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-muted">Loading interview history...</p>
        ) : sessions.length === 0 ? (
          <EmptyState
            title="No mock interviews yet"
            description="Start your first AI mock interview to practice questions and track your score progression."
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={onStartNew}>
                Start First Mock Interview
              </button>
            }
          />
        ) : (
          <div className="jt-trainer-history-list">
            {sessions.map((item) => (
              <article key={item.id} className="jt-trainer-history-item">
                <div>
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <strong className="text-sm">{item.target_role}</strong>
                    <span className="jt-trainer-tag">{item.interview_type}</span>
                    <span className="jt-trainer-tag">{item.difficulty}</span>
                    <span className="jt-trainer-tag">{item.experience_level}</span>
                  </div>
                  <p className="text-xs text-muted">
                    {item.answered_count ?? 0} / {item.question_count} questions answered ·{' '}
                    {new Date(item.updated_at || item.created_at).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {item.status === 'completed' && item.overall_score !== null ? (
                    <span className="jt-trainer-score-pill">{item.overall_score} / 100</span>
                  ) : (
                    <span className="jt-trainer-followup-badge">In Progress</span>
                  )}

                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onOpenSession(item.id)}
                  >
                    {item.status === 'completed' ? 'Review Results' : 'Resume'}
                  </button>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onDeleteSession(item.id)}
                    aria-label={`Delete ${item.target_role} session`}
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </GlowCard>
    </div>
  );
}
