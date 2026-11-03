import { useCallback, useState } from 'react';
import type { ModelSummary } from '../../../ports/repositories/ModelRepository';
import type { ModelSizeView } from '../../../ports/repositories/SizeRepository';
import type { Result } from '../../../shared/Result';
import { ConfirmDialog } from '../../components/Dialog';
import { ActionError, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { loadAll } from '../../lib/loadAll';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { modelSizeSourceLabel } from '../labels';
import { AddModelSizes } from './AddModelSizes';

const t = he.modelSizes;

type Pending = { kind: 'deactivate' | 'delete'; size: ModelSizeView };

/**
 * Model card → Sizes tab (docs/02-ui-spec.md §8.3; BR-06, BR-07, D-19, D-20): the model's own size list.
 * The base size cannot be deactivated or deleted before another size becomes the base.
 */
export const ModelSizesTab = ({ model, onChanged }: { model: ModelSummary; onChanged: () => void }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const load = useCallback(
    () =>
      loadAll({
        modelSizes: useCases.modelSizes.list(model.id),
        sizes: useCases.sizes.list(),
        sets: useCases.sizeSets.list(),
      }),
    [useCases, model.id],
  );
  const { state, reload } = useAsyncResult(load);
  const action = useSubmit();
  const [pending, setPending] = useState<Pending | null>(null);

  const run = async <T,>(work: () => Promise<Result<T>>, message: string | ((value: T) => string)) => {
    const result = await action.submit(work);
    if (result?.ok) {
      toast(typeof message === 'string' ? message : message(result.value));
      setPending(null);
      await reload();
      onChanged();
    }
  };

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const { modelSizes, sizes, sets } = state.value;
  const isBase = (s: ModelSizeView) => s.sizeId === model.baseSizeId;

  return (
    <section aria-label={t.title}>
      {model.baseSizeId === null && modelSizes.length > 0 && <p className="notice">{t.noBase}</p>}
      {modelSizes.length === 0 ? (
        <p className="muted">{t.empty}</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>{t.columns.order}</th>
              <th>{t.columns.label}</th>
              <th>{t.columns.status}</th>
              <th>{t.columns.source}</th>
              <th>{t.columns.actions}</th>
            </tr>
          </thead>
          <tbody>
            {modelSizes.map((size, index) => (
              <tr key={size.id} className={size.isActive ? undefined : 'row--inactive'}>
                <td>
                  <bdi dir="ltr">{size.sortOrder}</bdi>
                </td>
                <td>
                  <bdi dir="ltr" className={isBase(size) ? 'size-label size-label--base' : 'size-label'}>
                    {size.label}
                  </bdi>
                  {isBase(size) && <span className="badge badge--status">{t.baseMark}</span>}
                </td>
                <td>{size.isActive ? t.active : <span className="badge">{t.inactive}</span>}</td>
                <td>{modelSizeSourceLabel(size.source)}</td>
                <td className="row-actions">
                  <button type="button" className="button button--ghost button--small" aria-label={`${he.sizes.moveUp}: ${size.label}`} disabled={index === 0 || action.submitting} onClick={() => run(() => useCases.modelSizes.move(size.id, 'up'), t.moved)}>
                    ▲
                  </button>
                  <button type="button" className="button button--ghost button--small" aria-label={`${he.sizes.moveDown}: ${size.label}`} disabled={index === modelSizes.length - 1 || action.submitting} onClick={() => run(() => useCases.modelSizes.move(size.id, 'down'), t.moved)}>
                    ▼
                  </button>
                  {size.isActive && !isBase(size) && (
                    <button type="button" className="button button--ghost button--small" disabled={action.submitting} onClick={() => run(() => useCases.modelSizes.setBase(size.id), t.baseChanged)}>
                      {t.setBase}
                    </button>
                  )}
                  {size.isActive ? (
                    <button type="button" className="button button--ghost button--small" onClick={() => setPending({ kind: 'deactivate', size })}>
                      {t.deactivate}
                    </button>
                  ) : (
                    <button type="button" className="button button--ghost button--small" disabled={action.submitting} onClick={() => run(() => useCases.modelSizes.setActive(size.id, true), t.reactivated)}>
                      {t.activate}
                    </button>
                  )}
                  <button type="button" className="button button--ghost button--small" onClick={() => setPending({ kind: 'delete', size })}>
                    {he.app.delete}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {pending === null && <ActionError error={action.error} />}

      <AddModelSizes
        modelSizes={modelSizes}
        sizes={sizes}
        sets={sets}
        busy={action.submitting}
        onAddSize={(sizeId) => run(() => useCases.modelSizes.add(model.id, sizeId), t.added)}
        onAddSet={(setId) => run(() => useCases.modelSizes.addFromSet(model.id, setId), t.addedFromSet)}
      />

      {pending && (
        <ConfirmDialog
          title={`${pending.kind === 'delete' ? t.deleteTitle : t.deactivateTitle}: ${pending.size.label}`}
          message={pending.kind === 'delete' ? t.deleteConfirm : t.deactivateConfirm}
          confirmLabel={pending.kind === 'delete' ? he.app.delete : t.deactivate}
          busy={action.submitting}
          error={action.error ? errorMessage(action.error) : null}
          onCancel={() => {
            setPending(null);
            action.clearError();
          }}
          onConfirm={() =>
            pending.kind === 'delete'
              ? run(() => useCases.modelSizes.delete(pending.size.id), (outcome) => (outcome === 'deleted' ? t.deleted : t.deletedAsDeactivated))
              : run(() => useCases.modelSizes.setActive(pending.size.id, false), t.deactivated)
          }
        />
      )}
    </section>
  );
};
