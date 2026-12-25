import { GlowCard } from '../common/GlowCard.jsx';

const READINESS_LABELS = {
  needs_practice: 'Needs Focused Practice',
  developing: 'Developing Readiness',
  interview_ready: 'Interview Ready',
  strong_hire_signal: 'Strong Hire Signal',
};

function ScoreBar({ label, value }) {
  if (value === null || value === undefined) return null;
  const clamped = Math.max(0, Math.min(100, Number(value)));
  return (
    <div className="jt-trainer-score-row">
      <div className="flex items-center justify-between text-xs mb-1">
        <span className="text-secondary">{label}</span>
        <span className="font-semibold mono">{clamped} / 100</span>
      </div>
      <div className="jt-trainer-progress-track">
        <div className="jt-trainer-progress-fill" style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}

export function InterviewResultsView({
  session,
  turns = [],
  onStartNew,
  onBackToHistory,
}) {
  const report = session?.final_report || {};
  const readinessLabel = READINESS_LABELS[report.readiness_level] || 'Completed Assessment';
  const answeredTurns = turns.filter((t) => t.user_answer !== null);

  return (
    <div className="jt-trainer-results-stack">
      <GlowCard as="section" tilt={false} className="card jt-trainer-results-hero">
        <div className="jt-trainer-results-top">
          <div className="jt-trainer-score-ring-wrap">
            <div className="jt-trainer-score-ring">
              <span className="jt-trainer-score-big">{session.overall_score ?? 0}</span>
              <span className="text-xs text-muted">/ 100</span>
            </div>
          </div>

          <div className="jt-trainer-results-overview">
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <h2 className="card-title">{session.target_role}</h2>
              <span className="jt-trainer-tag">{session.interview_type}</span>
              <span className="jt-trainer-tag">{session.difficulty}</span>
              <span className="jt-trainer-score-pill">{readinessLabel}</span>
            </div>

            <p className="text-sm text-secondary mb-4">
              {report.summary || 'Interview evaluation completed.'}
            </p>

            <div className="jt-trainer-subscores">
              <ScoreBar label="Communication" value={session.communication_score} />
              <ScoreBar label="Technical Accuracy" value={session.technical_accuracy_score} />
              <ScoreBar label="Relevance" value={session.relevance_score} />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 flex-wrap mt-4 pt-3 border-t">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToHistory}>
            View History &amp; Progress
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onStartNew}>
            + Start New Mock Interview
          </button>
        </div>
      </GlowCard>

      <div className="jt-trainer-insights-grid">
        <GlowCard as="section" tilt={false} delayIndex={1} className="card">
          <h3 className="card-title mb-3">Strengths</h3>
          <ul className="jt-trainer-bullet-list">
            {(report.strengths || []).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </GlowCard>

        <GlowCard as="section" tilt={false} delayIndex={2} className="card">
          <h3 className="card-title mb-3">Areas to Strengthen</h3>
          <ul className="jt-trainer-bullet-list">
            {(report.weaknesses || []).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </GlowCard>

        <GlowCard as="section" tilt={false} delayIndex={3} className="card jt-trainer-recs-card">
          <h3 className="card-title mb-3">Actionable Recommendations</h3>
          <ul className="jt-trainer-bullet-list">
            {(report.recommendations || []).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </GlowCard>
      </div>

      <section aria-label="Question-by-question review">
        <h3 className="card-title mb-3">Question-by-Question Review ({answeredTurns.length})</h3>
        <div className="jt-trainer-turn-list">
          {answeredTurns.map((turn) => (
            <GlowCard key={turn.id} as="article" tilt={false} className="card jt-trainer-turn-card">
              <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="jt-trainer-q-badge">Question {turn.turn_index}</span>
                  {turn.question_topic ? (
                    <span className="jt-trainer-tag">{turn.question_topic}</span>
                  ) : null}
                  {turn.is_follow_up ? (
                    <span className="jt-trainer-followup-badge">Follow-Up</span>
                  ) : null}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="jt-trainer-score-pill">Overall {turn.overall_score}/100</span>
                  <span className="jt-trainer-tag">Comm {turn.communication_score}</span>
                  {turn.technical_accuracy_score !== null ? (
                    <span className="jt-trainer-tag">Tech {turn.technical_accuracy_score}</span>
                  ) : null}
                  <span className="jt-trainer-tag">Rel {turn.relevance_score}</span>
                </div>
              </div>

              <p className="font-semibold text-sm mb-2">{turn.question_text}</p>
              <div className="jt-trainer-answer-review mb-3">
                <strong className="text-xs text-muted uppercase">Your Answer</strong>
                <p className="text-sm text-secondary mt-1">{turn.user_answer}</p>
              </div>

              {turn.evaluation ? (
                <div className="jt-trainer-turn-feedback">
                  <p className="text-sm mb-2">
                    <strong>Specific Feedback:</strong> {turn.evaluation.feedback}
                  </p>
                  <div className="jt-trainer-suggested-box">
                    <strong className="text-xs uppercase">Suggested Improved Answer</strong>
                    <p className="text-xs text-secondary mt-1">
                      {turn.evaluation.suggested_answer}
                    </p>
                  </div>
                </div>
              ) : null}
            </GlowCard>
          ))}
        </div>
      </section>
    </div>
  );
}
