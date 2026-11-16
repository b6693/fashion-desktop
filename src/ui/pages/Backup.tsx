import { useCallback } from 'react';
import { ActionError, EmptyView, ErrorView, LoadingView } from '../components/StatusViews';
import { useToast } from '../components/Toast';
import { RestoreFromBackup } from '../features/backup/RestoreFromBackup';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { formatDateTime } from '../lib/format';
import { useAsyncResult } from '../lib/useAsyncResult';
import { useSubmit } from '../lib/useSubmit';
import { useCapabilities, useUseCases } from '../ServicesProvider';

const t = he.backup;

/** Backup and restore (docs/02-ui-spec.md §12; D-08, BR-17). Local actions follow the capabilities. */
export const BackupPage = () => {
  const useCases = useUseCases();
  const capabilities = useCapabilities();
  const toast = useToast();
  const action = useSubmit();
  const load = useCallback(() => useCases.backup.status(), [useCases]);
  const { state, reload } = useAsyncResult(load);

  const backupNow = async () => {
    const result = await action.submit(() => useCases.backup.backupNow());
    if (!result?.ok) return;
    toast(fill(t.created, { name: result.value.folderName }));
    await reload();
  };
  const chooseFolder = async () => {
    const result = await action.submit(() => useCases.backup.chooseFolder());
    if (result?.ok && result.value) {
      toast(t.folderChosen);
      await reload();
    }
  };
  const toggleAuto = async (enabled: boolean) => {
    const result = await action.submit(() => useCases.backup.setAutoOnExit(enabled));
    if (result?.ok) await reload();
  };

  return (
    <section>
      <h1>{t.title}</h1>
      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && (
        <>
          {state.value.warning && (
            <p className="notice notice--warning" role="status">
              {t.warnings[state.value.warning]}
            </p>
          )}
          <div className="panels">
            <section className="panel" aria-labelledby="backup-folder">
              <h2 id="backup-folder">{t.folderTitle}</h2>
              <p className="field-hint">{t.folderHint}</p>
              <p>{state.value.backupDir ? <bdi>{state.value.backupDir}</bdi> : <span className="muted">{t.noFolder}</span>}</p>
              {state.value.backupDir && !state.value.available && <p className="notice">{t.unavailable}</p>}
              {capabilities.canPickLocalFolder && (
                <button type="button" className="button button--secondary" onClick={() => void chooseFolder()} disabled={action.submitting}>
                  {state.value.backupDir ? t.changeFolder : t.chooseFolder}
                </button>
              )}
              <label className="checkbox">
                <input type="checkbox" checked={state.value.autoOnExit} onChange={(e) => void toggleAuto(e.target.checked)} disabled={action.submitting} />
                {t.autoOnExit}
              </label>
              <p>
                {state.value.lastBackupAt ? <bdi dir="ltr">{fill(t.lastBackup, { date: formatDateTime(state.value.lastBackupAt) })}</bdi> : t.neverBackedUp}
              </p>
              {capabilities.canBackupLocally && (
                <button type="button" className="button" onClick={() => void backupNow()} disabled={action.submitting || !state.value.backupDir}>
                  {action.submitting ? t.backingUp : t.backupNow}
                </button>
              )}
              <p className="field-hint">{t.contentNote}</p>
              <ActionError error={action.error} />
            </section>
            {capabilities.canRestoreLocally && (
              <section className="panel" aria-labelledby="backup-restore">
                <h2 id="backup-restore">{t.restoreTitle}</h2>
                <RestoreFromBackup />
              </section>
            )}
          </div>

          <h2>{t.historyTitle}</h2>
          {state.value.history.length === 0 ? (
            <EmptyView message={t.noHistory} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t.columns.date}</th>
                  <th scope="col">{t.columns.operation}</th>
                  <th scope="col">{t.columns.kind}</th>
                  <th scope="col">{t.columns.name}</th>
                  <th scope="col">{t.columns.size}</th>
                  <th scope="col">{t.columns.status}</th>
                </tr>
              </thead>
              <tbody>
                {state.value.history.map((r) => (
                  <tr key={r.id} className={r.status === 'failed' ? 'row--overdue' : undefined}>
                    <td>
                      <bdi dir="ltr">{formatDateTime(r.startedAt)}</bdi>
                    </td>
                    <td>{t.operations[r.operation]}</td>
                    <td>{r.operation === 'restore' ? he.app.none : he.backupKind[r.kind]}</td>
                    <td>
                      <bdi dir="ltr">{r.fileName ?? he.app.none}</bdi>
                    </td>
                    <td>
                      <bdi dir="ltr">{r.sizeBytes === null ? he.app.none : fill(he.files.sizeKb, { size: Math.max(1, Math.round(r.sizeBytes / 1024)) })}</bdi>
                    </td>
                    <td title={r.errorMessage ?? undefined}>{t.statuses[r.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
};
