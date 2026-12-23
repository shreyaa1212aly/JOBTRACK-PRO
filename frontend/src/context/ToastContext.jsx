import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

const ToastContext = createContext(null);

const DEFAULT_DURATION = {
  success: 3600,
  info: 3600,
  error: 5200,
  loading: 0,
};

const NOOP_TOAST = {
  toasts: [],
  notify: () => null,
  success: () => null,
  error: () => null,
  info: () => null,
  loading: () => null,
  update: () => {},
  dismiss: () => {},
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());
  const seqRef = useRef(0);

  const clearTimer = useCallback((id) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id) => {
      if (!id) return;
      clearTimer(id);
      setToasts((prev) =>
        prev.map((item) => (item.id === id ? { ...item, exiting: true } : item))
      );
      const exitTimer = setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
        timersRef.current.delete(`exit-${id}`);
      }, 220);
      timersRef.current.set(`exit-${id}`, exitTimer);
    },
    [clearTimer]
  );

  const scheduleAutoDismiss = useCallback(
    (id, type, duration) => {
      clearTimer(id);
      const ms = duration !== undefined ? duration : DEFAULT_DURATION[type] ?? 3600;
      if (ms > 0) {
        const timer = setTimeout(() => {
          dismiss(id);
        }, ms);
        timersRef.current.set(id, timer);
      }
    },
    [clearTimer, dismiss]
  );

  const notify = useCallback(
    ({ type = 'info', message, detail = '', duration } = {}) => {
      if (!message) return null;
      seqRef.current += 1;
      const id = `toast-${Date.now()}-${seqRef.current}`;
      setToasts((prev) => {
        const next = [...prev, { id, type, message, detail, exiting: false }];
        return next.slice(-4);
      });
      scheduleAutoDismiss(id, type, duration);
      return id;
    },
    [scheduleAutoDismiss]
  );

  const update = useCallback(
    (id, { type = 'success', message, detail, duration } = {}) => {
      if (!id) {
        return notify({ type, message, detail, duration });
      }
      setToasts((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                type,
                message: message ?? item.message,
                detail: detail !== undefined ? detail : item.detail,
                exiting: false,
              }
            : item
        )
      );
      scheduleAutoDismiss(id, type, duration);
      return id;
    },
    [notify, scheduleAutoDismiss]
  );

  useEffect(() => {
    const map = timersRef.current;
    return () => {
      for (const timer of map.values()) {
        clearTimeout(timer);
      }
      map.clear();
    };
  }, []);

  const value = useMemo(
    () => ({
      toasts,
      notify,
      success: (message, detail = '', duration) =>
        notify({ type: 'success', message, detail, duration }),
      error: (message, detail = '', duration) =>
        notify({ type: 'error', message, detail, duration }),
      info: (message, detail = '', duration) =>
        notify({ type: 'info', message, detail, duration }),
      loading: (message, detail = '') =>
        notify({ type: 'loading', message, detail, duration: 0 }),
      update,
      dismiss,
    }),
    [toasts, notify, update, dismiss]
  );

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

export function useToast() {
  return useContext(ToastContext) || NOOP_TOAST;
}
