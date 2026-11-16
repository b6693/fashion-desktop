import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ActionError } from '../components/StatusViews';
import { RestoreFromBackup } from '../features/backup/RestoreFromBackup';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { useSubmit } from '../lib/useSubmit';
import { routes } from '../routes';
import { useCapabilities, useUseCases } from '../ServicesProvider';

const t = he.welcome;

/** First-run wizard (docs/02-ui-spec.md §12, AT-22): workspace and backup folders, or restore from a backup. */
export const WelcomePage = () => {
  const useCases = useUseCases();
  const capabilities = useCapabilities();
  const navigate = useNavigate();
  const action = useSubmit();
  const [workspace, setWorkspace] = useState<string | null>(null);
  const [backupDir, setBackupDir] = useState<string | null>(null);

  const finish = async () => {
    const result = await action.submit(() => useCases.backup.completeSetup());
    if (result?.ok) navigate(routes.dashboard());
  };

  return (
    <section className="welcome">
      <h1>{t.title}</h1>
      <p>{t.intro}</p>
      {capabilities.canPickLocalFolder && (
        <div className="panels">
          <section className="panel" aria-label={t.workspaceStep}>
            <h2>{t.workspaceStep}</h2>
            <button
              type="button"
              className="button button--secondary"
              disabled={action.submitting}
              onClick={async () => {
                const result = await action.submit(() => useCases.settings.chooseWorkspace());
                if (result?.ok && result.value) setWorkspace(result.value.workspaceRoot);
              }}
            >
              {t.chooseWorkspace}
            </button>
            {workspace && <p>{fill(t.chosen, { path: workspace })}</p>}
          </section>
          <section className="panel" aria-label={t.backupStep}>
            <h2>{t.backupStep}</h2>
            <button
              type="button"
              className="button button--secondary"
              disabled={action.submitting}
              onClick={async () => {
                const result = await action.submit(() => useCases.backup.chooseFolder());
                if (result?.ok && result.value) setBackupDir(result.value.backupDir);
              }}
            >
              {t.chooseBackup}
            </button>
            {backupDir && <p>{fill(t.chosen, { path: backupDir })}</p>}
          </section>
        </div>
      )}
      {capabilities.canRestoreLocally && (
        <section className="panel" aria-label={t.restoreTitle}>
          <h2>{t.restoreTitle}</h2>
          <RestoreFromBackup />
        </section>
      )}
      <ActionError error={action.error} />
      <div className="toolbar">
        <button type="button" className="button" onClick={() => void finish()} disabled={action.submitting}>
          {t.done}
        </button>
        <button type="button" className="button button--ghost" onClick={() => void finish()} disabled={action.submitting}>
          {t.skip}
        </button>
      </div>
    </section>
  );
};
