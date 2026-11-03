import { useCallback, useState } from 'react';
import type { ModelParameter } from '../../../domain/parameters/ModelParameter';
import type { Result } from '../../../shared/Result';
import { ConfirmDialog } from '../../components/Dialog';
import { ActionError, EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { ParameterFormDialog } from './ParameterFormDialog';

const t = he.parameters;

/** Model card → Parameters tab (docs/02-ui-spec.md §8.4; BR-19). */
export const ParametersTab = ({ modelId }: { modelId: string }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const load = useCallback(() => useCases.parameters.list(modelId), [useCases, modelId]);
  const { state, reload } = useAsyncResult(load);
  const action = useSubmit();
  const [editing, setEditing] = useState<ModelParameter | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ModelParameter | null>(null);

  const run = async <T,>(work: () => Promise<Result<T>>, message: string | ((value: T) => string)) => {
    const result = await action.submit(work);
    if (result?.ok) {
      toast(typeof message === 'string' ? message : message(result.value));
      setDeleting(null);
      await reload();
    }
  };

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const parameters = state.value;

  return (
    <section aria-label={t.title}>
      <div className="toolbar">
        <button type="button" className="button" onClick={() => setEditing('new')}>
          {t.newParameter}
        </button>
      </div>
      {parameters.length === 0 ? (
        <EmptyView message={t.empty} />
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>{t.columns.order}</th>
              <th>{t.columns.letter}</th>
              <th>{t.columns.name}</th>
              <th>{t.columns.source}</th>
              <th>{t.columns.notes}</th>
              <th>
                <span className="visually-hidden">{he.app.edit}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {parameters.map((p, index) => (
              <tr key={p.id}>
                <td>
                  <bdi dir="ltr">{p.sortOrder}</bdi>
                </td>
                <td>
                  <bdi dir="ltr" className="parameter-letter">
                    {p.letter}
                  </bdi>
                </td>
                <td>{p.name}</td>
                <td>{he.parameterSource[p.source]}</td>
                <td className="pre-line">{p.notes ?? he.app.none}</td>
                <td className="row-actions">
                  <button type="button" className="button button--ghost button--small" aria-label={`${he.sizes.moveUp}: ${p.letter}`} disabled={index === 0 || action.submitting} onClick={() => run(() => useCases.parameters.move(p.id, 'up'), t.moved)}>
                    ▲
                  </button>
                  <button type="button" className="button button--ghost button--small" aria-label={`${he.sizes.moveDown}: ${p.letter}`} disabled={index === parameters.length - 1 || action.submitting} onClick={() => run(() => useCases.parameters.move(p.id, 'down'), t.moved)}>
                    ▼
                  </button>
                  <button type="button" className="button button--ghost button--small" onClick={() => setEditing(p)}>
                    {he.app.edit}
                  </button>
                  <button type="button" className="button button--ghost button--small" onClick={() => setDeleting(p)}>
                    {he.app.delete}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {deleting === null && <ActionError error={action.error} />}
      {editing !== null && (
        <ParameterFormDialog
          modelId={modelId}
          parameter={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            toast(message);
            void reload();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`${t.deleteTitle}: ${deleting.letter} – ${deleting.name}`}
          message={t.deleteConfirm}
          confirmLabel={he.app.delete}
          busy={action.submitting}
          error={action.error ? errorMessage(action.error) : null}
          onCancel={() => {
            setDeleting(null);
            action.clearError();
          }}
          onConfirm={() => run(() => useCases.parameters.delete(deleting.id), (outcome) => (outcome === 'deleted' ? t.deleted : t.removedSoftly))}
        />
      )}
    </section>
  );
};
