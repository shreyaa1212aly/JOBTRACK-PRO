import React from 'react';
import { GlowCard } from '../common/GlowCard.jsx';

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatPeriodLabel(period) {
  if (typeof period !== 'string' || !/^\d{4}-\d{2}$/.test(period)) {
    return String(period ?? '');
  }
  const [year, monthStr] = period.split('-');
  const monthIdx = Number(monthStr) - 1;
  const monthName = MONTH_NAMES[monthIdx] || monthStr;
  return `${monthName} '${year.slice(2)}`;
}

function formatTimestamp(isoString) {
  if (!isoString) {
    return '';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return String(isoString);
  }
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getBadgeClass(status) {
  return `badge badge-${String(status || '').toLowerCase()}`;
}

export function ApplicationTrendsChart({
  trends = [],
  recentActivity = [],
  loading = false,
}) {
  const safeTrends = Array.isArray(trends) ? trends : [];
  const safeActivity = Array.isArray(recentActivity) ? recentActivity : [];

  const hasTrendData = safeTrends.some(
    (item) =>
      Number(item?.applications ?? 0) > 0 ||
      Number(item?.interviews ?? 0) > 0 ||
      Number(item?.offers ?? 0) > 0
  );
  const hasAnyData = hasTrendData || safeActivity.length > 0;

  const maxValue = Math.max(
    1,
    ...safeTrends.flatMap((item) => [
      Number(item?.applications ?? 0),
      Number(item?.interviews ?? 0),
      Number(item?.offers ?? 0),
    ])
  );

  // Round y-axis max up to a clean step divisible by 4 so gridlines are integers
  const yStep = Math.max(1, Math.ceil(maxValue / 4));
  const yMax = yStep * 4;
  const yTicks = [0, yStep, yStep * 2, yStep * 3, yMax];

  const chartHeight = 210;
  const paddingTop = 16;
  const paddingBottom = 34;
  const paddingLeft = 36;
  const paddingRight = 16;
  const plotHeight = chartHeight - paddingTop - paddingBottom;

  const slotWidth = Math.max(54, Math.min(88, Math.floor(520 / Math.max(1, safeTrends.length))));
  const chartWidth = Math.max(
    360,
    paddingLeft + paddingRight + safeTrends.length * slotWidth
  );
  const barWidth = Math.max(8, Math.min(14, Math.floor((slotWidth - 18) / 3)));
  const barGap = 4;

  return (
    <GlowCard
      as="section"
      tilt={false}
      delayIndex={3}
      className="card"
      aria-label="Application trends and recent activity"
      aria-busy={loading ? 'true' : 'false'}
    >
      <div className="card-header">
        <div>
          <h2 className="card-title">Application Trends &amp; Activity</h2>
          <p className="card-subtitle">
            Monthly application volume, interviews, offers, and latest updates
          </p>
        </div>
      </div>

      {loading ? (
        <div className="empty-state">
          <div className="spinner" aria-hidden="true" />
          <p className="empty-state-description">Loading trend data...</p>
        </div>
      ) : !hasAnyData ? (
        <div className="empty-state">
          <h3 className="empty-state-title">No trend activity yet</h3>
          <p className="empty-state-description">
            Monthly submissions, interview milestones, and status transitions
            will appear here as you track applications.
          </p>
        </div>
      ) : (
        <div className="card-body">
          {safeTrends.length > 0 && (
            <div>
              <div className="chart-container">
                <svg
                  viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                  width="100%"
                  style={{ maxHeight: '240px', minWidth: '320px', display: 'block' }}
                  role="img"
                  aria-label="Monthly application, interview, and offer trends bar chart"
                >
                  <title>Monthly application trends</title>

                  {yTicks.map((tick) => {
                    const y =
                      paddingTop +
                      plotHeight -
                      (tick / yMax) * plotHeight;
                    return (
                      <g key={tick}>
                        <line
                          x1={paddingLeft}
                          y1={y}
                          x2={chartWidth - paddingRight}
                          y2={y}
                          stroke="var(--border-subtle)"
                          strokeDasharray={tick === 0 ? undefined : '3 3'}
                        />
                        <text
                          x={paddingLeft - 8}
                          y={y + 4}
                          textAnchor="end"
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '10px',
                            fill: 'var(--text-muted)',
                          }}
                        >
                          {tick}
                        </text>
                      </g>
                    );
                  })}

                  {safeTrends.map((bucket, idx) => {
                    const groupCenterX =
                      paddingLeft + idx * slotWidth + slotWidth / 2;
                    const groupTotalWidth = barWidth * 3 + barGap * 2;
                    const startX = groupCenterX - groupTotalWidth / 2;

                    const series = [
                      {
                        key: 'applications',
                        label: 'Applications',
                        value: Number(bucket.applications ?? 0),
                        color: 'var(--chart-1)',
                      },
                      {
                        key: 'interviews',
                        label: 'Interviews',
                        value: Number(bucket.interviews ?? 0),
                        color: 'var(--chart-3)',
                      },
                      {
                        key: 'offers',
                        label: 'Offers',
                        value: Number(bucket.offers ?? 0),
                        color: 'var(--chart-4)',
                      },
                    ];

                    return (
                      <g key={bucket.period}>
                        {series.map((item, sIdx) => {
                          const barH = (item.value / yMax) * plotHeight;
                          const x = startX + sIdx * (barWidth + barGap);
                          const y = paddingTop + plotHeight - barH;
                          return (
                            <rect
                              key={item.key}
                              x={x}
                              y={y}
                              width={barWidth}
                              height={Math.max(0, barH)}
                              rx={2}
                              fill={item.color}
                            >
                              <title>
                                {`${formatPeriodLabel(bucket.period)} — ${item.label}: ${item.value}`}
                              </title>
                            </rect>
                          );
                        })}
                        <text
                          x={groupCenterX}
                          y={chartHeight - 10}
                          textAnchor="middle"
                          style={{
                            fontFamily: 'var(--font-sans)',
                            fontSize: '11px',
                            fontWeight: 500,
                            fill: 'var(--text-secondary)',
                          }}
                        >
                          {formatPeriodLabel(bucket.period)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="chart-legend" aria-label="Trend chart legend">
                <span className="chart-legend-item">
                  <span
                    className="chart-legend-swatch"
                    style={{ backgroundColor: 'var(--chart-1)' }}
                  />
                  Applications
                </span>
                <span className="chart-legend-item">
                  <span
                    className="chart-legend-swatch"
                    style={{ backgroundColor: 'var(--chart-3)' }}
                  />
                  Interviews
                </span>
                <span className="chart-legend-item">
                  <span
                    className="chart-legend-swatch"
                    style={{ backgroundColor: 'var(--chart-4)' }}
                  />
                  Offers
                </span>
              </div>
            </div>
          )}

          {safeActivity.length > 0 && (
            <div
              style={{
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: 'var(--space-4)',
              }}
            >
              <h3
                className="text-xs font-semibold text-secondary mb-4"
                style={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}
              >
                Recent Status Activity
              </h3>
              <ul
                className="timeline"
                style={{ listStyle: 'none', margin: 0 }}
              >
                {safeActivity.slice(0, 6).map((item) => (
                  <li key={item.id} className="timeline-item">
                    <span className="timeline-dot" aria-hidden="true" />
                    <div className="timeline-content flex items-center flex-wrap gap-2">
                      <span className="font-semibold">{item.company}</span>
                      <span className="text-secondary">— {item.role_title}</span>
                      {item.from_status ? (
                        <span className="flex items-center gap-1">
                          <span className={getBadgeClass(item.from_status)}>
                            {item.from_status}
                          </span>
                          <span className="text-muted" aria-hidden="true">
                            →
                          </span>
                          <span className={getBadgeClass(item.to_status)}>
                            {item.to_status}
                          </span>
                        </span>
                      ) : (
                        <span className={getBadgeClass(item.to_status)}>
                          {item.to_status}
                        </span>
                      )}
                    </div>
                    <div className="timeline-meta">
                      <span className="mono">{formatTimestamp(item.changed_at)}</span>
                      {item.note ? ` · ${item.note}` : ''}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </GlowCard>
  );
}
