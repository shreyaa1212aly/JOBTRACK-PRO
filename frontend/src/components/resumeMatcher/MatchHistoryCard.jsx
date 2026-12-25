import { EmptyState, LoadingState } from '../common/EmptyState.jsx';
import { GlowCard } from '../common/GlowCard.jsx';

export function MatchHistoryCard({
  analyses = [],
  activeId = null,
  loading = false,
  onSelect,
  onDelete,
}) {
  return (
    <GlowCard as="aside" tilt={false} className="card jt-matcher-history-card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Analysis History</h2>
          <p className="card-subtitle">Saved compatibility reports for quick review.</p>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading match history..." />
      ) : analyses.length === 0 ? (
        <EmptyState
          title="No match analyses yet"
          description="Run your first resume vs. job description comparison to track tailoring over time."
        />
      ) : (
        <div className="jt-matcher-history-list">
          {analyses.map((item) => {
            const isSelected = activeId && Number(activeId) === Number(item.id);
            const score = Math.max(0, Math.min(100, Number(item.compatibility_score) || 0));
            return (
              <div
                key={item.id}
                className={`jt-matcher-history-item ${isSelected ? 'jt-matcher-history-item--active' : ''}`}
              >
                <div className="jt-matcher-history-top">
                  <div className="jt-matcher-history-title">
                    <strong>{item.target_role || 'Target Role'}</strong>
                    {item.company_name ? <span> · {item.company_name}</span> : null}
                  </div>
                  <span className="jt-matcher-score-pill">{score}%</span>
                </div>
                <div className="jt-matcher-history-meta">
                  <span>{item.resume_filename || 'Resume'}</span>
                  <span>
                    {item.created_at
                      ? new Date(item.created_at).toLocaleDateString()
                      : ''}
                  </span>
                </div>
                <div className="jt-matcher-history-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onSelect(item.id)}
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => onDelete(item.id)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </GlowCard>
  );
}
