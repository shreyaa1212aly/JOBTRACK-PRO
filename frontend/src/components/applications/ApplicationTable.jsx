import { Link } from 'react-router-dom';
import { APPLICATION_STATUSES, StatusBadge } from '../common/StatusBadge.jsx';

function formatSalaryRange(min, max) {
  if (min == null && max == null) return '—';
  const fmt = (n) => `$${Number(n).toLocaleString()}`;
  if (min != null && max != null) return `${fmt(min)} - ${fmt(max)}`;
  if (min != null) return `${fmt(min)}+`;
  return `Up to ${fmt(max)}`;
}

export function ApplicationTable({
  applications,
  onEdit,
  onDelete,
  onStatusChange,
  updatingId = null,
  sortBy = 'updated_at',
  sortOrder = 'desc',
  onSort,
}) {
  const renderSortButton = (column, label) => {
    if (!onSort) return label;
    const isActive = sortBy === column;
    const indicator = isActive ? (sortOrder === 'asc' ? ' ↑' : ' ↓') : '';
    return (
      <button
        type="button"
        className="btn-ghost"
        style={{
          border: 'none',
          background: 'transparent',
          padding: 0,
          fontWeight: 600,
          fontSize: 'inherit',
          textTransform: 'inherit',
          letterSpacing: 'inherit',
          color: isActive ? 'var(--color-primary)' : 'inherit',
          cursor: 'pointer',
        }}
        onClick={() => onSort(column)}
      >
        {label}
        {indicator}
      </button>
    );
  };

  return (
    <div className="table-wrapper">
      <table className="table">
        <thead>
          <tr>
            <th>{renderSortButton('company', 'Company & Role')}</th>
            <th>{renderSortButton('status', 'Status')}</th>
            <th className="hide-mobile">Mode & Location</th>
            <th>{renderSortButton('applied_date', 'Applied')}</th>
            <th className="hide-mobile">Compensation</th>
            <th className="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {applications.map((app) => (
            <tr key={app.id}>
              <td>
                <div className="flex flex-col">
                  <Link to={`/applications/${app.id}`} className="font-semibold">
                    {app.role_title}
                  </Link>
                  <span className="text-xs text-secondary">{app.company}</span>
                </div>
              </td>

              <td>
                <div className="flex items-center gap-2 flex-wrap">
                  <StatusBadge status={app.status} />
                  {onStatusChange ? (
                    <select
                      aria-label={`Change status for ${app.company} ${app.role_title}`}
                      className="select"
                      style={{ height: '28px', width: 'auto', fontSize: 'var(--text-xs)', padding: '0 8px' }}
                      value={app.status}
                      disabled={updatingId === app.id}
                      onChange={(e) => onStatusChange(app.id, e.target.value)}
                    >
                      {APPLICATION_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
              </td>

              <td className="hide-mobile">
                <div className="flex flex-col">
                  <span>{app.work_mode}</span>
                  <span className="text-xs text-muted">{app.location || 'Unspecified'}</span>
                </div>
              </td>

              <td className="mono text-xs">{app.applied_date || 'Not applied'}</td>

              <td className="mono text-xs hide-mobile">
                {formatSalaryRange(app.salary_min, app.salary_max)}
              </td>

              <td className="text-right">
                <div className="flex justify-end gap-2">
                  <Link to={`/applications/${app.id}`} className="btn btn-ghost btn-sm">
                    View
                  </Link>
                  {onEdit ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onEdit(app)}
                    >
                      Edit
                    </button>
                  ) : null}
                  {onDelete ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm text-danger"
                      onClick={() => onDelete(app)}
                    >
                      Delete
                    </button>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
