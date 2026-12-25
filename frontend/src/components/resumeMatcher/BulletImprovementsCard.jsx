import { useState } from 'react';
import { GlowCard } from '../common/GlowCard.jsx';
import { useToast } from '../../context/ToastContext.jsx';

export function BulletImprovementsCard({
  analysis,
  onPracticeInterview,
  onOpenCopilot,
}) {
  const toast = useToast();
  const [copiedIndex, setCopiedIndex] = useState(null);

  if (!analysis) return null;

  const bullets = Array.isArray(analysis.bullet_improvements) ? analysis.bullet_improvements : [];
  const prepFocus = analysis.interview_prep_focus || {};
  const focusTopics = Array.isArray(prepFocus.focus_topics) ? prepFocus.focus_topics : [];
  const practiceQuestions = Array.isArray(prepFocus.practice_questions)
    ? prepFocus.practice_questions
    : [];

  const handleCopy = async (text, key) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedIndex(key);
      toast.success('Copied suggestion', 'Paste into your resume draft when ready.');
      setTimeout(() => {
        setCopiedIndex((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      toast.error('Clipboard unavailable', 'Select and copy the suggested text manually.');
    }
  };

  return (
    <GlowCard as="section" tilt={false} className="card jt-matcher-bullets-card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Resume Bullet Improvement Assistant</h2>
          <p className="card-subtitle">
            Suggestions refine your existing phrasing without inventing qualifications or modifying your original document.
          </p>
        </div>
        <div className="jt-matcher-handoff-actions">
          {onOpenCopilot ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onOpenCopilot(analysis)}
            >
              Discuss in Career Copilot
            </button>
          ) : null}
          {onPracticeInterview ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onPracticeInterview(analysis)}
            >
              Practice Missing Skills in Interview Trainer
            </button>
          ) : null}
        </div>
      </div>

      {bullets.length > 0 ? (
        <div className="jt-matcher-bullets-list">
          {bullets.map((item, idx) => (
            <article key={idx} className="jt-matcher-diff-card">
              <div className="jt-matcher-diff-head">
                <span className="jt-matcher-section-tag">
                  {item.target_section || 'Experience'}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleCopy(item.improved_bullet, `bullet-${idx}`)}
                >
                  {copiedIndex === `bullet-${idx}` ? 'Copied' : 'Copy Improved Bullet'}
                </button>
              </div>
              <div className="jt-matcher-diff-grid">
                <div className="jt-matcher-diff-col jt-matcher-diff-col--before">
                  <div className="jt-matcher-diff-label">Before</div>
                  <p>{item.original_bullet}</p>
                </div>
                <div className="jt-matcher-diff-col jt-matcher-diff-col--after">
                  <div className="jt-matcher-diff-label">Suggested Improvement</div>
                  <p>{item.improved_bullet}</p>
                </div>
              </div>
              {item.rationale ? (
                <p className="jt-matcher-diff-rationale">
                  <strong>Why it helps:</strong> {item.rationale}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <p className="jt-matcher-muted">
          No bullet point rewrites were generated for this resume.
        </p>
      )}

      {(focusTopics.length > 0 || practiceQuestions.length > 0) ? (
        <div className="jt-matcher-prep-box">
          <div className="jt-matcher-prep-head">
            <div>
              <h3 className="jt-matcher-subheading">Targeted Interview Focus</h3>
              <p className="jt-matcher-muted">
                Recommended round: <strong>{prepFocus.recommended_type || 'Technical'}</strong> ·
                Difficulty: <strong>{prepFocus.suggested_difficulty || 'medium'}</strong>
              </p>
            </div>
          </div>

          {focusTopics.length > 0 ? (
            <div className="jt-matcher-chip-list">
              {focusTopics.map((topic, idx) => (
                <span key={`${topic}-${idx}`} className="jt-matcher-chip jt-matcher-chip--topic">
                  {topic}
                </span>
              ))}
            </div>
          ) : null}

          {practiceQuestions.length > 0 ? (
            <ol className="jt-matcher-questions-list">
              {practiceQuestions.map((question, idx) => (
                <li key={idx}>{question}</li>
              ))}
            </ol>
          ) : null}
        </div>
      ) : null}
    </GlowCard>
  );
}
