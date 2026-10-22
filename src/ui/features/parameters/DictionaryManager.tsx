import { useCallback, useState } from 'react';
import type { DictionaryEntry } from '../../../domain/parameters/ParameterDictionary';
import type { DictionaryEntryWithUsage } from '../../../ports/repositories/ParameterRepository';
import type { Result } from '../../../shared/Result';
import { ConfirmDialog } from '../../components/Dialog';
import { ActionError, EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';
import { DictionaryFormDialog } from './DictionaryFormDialog';

const t = he.dictionary;

/** Settings → parameter library [SYS §14, BP §10] (docs/02-ui-spec.md §11). */
export const DictionaryManager = () => {
  const useCases = useUseCases();
  const toast = useToast();
  const load = useCallback(() => useCases.parameterDictionary.list({ includeInactive: true }), [useCases]);
  const { state, reload } = useAsyncResult(load);
  const action = useSubmit();
  const [editing, setEditing] = useState<DictionaryEntry | 'new' | null>(null);
  const [deleting, setDeleting] = useState<DictionaryEntryWithUsage | null>(null);

  const run = async <T,>(work: () => Promise<Result<T>>, message: (value: T) => string) => {
    const result = await action.submit(work);
    if (result?.ok) {
      toast(message(result.value));
      await reload();
    }
    return result;
  };

  const entries = state.status === 'success' ? state.value : [];

  return (
    <section className="panel panel--wide" aria-label={t.title}>
      <div className="panel-header">
        <h3>{t.title}</h3>
        <button type="button" className="button button--small" onClick={() => setEditing('new')}>
          {t.newEntry}
        </button>
      </div>
      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && entries.length === 0 && <EmptyView message={t.empty} />}
      {entries.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th>{t.columns.name}</th>
              <th>{t.columns.category}</th>
              <th>{t.columns.description}</th>
              <th>{t.columns.usage}</th>
              <th>{t.columns.status}</th>
              <th>
                <span className="visually-hidden">{he.app.edit}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id} className={entry.isActive ? undefined : 'row--inactive'}>
                <td>{entry.name}</td>
                <td>{entry.category ?? he.app.none}</td>
                <td className="pre-line">{entry.description ?? he.app.none}</td>
                <td>{entry.usageCount > 0 ? fill(t.inUse, { count: entry.usageCount }) : he.sizes.notInUse}</td>
                <td>{entry.isActive ? he.sizes.active : <span className="badge">{he.sizes.inactive}</span>}</td>
                <td className="row-actions">
                  <button type="button" className="button button--ghost button--small" onClick={() => setEditing(entry)}>
                    {he.app.edit}
                  </button>
                  <button type="button" className="button button--ghost button--small" disabled={action.submitting} onClick={() => run(() => useCases.parameterDictionary.setActive(entry.id, !entry.isActive), () => t.saved)}>
                    {entry.isActive ? he.sizes.deactivate : he.sizes.activate}
                  </button>
                  <button type="button" className="button button--ghost button--small" onClick={() => setDeleting(entry)}>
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
        <DictionaryFormDialog
          entry={editing === 'new' ? null : editing}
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
            const result = await run(() => useCases.parameterDictionary.delete(deleting.id), (outcome) => (outcome === 'deleted' ? t.deleted : t.deactivatedInUse));
            if (result?.ok) setDeleting(null);
          }}
        />
      )}
    </section>
  );
};
