import { useState } from 'react';
import type { VerifiedBackup } from '../../../ports/services/RestoreService';
import { ConfirmDialog } from '../../components/Dialog';
import { ActionError } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { formatDateTime } from '../../lib/format';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';

const t = he.backup;

/**
 * "Restore from backup" (docs/02-ui-spec.md §12, BR-17): choose a backup folder → it is checked → a summary
 * with an explicit confirmation → safety backup, restore, restart. Used on the backup screen and the first-run wizard.
 */
export const RestoreFromBackup = () => {
  const useCases = useUseCases();
  const action = useSubmit();
  const [chosen, setChosen] = useState<{ handle: string; manifest: VerifiedBackup } | null>(null);

  const choose = async () => {
    const result = await action.submit(() => useCases.backup.chooseRestore());
    if (result?.ok && result.value) setChosen(result.value);
  };

  return (
    <>
      <p className="field-hint">{t.restoreHint}</p>
      <button type="button" className="button button--secondary" onClick={() => void choose()} disabled={action.submitting}>
        {t.chooseBackup}
      </button>
      {!chosen && <ActionError error={action.error} />}
      {chosen && (
        <ConfirmDialog
          title={t.confirmTitle}
          message={fill(t.confirmText, { date: formatDateTime(chosen.manifest.createdAt), version: chosen.manifest.appVersion, ...chosen.manifest.counts })}
          confirmLabel={action.submitting ? t.restoring : t.confirm}
          busy={action.submitting}
          error={action.error ? errorMessage(action.error) : null}
          onCancel={() => {
            setChosen(null);
            action.clearError();
          }}
          onConfirm={async () => {
            // On success the program restarts; nothing else to do here.
            await action.submit(() => useCases.backup.restore(chosen.handle));
          }}
        />
      )}
    </>
  );
};
