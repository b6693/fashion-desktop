import { useEffect, useId, useRef, type ReactNode } from 'react';
import { he } from '../i18n/he';

/**
 * Modal dialog: Escape and the close button call onClose; focus moves into the dialog.
 * `wide` – a wider dialog at the top of the screen, for editors whose height changes while working (grading rules).
 */
export const Dialog = ({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) => {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const first = panel.current?.querySelector<HTMLElement>('input, select, textarea, button');
    first?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className={wide ? 'dialog-backdrop dialog-backdrop--top' : 'dialog-backdrop'}>
      <div ref={panel} className={wide ? 'dialog dialog--wide' : 'dialog'} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="dialog-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="button button--ghost" onClick={onClose} aria-label={he.app.close}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

/** Confirmation for destructive actions (.claude/rules/frontend.md). */
export const ConfirmDialog = ({
  title,
  message,
  confirmLabel,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) => (
  <Dialog title={title} onClose={onCancel}>
    <p>{message}</p>
    {error && (
      <p className="form-error" role="alert">
        {error}
      </p>
    )}
    <div className="dialog-actions">
      <button type="button" className="button button--danger" onClick={onConfirm} disabled={busy}>
        {confirmLabel}
      </button>
      <button type="button" className="button button--secondary" onClick={onCancel}>
        {he.app.cancel}
      </button>
    </div>
  </Dialog>
);
