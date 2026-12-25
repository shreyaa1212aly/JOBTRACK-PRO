import { GlowCard } from '../common/GlowCard.jsx';

function ChipList({ items, variant }) {
  if (!items || items.length === 0) {
    return <p className="jt-matcher-muted">None identified.</p>;
  }
  return (
    <div className="jt-matcher-chip-list">
      {items.map((item, idx) => (
        <span key={`${item}-${idx}`} className={`jt-matcher-chip jt-matcher-chip--${variant}`}>
          {item}
        </span>
      ))}
    </div>
  );
}

function BulletList({ items, emptyText }) {
  if (!items || items.length === 0) {
    return <p className="jt-matcher-muted">{emptyText}</p>;
  }
  return (
    <ul className="jt-matcher-list">
      {items.map((item, idx) => (
        <li key={idx}>{item}</li>
      ))}
    </ul>
  );
}

export function KeywordBreakdownCard({ analysis }) {
  if (!analysis) return null;

  const matchedKeywords = Array.isArray(analysis.matched_keywords) ? analysis.matched_keywords : [];
  const missingKeywords = Array.isArray(analysis.missing_keywords) ? analysis.missing_keywords : [];
  const strengths = Array.isArray(analysis.strengths) ? analysis.strengths : [];
  const weaknesses = Array.isArray(analysis.weaknesses) ? analysis.weaknesses : [];
  const recommendations = Array.isArray(analysis.recommendations) ? analysis.recommendations : [];
  const parsed = analysis.parsed_resume || {};

  const parsedSections = [
    { label: 'Extracted Skills', items: parsed.skills || [] },
    { label: 'Experience Highlights', items: parsed.experience || [] },
    { label: 'Projects', items: parsed.projects || [] },
    { label: 'Education', items: parsed.education || [] },
  ];

  return (
    <GlowCard as="section" tilt={false} className="card jt-matcher-breakdown-card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Keywords, Parsed Profile & Recommendations</h2>
          <p className="card-subtitle">
            Grounded strictly in your uploaded resume text and the target job description.
          </p>
        </div>
      </div>

      <div className="jt-matcher-two-col">
        <div className="jt-matcher-panel">
          <h3 className="jt-matcher-subheading">Matched Keywords ({matchedKeywords.length})</h3>
          <ChipList items={matchedKeywords} variant="matched" />
        </div>
        <div className="jt-matcher-panel">
          <h3 className="jt-matcher-subheading">Missing Keywords ({missingKeywords.length})</h3>
          <ChipList items={missingKeywords} variant="missing" />
        </div>
      </div>

      <div className="jt-matcher-two-col">
        <div className="jt-matcher-panel">
          <h3 className="jt-matcher-subheading">Key Strengths</h3>
          <BulletList items={strengths} emptyText="No standout strengths listed." />
        </div>
        <div className="jt-matcher-panel">
          <h3 className="jt-matcher-subheading">Gaps & Weaknesses</h3>
          <BulletList items={weaknesses} emptyText="No critical gaps identified." />
        </div>
      </div>

      <div className="jt-matcher-panel">
        <h3 className="jt-matcher-subheading">Actionable Recommendations</h3>
        <BulletList items={recommendations} emptyText="No recommendations returned." />
      </div>

      <div className="jt-matcher-parsed-block">
        <h3 className="jt-matcher-subheading">Extracted Resume Snapshot (No Fabrication)</h3>
        <div className="jt-matcher-two-col">
          {parsedSections.map((section) => (
            <div key={section.label} className="jt-matcher-panel jt-matcher-panel--subtle">
              <div className="jt-matcher-parsed-label">{section.label}</div>
              {section.items.length > 0 ? (
                <ul className="jt-matcher-list jt-matcher-list--compact">
                  {section.items.map((entry, idx) => (
                    <li key={idx}>{entry}</li>
                  ))}
                </ul>
              ) : (
                <p className="jt-matcher-muted">Not detected in extracted text.</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </GlowCard>
  );
}
