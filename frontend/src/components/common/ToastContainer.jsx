import { useToast } from '../../context/ToastContext.jsx';

function ToastIcon({ type }) {
  if (type === 'loading') {
    return (
      <span className="jt-toast-spinner" aria-hidden="true" />
    );
  }

  if (type === 'success') {
    return (
      <svg
        className="jt-toast-check"
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M3.2 8.4 6.5 11.6 12.8 4.8"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (type === 'error') {
    return (
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M5 5l6 6M11 5l-6 6"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8" cy="5" r="1.1" fill="currentColor" />
      <path
        d="M8 7.5v4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ToastContainer() {
  const { toasts, dismiss } = useToast();

  if (!toasts || toasts.length === 0) {
    return null;
  }

  return (
    <div
      className="jt-toast-viewport"
      role="region"
      aria-label="Live status notifications"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          aria-live={toast.type === 'error' ? 'assertive' : 'polite'}
          className={`jt-toast-pill jt-toast-pill--${toast.type} ${
            toast.exiting ? 'is-exiting' : ''
          }`.trim()}
        >
          <span className="jt-toast-ring" aria-hidden="true">
            <span className="jt-toast-ring-inner">
              <ToastIcon type={toast.type} />
            </span>
          </span>

          <div className="jt-toast-copy">
            <span className="jt-toast-message">{toast.message}</span>
            {toast.detail ? (
              <span className="jt-toast-detail">{toast.detail}</span>
            ) : null}
          </div>

          <button
            type="button"
            className="jt-toast-close"
            aria-label="Dismiss notification"
            onClick={() => dismiss(toast.id)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
