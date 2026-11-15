import { useCallback } from 'react';
import { ActionError, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useCapabilities, useUseCases } from '../../ServicesProvider';

const t = he.settings;

/** Settings → workspace folder (docs/02-ui-spec.md §11, D-09). Shown only where folders can be picked. */
export const WorkspaceSettings = () => {
  const useCases = useUseCases();
  const capabilities = useCapabilities();
  const toast = useToast();
  const action = useSubmit();
  const load = useCallback(() => useCases.settings.getDevice(), [useCases]);
  const { state, reload } = useAsyncResult(load);
  if (!capabilities.canPickLocalFolder) return null;

  const choose = async () => {
    const result = await action.submit(() => useCases.settings.chooseWorkspace());
    if (result?.ok && result.value !== null) {
      toast(t.workspaceChanged);
      await reload();
    }
  };

  return (
    <section className="panel" aria-labelledby="workspace-title">
      <h2 id="workspace-title">{t.workspaceTitle}</h2>
      <p className="field-hint">{t.workspaceHint}</p>
      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && (
        <>
          <p>{state.value.workspaceRoot ? <bdi>{state.value.workspaceRoot}</bdi> : <span className="muted">{t.workspaceNone}</span>}</p>
          {state.value.workspaceRoot && <p className="notice">{t.changeNotice}</p>}
          <button type="button" className="button" onClick={choose} disabled={action.submitting}>
            {state.value.workspaceRoot ? t.changeWorkspace : t.chooseWorkspace}
          </button>
          <ActionError error={action.error} />
        </>
      )}
    </section>
  );
};
