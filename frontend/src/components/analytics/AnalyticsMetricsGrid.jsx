import React from 'react';
import { GlowCard } from '../common/GlowCard.jsx';

const EMPTY_SUMMARY = {
  totalApplications: 0,
  savedCount: 0,
  activeCount: 0,
  appliedCount: 0,
  interviewingCount: 0,
  offerCount: 0,
  rejectedCount: 0,
  withdrawnCount: 0,
  responseRate: 0,
  interviewRate: 0,
  offerRate: 0,
};

function formatPercent(value) {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) {
    return '0.0%';
  }
  return `${num.toFixed(1)}%`;
}

export function AnalyticsMetricsGrid({ summary, loading = false }) {
  const data = { ...EMPTY_SUMMARY, ...(summary || {}) };
  const closedCount = Number(data.rejectedCount || 0) + Number(data.withdrawnCount || 0);
  const offersCount = Number(data.offerCount || 0);

  const cards = [
    {
      id: 'total-applications',
      label: 'Total Applications',
      value: loading ? '—' : String(data.totalApplications),
      meta: loading
        ? 'Loading pipeline totals...'
        : `${data.savedCount} saved · ${closedCount} closed`,
      accent: 'var(--chart-1)',
    },
    {
      id: 'active-pipeline',
      label: 'Active Pipeline',
      value: loading ? '—' : String(data.activeCount),
      meta: loading
        ? 'Calculating active roles...'
        : `${data.appliedCount} applied · ${data.interviewingCount} interviewing`,
      accent: 'var(--chart-2)',
    },
    {
      id: 'response-rate',
      label: 'Response Rate',
      value: loading ? '—' : formatPercent(data.responseRate),
      meta: loading
        ? 'Calculating response ratio...'
        : 'Submitted roles receiving a response',
      accent: 'var(--chart-3)',
    },
    {
      id: 'interview-rate',
      label: 'Interview Rate',
      value: loading ? '—' : formatPercent(data.interviewRate),
      meta: loading
        ? 'Calculating interview ratio...'
        : `${data.interviewingCount} currently interviewing`,
      accent: 'var(--color-warning)',
    },
    {
      id: 'offer-rate',
      label: 'Offer Rate',
      value: loading ? '—' : formatPercent(data.offerRate),
      meta: loading
        ? 'Calculating offer ratio...'
        : `${offersCount} offer${offersCount === 1 ? '' : 's'} received`,
      accent: 'var(--chart-4)',
    },
  ];

  return (
    <section
      className="kpi-grid"
      aria-label="Application analytics summary metrics"
      aria-busy={loading ? 'true' : 'false'}
    >
      {cards.map((card, index) => (
        <GlowCard
          as="article"
          key={card.id}
          className="kpi-card"
          delayIndex={index}
          style={{ borderTop: `3px solid ${card.accent}` }}
        >
          <span className="kpi-label">{card.label}</span>
          <span className="kpi-value">{card.value}</span>
          <span className="kpi-meta">{card.meta}</span>
        </GlowCard>
      ))}
    </section>
  );
}
