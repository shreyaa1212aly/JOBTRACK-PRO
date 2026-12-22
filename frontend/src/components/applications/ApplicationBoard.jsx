import { Link } from 'react-router-dom';
import { APPLICATION_STATUSES, StatusBadge } from '../common/StatusBadge.jsx';

export function ApplicationBoard({
  applications,
  onStatusChange,
  onEdit,
  updatingId = null,
}) {
  const grouped = APPLICATION_STATUSES.reduce((acc, status) => {
    acc[status] = [];
    return acc;
  }, {});

  for (const app of applications) {
    const bucket = grouped[app.status] ? app.status : 'Saved';
    grouped[bucket].push(app);
  }

  return (
    <div className="kanban-board" role="region" aria-label="Applications pipeline board">
      {APPLICATION_STATUSES.map((status) => {
        const items = grouped[status];
        return (
          <section key={status} className="kanban-column" aria-label={`${status} column`}>
            <header className="kanban-column-header">
              <StatusBadge status={status} />
              <span className="kanban-column-count">{items.length}</span>
            </header>

            <div className="kanban-column-body">
              {items.length === 0 ? (
                <p className="text-xs text-muted" style={{ padding: 'var(--space-2)' }}>
                  No {status.toLowerCase()} roles
                </p>
              ) : (
                items.map((app) => (
                  <article key={app.id} className="kanban-card">
                    <div>
                      <Link to={`/applications/${app.id}`} className="kanban-card-title">
                        {app.role_title}
                      </Link>
                      <div className="kanban-card-company">{app.company}</div>
                    </div>

                    <div className="kanban-card-meta">
                      <span>{app.work_mode}</span>
                      <span className="mono">{app.applied_date || 'Saved'}</span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-1">
                      <select
                        aria-label={`Move ${app.company} ${app.role_title} to status`}
                        className="select"
                        style={{ height: '28px', fontSize: 'var(--text-xs)', padding: '0 6px' }}
                        value={app.status}
                        disabled={updatingId === app.id}
                        onChange={(e) => onStatusChange?.(app.id, e.target.value)}
                      >
                        {APPLICATION_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>

                      {onEdit ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ height: '28px', padding: '0 8px' }}
                          onClick={() => onEdit(app)}
                        >
                          Edit
                        </button>
                      ) : null}
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
