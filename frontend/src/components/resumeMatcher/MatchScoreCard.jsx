import { GlowCard } from '../common/GlowCard.jsx';

const DEFAULT_SCORE_DISCLAIMER =
  'Estimated AI compatibility score based on text alignment — not a guaranteed ATS outcome.';

const MATCH_LEVEL_META = {
  matched: { label: 'Matched', className: 'jt-matcher-level--matched' },
  partial: { label: 'Partial Match', className: 'jt-matcher-level--partial' },
  missing: { label: 'Missing / Gap', className: 'jt-matcher-level--missing' },
};

function getScoreTier(score) {
  if (score >= 80) return { label: 'Strong Alignment', tone: 'high' };
  if (score >= 60) return { label: 'Moderate Alignment', tone: 'medium' };
  return { label: 'Needs Tailoring', tone: 'low' };
}

export function MatchScoreCard({ analysis }) {
  if (!analysis) return null;

  const score = Math.max(0, Math.min(100, Number(analysis.compatibility_score) || 0));
  const tier = getScoreTier(score);
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (score / 100) * circumference;

  const methodology = analysis.scoring_methodology || {};
  const weights = Array.isArray(methodology.weights) ? methodology.weights : [];
  const skillMatches = Array.isArray(analysis.skill_matches) ? analysis.skill_matches : [];
  const disclaimer = analysis.score_disclaimer || DEFAULT_SCORE_DISCLAIMER;

  return (
    <GlowCard as="section" tilt={false} className="card jt-matcher-score-card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Compatibility Estimate</h2>
          <p className="card-subtitle">
            {analysis.target_role ? `${analysis.target_role}` : 'Target Role'}
            {analysis.company_name ? ` · ${analysis.company_name}` : ''}
            {analysis.resume_filename ? ` · ${analysis.resume_filename}` : ''}
          </p>
        </div>
        <span className={`jt-matcher-tier-badge jt-matcher-tier--${tier.tone}`}>
          {tier.label}
        </span>
      </div>

      <div className="jt-matcher-score-hero">
        <div
          className="jt-matcher-gauge-wrap"
          role="img"
          aria-label={`Estimated compatibility score ${score} out of 100`}
        >
          <svg className="jt-matcher-gauge-svg" viewBox="0 0 132 132" aria-hidden="true">
            <defs>
              <linearGradient id="jtMatcherScoreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#5ce1ff" />
                <stop offset="55%" stopColor="#a855f7" />
                <stop offset="100%" stopColor="#ebc3f0" />
              </linearGradient>
            </defs>
            <circle className="jt-matcher-gauge-track" cx="66" cy="66" r={radius} />
            <circle
              className="jt-matcher-gauge-progress"
              cx="66"
              cy="66"
              r={radius}
              stroke="url(#jtMatcherScoreGrad)"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className="jt-matcher-gauge-center">
            <span className="jt-matcher-gauge-value">{score}</span>
            <span className="jt-matcher-gauge-unit">/ 100</span>
          </div>
        </div>

        <div className="jt-matcher-methodology">
          <div className="jt-matcher-disclaimer" role="note">
            <strong>Estimate Only:</strong> {disclaimer}
          </div>
          {methodology.summary ? (
            <p className="jt-matcher-methodology-summary">{methodology.summary}</p>
          ) : null}
          {weights.length > 0 ? (
            <div className="jt-matcher-weights-grid">
              {weights.map((item, idx) => (
                <div key={`${item.category}-${idx}`} className="jt-matcher-weight-item">
                  <div className="jt-matcher-weight-head">
                    <span>{item.category}</span>
                    <strong>
                      {item.score}% ({item.weight_pct}% wt)
                    </strong>
                  </div>
                  <div className="jt-matcher-bar-track" aria-hidden="true">
                    <div
                      className="jt-matcher-bar-fill"
                      style={{ width: `${Math.max(0, Math.min(100, item.score || 0))}%` }}
                    />
                  </div>
                  {item.rationale ? (
                    <p className="jt-matcher-weight-rationale">{item.rationale}</p>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {skillMatches.length > 0 ? (
        <div className="jt-matcher-skills-section">
          <h3 className="jt-matcher-subheading">Skill-by-Skill Breakdown</h3>
          <div className="jt-matcher-skills-list">
            {skillMatches.map((item, idx) => {
              const level = MATCH_LEVEL_META[item.match_level] || MATCH_LEVEL_META.partial;
              const pct = Math.max(0, Math.min(100, Number(item.score) || 0));
              return (
                <div key={`${item.skill}-${idx}`} className="jt-matcher-skill-row">
                  <div className="jt-matcher-skill-head">
                    <div className="jt-matcher-skill-title-group">
                      <strong>{item.skill}</strong>
                      {item.category ? (
                        <span className="jt-matcher-skill-category">{item.category}</span>
                      ) : null}
                    </div>
                    <div className="jt-matcher-skill-meta">
                      <span className={`jt-matcher-level-pill ${level.className}`}>
                        {level.label}
                      </span>
                      <span className="jt-matcher-skill-pct">{pct}%</span>
                    </div>
                  </div>
                  <div
                    className="jt-matcher-bar-track"
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${item.skill} alignment ${pct}%`}
                  >
                    <div
                      className={`jt-matcher-bar-fill jt-matcher-bar-fill--${item.match_level || 'partial'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="jt-matcher-skill-notes">
                    {item.evidence_in_resume ? (
                      <span>
                        <strong>Resume:</strong> {item.evidence_in_resume}
                      </span>
                    ) : null}
                    {item.jd_requirement ? (
                      <span>
                        <strong>JD:</strong> {item.jd_requirement}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </GlowCard>
  );
}
