import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { he } from '../i18n/he';

// Short success messages that disappear by themselves (.claude/rules/frontend.md).
// Errors are shown inline and stay until closed – never as a toast.

const ToastContext = createContext<(message: string) => void>(() => undefined);

const TOAST_MS = 4000;

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (message === null) return undefined;
    const timer = setTimeout(() => setMessage(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [message]);

  const show = useCallback((text: string) => setMessage(text), []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {message !== null && (
        <div className="toast" role="status">
          <span>{message}</span>
          <button type="button" className="button button--ghost" onClick={() => setMessage(null)} aria-label={he.app.close}>
            ✕
          </button>
        </div>
      )}
    </ToastContext.Provider>
  );
};

export const useToast = () => useContext(ToastContext);
