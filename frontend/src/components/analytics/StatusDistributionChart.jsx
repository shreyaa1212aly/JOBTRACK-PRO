import React from 'react';
import { GlowCard } from '../common/GlowCard.jsx';

const STATUS_COLORS = {
  Saved: 'var(--chart-6)',
  Applied: 'var(--chart-1)',
  Interviewing: 'var(--chart-3)',
  Offer: 'var(--chart-4)',
  Rejected: 'var(--chart-5)',
  Withdrawn: '#94a3b8',
};

const WORK_MODE_COLORS = {
  Remote: 'var(--chart-2)',
  Hybrid: 'var(--chart-1)',
  Onsite: 'var(--chart-3)',
};

function getBadgeClass(status) {
  return `badge badge-${String(status || '').toLowerCase()}`;
}

export function StatusDistributionChart({
  distribution = [],
  workModes = [],
  loading = false,
}) {
  const safeDistribution = Array.isArray(distribution) ? distribution : [];
  const safeWorkModes = Array.isArray(workModes) ? workModes : [];

  const totalApplications = safeDistribution.reduce(
    (sum, item) => sum + Number(item?.count ?? 0),
    0
  );
  const totalWorkModes = safeWorkModes.reduce(
    (sum, item) => sum + Number(item?.count ?? 0),
    0
  );

  const radius = 56;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  let cumulativeFraction = 0;
  const segments =
    totalApplications > 0
      ? safeDistribution
          .filter((item) => Number(item?.count ?? 0) > 0)
          .map((item) => {
            const count = Number(item.count);
            const fraction = count / totalApplications;
            const dashLength = fraction * circumference;
            const dashOffset = -cumulativeFraction * circumference;
            cumulativeFraction += fraction;
            return {
              status: item.status,
              count,
              percentage: Number(item.percentage ?? 0),
              color: STATUS_COLORS[item.status] || 'var(--chart-6)',
              dashArray: `${dashLength} ${circumference}`,
              dashOffset,
            };
          })
      : [];

  return (
    <GlowCard
      as="section"
      tilt={false}
      delayIndex={2}
      className="card"
      aria-label="Status and work mode distribution"
      aria-busy={loading ? 'true' : 'false'}
    >
      <div className="card-header">
        <div>
          <h2 className="card-title">Status &amp; Work Mode Distribution</h2>
          <p className="card-subtitle">
            Pipeline breakdown across stages and work arrangements
          </p>
        </div>
        {!loading && totalApplications > 0 && (
          <span className="text-xs font-semibold mono text-secondary">
            {totalApplications} total
          </span>
        )}
      </div>

      {loading ? (
        <div className="empty-state">
          <div className="spinner" aria-hidden="true" />
          <p className="empty-state-description">Loading distribution charts...</p>
        </div>
      ) : totalApplications === 0 ? (
        <div className="empty-state">
          <h3 className="empty-state-title">No distribution data yet</h3>
          <p className="empty-state-description">
            Add job applications to visualize how your pipeline is distributed
            across statuses and work modes.
          </p>
        </div>
      ) : (
        <div className="card-body">
          <div className="distribution-layout">
            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <svg
                width="156"
                height="156"
                viewBox="0 0 156 156"
                role="img"
                aria-label={`Application status donut chart for ${totalApplications} applications`}
              >
                <title>Application status distribution</title>
                <circle
                  cx="78"
                  cy="78"
                  r={radius}
                  fill="none"
                  stroke="var(--bg-surface-muted)"
                  strokeWidth={strokeWidth}
                />
                <g transform="rotate(-90 78 78)">
                  {segments.map((seg) => (
                    <circle
                      key={seg.status}
                      cx="78"
                      cy="78"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={strokeWidth}
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                      strokeLinecap="butt"
                    >
                      <title>
                        {`${seg.status}: ${seg.count} (${seg.percentage.toFixed(1)}%)`}
                      </title>
                    </circle>
                  ))}
                </g>
                <text
                  x="78"
                  y="74"
                  textAnchor="middle"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '22px',
                    fontWeight: 700,
                    fill: 'var(--text-primary)',
                  }}
                >
                  {totalApplications}
                </text>
                <text
                  x="78"
                  y="93"
                  textAnchor="middle"
                  style={{
                    fontFamily: 'var(--font-sans)',
                    fontSize: '11px',
                    fontWeight: 600,
                    fill: 'var(--text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                  }}
                >
                  Total
                </text>
              </svg>
            </div>

            <div className="flex flex-col gap-3">
              {safeDistribution.map((item) => {
                const count = Number(item.count ?? 0);
                const pct = Number(item.percentage ?? 0);
                const color = STATUS_COLORS[item.status] || 'var(--chart-6)';
                return (
                  <div key={item.status} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={getBadgeClass(item.status)}>
                        {item.status}
                      </span>
                      <span className="text-xs mono text-secondary font-medium">
                        {count} ({pct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="chart-bar-track" aria-hidden="true">
                      <div
                        className="chart-bar-fill"
                        style={{
                          width: `${Math.min(100, Math.max(0, pct))}%`,
                          backgroundColor: color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            style={{
              borderTop: '1px solid var(--border-subtle)',
              paddingTop: 'var(--space-4)',
            }}
          >
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-secondary" style={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Work Modes
              </h3>
            </div>
            <div className="grid-3">
              {safeWorkModes.map((mode) => {
                const count = Number(mode.count ?? 0);
                const pct =
                  totalWorkModes > 0 ? (count / totalWorkModes) * 100 : 0;
                const color =
                  WORK_MODE_COLORS[mode.work_mode] || 'var(--chart-6)';
                return (
                  <div
                    key={mode.work_mode}
                    style={{
                      padding: 'var(--space-3)',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: 'var(--bg-app)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-semibold text-primary">
                        {mode.work_mode}
                      </span>
                      <span className="text-xs mono font-semibold text-secondary">
                        {count}
                      </span>
                    </div>
                    <div className="chart-bar-track" aria-hidden="true">
                      <div
                        className="chart-bar-fill"
                        style={{
                          width: `${Math.min(100, Math.max(0, pct))}%`,
                          backgroundColor: color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </GlowCard>
  );
}
