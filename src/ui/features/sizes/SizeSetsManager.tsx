import { useCallback, useState } from 'react';
import type { SizeSetDetail } from '../../../ports/repositories/SizeRepository';
import type { Result } from '../../../shared/Result';
import { ConfirmDialog } from '../../components/Dialog';
import { ActionError, EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { loadAll } from '../../lib/loadAll';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';
import { SizeSetFormDialog } from './SizeSetFormDialog';
import { toSizeOptions } from './SizeListEditor';

const t = he.sizeSets;

/** Settings → size sets [BP §14–15] (docs/02-ui-spec.md §11). Changing a set never changes existing models. */
export const SizeSetsManager = () => {
  const useCases = useUseCases();
  const toast = useToast();
  const load = useCallback(
    () => loadAll({ sets: useCases.sizeSets.list({ includeInactive: true }), sizes: useCases.sizes.list({ includeInactive: true }) }),
    [useCases],
  );
  const { state, reload } = useAsyncResult(load);
  const action = useSubmit();
  const [editing, setEditing] = useState<SizeSetDetail | 'new' | null>(null);
  const [deleting, setDeleting] = useState<SizeSetDetail | null>(null);

  const run = async <T,>(work: () => Promise<Result<T>>, message: (value: T) => string) => {
    const result = await action.submit(work);
    if (result?.ok) {
      toast(message(result.value));
      await reload();
    }
    return result;
  };

  const sets = state.status === 'success' ? state.value.sets : [];
  const sizes = state.status === 'success' ? toSizeOptions(state.value.sizes) : [];
  const canCreate = sizes.some((s) => s.isActive);

  return (
    <section className="panel" aria-label={t.title}>
      <div className="panel-header">
        <h3>{t.title}</h3>
        <button type="button" className="button button--small" onClick={() => setEditing('new')} disabled={!canCreate}>
          {t.newSet}
        </button>
      </div>
      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && !canCreate && <p className="muted">{t.defineSizesFirst}</p>}
      {state.status === 'success' && sets.length === 0 && <EmptyView message={t.empty} />}
      {sets.length > 0 && (
        <div className="table-scroll">
        <table className="table table--compact table--dense">
          <thead>
            <tr>
              <th>{t.columns.name}</th>
              <th>{t.columns.sizes}</th>
              <th>{t.columns.base}</th>
              <th>{t.columns.usage}</th>
              <th>{t.columns.status}</th>
              <th>
                <span className="visually-hidden">{he.app.edit}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sets.map((set) => (
              <tr key={set.id} className={set.isActive ? undefined : 'row--inactive'}>
                <td>{set.name}</td>
                <td>
                  <span className="size-chips">
                    {set.items.map((item) =>
                      item.sizeIsActive ? (
                        <bdi key={item.id} dir="ltr" className="size-chip">
                          {item.label}
                        </bdi>
                      ) : (
                        // Inactive sizes stay in the set but are skipped when a model is created from it.
                        <span key={item.id} className="size-chip size-chip--inactive" title={he.sizeSets.inactiveSizeHint}>
                          <bdi dir="ltr">{item.label}</bdi> ({he.sizes.inactive})
                        </span>
                      ),
                    )}
                  </span>
                </td>
                <td>{set.defaultBaseSizeLabel ? <bdi dir="ltr">{set.defaultBaseSizeLabel}</bdi> : he.app.none}</td>
                <td>{set.usageCount > 0 ? fill(t.inUse, { count: set.usageCount }) : he.sizes.notInUse}</td>
                <td>{set.isActive ? he.sizes.active : <span className="badge">{he.sizes.inactive}</span>}</td>
                <td className="row-actions">
                  <button type="button" className="button button--ghost button--small" onClick={() => setEditing(set)}>
                    {he.app.edit}
                  </button>
                  <button type="button" className="button button--ghost button--small" disabled={action.submitting} onClick={() => run(() => useCases.sizeSets.setActive(set.id, !set.isActive), () => t.saved)}>
                    {set.isActive ? he.sizes.deactivate : he.sizes.activate}
                  </button>
                  <button type="button" className="button button--ghost button--small" onClick={() => setDeleting(set)}>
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
        <SizeSetFormDialog
          set={editing === 'new' ? null : editing}
          sizes={sizes}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            toast(t.saved);
            void reload();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`${t.deleteTitle}: ${deleting.name}`}
          message={t.deleteConfirm}
          confirmLabel={he.app.delete}
          busy={action.submitting}
          error={action.error ? errorMessage(action.error) : null}
          onCancel={() => {
            setDeleting(null);
            action.clearError();
          }}
          onConfirm={async () => {
            const result = await run(() => useCases.sizeSets.delete(deleting.id), (outcome) => (outcome === 'deleted' ? t.deleted : t.deactivatedInUse));
            if (result?.ok) setDeleting(null);
          }}
        />
      )}
    </section>
  );
};
