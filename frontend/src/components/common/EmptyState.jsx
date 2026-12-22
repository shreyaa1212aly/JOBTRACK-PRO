export function EmptyState({ title, description, action = null, icon = null }) {
  return (
    <div className="empty-state">
      {icon ? <div aria-hidden="true">{icon}</div> : null}
      <h3 className="empty-state-title">{title}</h3>
      {description ? <p className="empty-state-description">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function LoadingState({ label = 'Loading...' }) {
  return (
    <div className="empty-state" role="status" aria-live="polite">
      <div className="spinner" aria-hidden="true" />
      <p className="text-sm text-secondary">{label}</p>
    </div>
  );
}

export function ErrorBanner({ message, onRetry = null }) {
  if (!message) return null;
  return (
    <div className="alert alert-error justify-between items-center mb-4" role="alert">
      <span>{message}</span>
      {onRetry ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}
