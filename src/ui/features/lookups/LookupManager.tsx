import { useCallback, useState, type FormEvent } from 'react';
import type { LookupItemWithUsage } from '../../../ports/repositories/LookupRepository';
import type { Result } from '../../../shared/Result';
import { ConfirmDialog } from '../../components/Dialog';
import { ActionError, EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';

const t = he.lookups;

/** Settings → value lists (docs/02-ui-spec.md §11, D-25): add, rename, reorder, deactivate, delete unused. */
export const LookupManager = ({ kind, title }: { kind: 'modelTypes' | 'modelCategories'; title: string }) => {
  const useCases = useUseCases()[kind];
  const toast = useToast();
  const load = useCallback(() => useCases.list({ includeInactive: true }), [useCases]);
  const { state, reload } = useAsyncResult(load);
  const action = useSubmit();
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<LookupItemWithUsage | null>(null);

  const run = async (work: () => Promise<Result<unknown>>, after?: () => void) => {
    const result = await action.submit(work);
    if (result?.ok) {
      after?.();
      toast(t.saved);
      await reload();
    }
  };

  const onAdd = (event: FormEvent) => {
    event.preventDefault();
    void run(() => useCases.create(newName), () => setNewName(''));
  };

  const nameError = fieldErrorMessages(action.error, { name: he.duplicateMessages.lookup })['name'];

  return (
    <section className="panel" aria-label={title}>
      <h3>{title}</h3>
      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && state.value.length === 0 && <EmptyView message={t.empty} />}
      {state.status === 'success' && state.value.length > 0 && (
        <ul className="lookup-list">
          {state.value.map((item, index) => (
            <li key={item.id} className={item.isActive ? undefined : 'lookup-list__inactive'}>
              {editing?.id === item.id ? (
                <form
                  className="inline-add"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void run(() => useCases.rename(item.id, editing.name), () => setEditing(null));
                  }}
                >
                  <input aria-label={t.name} value={editing.name} onChange={(e) => setEditing({ id: item.id, name: e.target.value })} />
                  <button type="submit" className="button button--small" disabled={action.submitting}>
                    {he.app.save}
                  </button>
                  <button type="button" className="button button--ghost button--small" onClick={() => setEditing(null)}>
                    {he.app.cancel}
                  </button>
                </form>
              ) : (
                <span className="lookup-name">
                  {item.name}
                  {!item.isActive && <span className="badge">{t.inactive}</span>}
                  {item.usageCount > 0 && <span className="muted"> · {t.inUse.replace('{count}', String(item.usageCount))}</span>}
                </span>
              )}
              <span className="row-actions">
                <button type="button" className="button button--ghost button--small" aria-label={`${t.moveUp}: ${item.name}`} disabled={index === 0 || action.submitting} onClick={() => run(() => useCases.move(item.id, 'up'))}>
                  ▲
                </button>
                <button type="button" className="button button--ghost button--small" aria-label={`${t.moveDown}: ${item.name}`} disabled={index === state.value.length - 1 || action.submitting} onClick={() => run(() => useCases.move(item.id, 'down'))}>
                  ▼
                </button>
                <button type="button" className="button button--ghost button--small" onClick={() => setEditing({ id: item.id, name: item.name })}>
                  {t.rename}
                </button>
                <button type="button" className="button button--ghost button--small" disabled={action.submitting} onClick={() => run(() => useCases.setActive(item.id, !item.isActive))}>
                  {item.isActive ? t.deactivate : t.activate}
                </button>
                <button type="button" className="button button--ghost button--small" onClick={() => setDeleting(item)}>
                  {he.app.delete}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <form className="inline-add" onSubmit={onAdd}>
        <input aria-label={`${title} – ${t.newValue}`} placeholder={t.newValue} value={newName} onChange={(e) => setNewName(e.target.value)} />
        <button type="submit" className="button button--small" disabled={action.submitting}>
          {t.add}
        </button>
      </form>
      {nameError && <p className="field-error">{nameError}</p>}
      {action.error?.code !== 'VALIDATION_FAILED' && deleting === null && <ActionError error={action.error} />}
      {deleting && (
        <ConfirmDialog
          title={`${he.app.delete}: ${deleting.name}`}
          message={t.deleteConfirm}
          confirmLabel={he.app.delete}
          busy={action.submitting}
          error={action.error ? errorMessage(action.error) : null}
          onCancel={() => {
            setDeleting(null);
            action.clearError();
          }}
          onConfirm={() => run(() => useCases.delete(deleting.id), () => setDeleting(null))}
        />
      )}
    </section>
  );
};
