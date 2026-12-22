import { useCallback, useEffect, useState } from 'react';
import { analyticsApi, exportsApi } from '../api/client.js';
import { AnalyticsMetricsGrid } from '../components/analytics/AnalyticsMetricsGrid.jsx';
import { ApplicationTrendsChart } from '../components/analytics/ApplicationTrendsChart.jsx';
import { StatusDistributionChart } from '../components/analytics/StatusDistributionChart.jsx';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/EmptyState.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';

export function AnalyticsPage() {
  const [months, setMonths] = useState(6);
  const [summary, setSummary] = useState(null);
  const [distribution, setDistribution] = useState([]);
  const [workModes, setWorkModes] = useState([]);
  const [trends, setTrends] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportingFormat, setExportingFormat] = useState(null);
  const [exportError, setExportError] = useState('');

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [summaryRes, distRes, trendsRes] = await Promise.all([
        analyticsApi.summary(),
        analyticsApi.distribution(),
        analyticsApi.trends(months),
      ]);
      setSummary(summaryRes.summary || null);
      setDistribution(distRes.distribution || []);
      setWorkModes(distRes.workModes || []);
      setTrends(trendsRes.trends || []);
      setRecentActivity(trendsRes.recentActivity || []);
    } catch (err) {
      setError(err.message || 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, [months]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleExport = async (format) => {
    setExportingFormat(format);
    setExportError('');
    try {
      if (format === 'csv') {
        await exportsApi.downloadAnalyticsCsv({ months });
      } else {
        await exportsApi.downloadAnalyticsPdf({ months });
      }
    } catch (err) {
      setExportError(err?.message || `Failed to export analytics ${format.toUpperCase()}`);
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Analytics</h1>
          <p className="page-subtitle">
            Conversion rates, stage distribution, and application momentum over time.
          </p>
        </div>

        <div className="page-actions">
          <label htmlFor="analytics-months" className="label" style={{ marginBottom: 0 }}>
            Trend Window
          </label>
          <select
            id="analytics-months"
            className="select"
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            style={{ width: 'auto' }}
          >
            <option value={3}>Last 3 months</option>
            <option value={6}>Last 6 months</option>
            <option value={12}>Last 12 months</option>
            <option value={24}>Last 24 months</option>
          </select>

          <div className="export-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(exportingFormat)}
              onClick={() => handleExport('csv')}
            >
              {exportingFormat === 'csv' ? 'Exporting CSV...' : 'Export CSV'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(exportingFormat)}
              onClick={() => handleExport('pdf')}
            >
              {exportingFormat === 'pdf' ? 'Exporting PDF...' : 'Export PDF'}
            </button>
          </div>
        </div>
      </div>

      <ErrorBanner message={error || exportError} onRetry={loadAnalytics} />

      <AnalyticsMetricsGrid summary={summary} loading={loading} />

      <div className="charts-grid mb-6">
        <StatusDistributionChart
          distribution={distribution}
          workModes={workModes}
          loading={loading}
        />
        <ApplicationTrendsChart
          trends={trends}
          recentActivity={recentActivity}
          loading={loading}
        />
      </div>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Pipeline Stage Breakdown</h2>
            <p className="card-subtitle">Exact counts and share across every application stage</p>
          </div>
        </div>

        {loading ? (
          <LoadingState label="Calculating breakdown..." />
        ) : distribution.length === 0 ? (
          <EmptyState
            title="No analytics data available"
            description="Add applications to view stage-by-stage breakdown percentages."
          />
        ) : (
          <div className="table-wrapper" style={{ boxShadow: 'none', border: 'none' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Stage</th>
                  <th>Applications</th>
                  <th>Share</th>
                </tr>
              </thead>
              <tbody>
                {distribution.map((row) => (
                  <tr key={row.status}>
                    <td>
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="mono">{row.count}</td>
                    <td className="mono">{Number(row.percentage || 0).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
