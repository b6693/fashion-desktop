import type { KeyboardEvent, ReactNode } from 'react';
import type { ExportKind } from '../../../domain/export/exportTable';
import type { Result } from '../../../shared/Result';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { useSubmit } from '../../lib/useSubmit';
import { useCapabilities } from '../../ServicesProvider';

const t = he.tableCopy;

/** Ctrl+C (any keyboard layout – the physical C key), not inside a field being edited. */
const isCopyShortcut = (event: KeyboardEvent<HTMLElement>): boolean =>
  (event.ctrlKey || event.metaKey) &&
  !event.altKey &&
  !event.shiftKey &&
  event.code === 'KeyC' &&
  !(event.target instanceof HTMLElement && event.target.closest('input, textarea, select') !== null);

/**
 * D-43: copies the table for the product file, in the export layout – "copy for sample" (base size) and
 * "copy for production" (every size), and Ctrl+C inside the table (every size). Shown only where the
 * runtime has a clipboard (canCopyToClipboard); otherwise just the table.
 */
export const TableCopy = ({ copy, children }: { copy: (kind: ExportKind) => Promise<Result<null>>; children: ReactNode }) => {
  const capabilities = useCapabilities();
  const toast = useToast();
  const action = useSubmit();
  if (!capabilities.canCopyToClipboard) return <>{children}</>;

  const run = async (kind: ExportKind) => {
    const result = await action.submit(() => copy(kind));
    if (result?.ok) toast(t.copied);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!isCopyShortcut(event)) return;
    event.preventDefault();
    if (!action.submitting) void run('production');
  };

  return (
    <>
      <div className="toolbar" role="group" aria-label={t.label}>
        <button type="button" className="button button--secondary" onClick={() => void run('sample')} disabled={action.submitting}>
          {t.sample}
        </button>
        <button type="button" className="button button--secondary" onClick={() => void run('production')} disabled={action.submitting}>
          {t.production}
        </button>
        <span className="field-hint">{t.hint}</span>
      </div>
      {action.error && (
        <p className="form-error" role="alert">
          {errorMessage(action.error)}
        </p>
      )}
      {/* A click on the table focuses this area (tabIndex -1), so Ctrl+C reaches it; the cells keep their own keys. */}
      <div className="table-copy-area" tabIndex={-1} onKeyDown={onKeyDown}>
        {children}
      </div>
    </>
  );
};
