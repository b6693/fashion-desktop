import { useCallback, useState } from 'react';
import type { Size } from '../../../domain/sizes/Size';
import type { SizeWithUsage } from '../../../ports/repositories/SizeRepository';
import type { Result } from '../../../shared/Result';
import { ConfirmDialog } from '../../components/Dialog';
import { ActionError, EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill, sizeTypeLabel } from '../labels';
import { SizeFormDialog } from './SizeFormDialog';

const t = he.sizes;

/** Settings → general size table [BP §13] (docs/02-ui-spec.md §11): add, edit, reorder, deactivate, delete. */
export const SizesManager = ({ onChanged }: { onChanged?: () => void }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const load = useCallback(() => useCases.sizes.list({ includeInactive: true }), [useCases]);
  const { state, reload } = useAsyncResult(load);
  const action = useSubmit();
  const [editing, setEditing] = useState<Size | 'new' | null>(null);
  const [deleting, setDeleting] = useState<SizeWithUsage | null>(null);

  const refresh = async () => {
    await reload();
    onChanged?.();
  };

  const run = async <T,>(work: () => Promise<Result<T>>, message: (value: T) => string) => {
    const result = await action.submit(work);
    if (result?.ok) {
      toast(message(result.value));
      await refresh();
    }
    return result;
  };

  const sizes = state.status === 'success' ? state.value : [];

  return (
    <section className="panel" aria-label={t.title}>
      <div className="panel-header">
        <h3>{t.title}</h3>
        <button type="button" className="button button--small" onClick={() => setEditing('new')}>
          {t.newSize}
        </button>
      </div>
      <p className="muted">{t.orderHint}</p>
      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && sizes.length === 0 && <EmptyView message={t.empty} />}
      {sizes.length > 0 && (
        <div className="table-scroll">
        <table className="table table--compact table--dense">
          <thead>
            <tr>
              <th>{t.columns.label}</th>
              <th>{t.columns.type}</th>
              <th>{t.columns.usage}</th>
              <th>
                <span className="visually-hidden">{he.app.edit}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sizes.map((size, index) => (
              <tr key={size.id} className={size.isActive ? undefined : 'row--inactive'}>
                <td>
                  <bdi dir="ltr" className="size-label">
                    {size.label}
                  </bdi>
                  {!size.isActive && <span className="badge">{t.inactive}</span>}
                </td>
                <td>{sizeTypeLabel(size.sizeType)}</td>
                <td>{size.usageCount > 0 ? fill(t.inUse, { count: size.usageCount }) : <span className="muted">{he.app.none}</span>}</td>
                <td className="row-actions row-actions--nowrap">
                  <button type="button" className="button button--ghost button--small" aria-label={`${t.moveUp}: ${size.label}`} disabled={index === 0 || action.submitting} onClick={() => run(() => useCases.sizes.move(size.id, 'up'), () => t.saved)}>
                    ▲
                  </button>
                  <button type="button" className="button button--ghost button--small" aria-label={`${t.moveDown}: ${size.label}`} disabled={index === sizes.length - 1 || action.submitting} onClick={() => run(() => useCases.sizes.move(size.id, 'down'), () => t.saved)}>
                    ▼
                  </button>
                  <button type="button" className="button button--ghost button--small" onClick={() => setEditing(size)}>
                    {he.app.edit}
                  </button>
                  <button type="button" className="button button--ghost button--small" disabled={action.submitting} onClick={() => run(() => useCases.sizes.setActive(size.id, !size.isActive), () => t.saved)}>
                    {size.isActive ? t.deactivate : t.activate}
                  </button>
                  <button type="button" className="button button--ghost button--small" onClick={() => setDeleting(size)}>
                    {he.app.delete}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
      {deleting === null && <ActionError error={action.error} />}
      {editing !== null && (
        <SizeFormDialog
          size={editing === 'new' ? null : editing}
          allSizes={sizes}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            toast(t.saved);
            void refresh();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`${t.deleteTitle}: ${deleting.label}`}
          message={t.deleteConfirm}
          confirmLabel={he.app.delete}
          busy={action.submitting}
          error={action.error ? errorMessage(action.error) : null}
          onCancel={() => {
            setDeleting(null);
            action.clearError();
          }}
          onConfirm={async () => {
            const result = await run(() => useCases.sizes.delete(deleting.id), (outcome) => (outcome === 'deleted' ? t.deleted : t.deactivatedInUse));
            if (result?.ok) setDeleting(null);
          }}
        />
      )}
    </section>
  );
};
