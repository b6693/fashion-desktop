import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ModelFileItem, ModelFilesView } from '../../../application/UseCases';
import type { Result } from '../../../shared/Result';
import { ConfirmDialog } from '../../components/Dialog';
import { ActionError, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { routes } from '../../routes';
import { useCapabilities, useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';
import { FilesTable } from './FilesTable';
import { ModelCover } from './ModelCover';

const t = he.files;

/**
 * Model card → Files tab (docs/02-ui-spec.md §8.2; D-09, D-38): the model folder, Illustrator files and
 * other files. Opening is shown only where the runtime can open local files.
 */
export const FilesTab = ({ modelId, modelName, onCoverChanged }: { modelId: string; modelName: string; onCoverChanged?: () => void }) => {
  const useCases = useUseCases();
  const capabilities = useCapabilities();
  const toast = useToast();
  const action = useSubmit();
  const [unlinking, setUnlinking] = useState<ModelFileItem | null>(null);
  // Bumped when the cover changes so the preview reloads.
  const [coverVersion, setCoverVersion] = useState(0);
  const coverChanged = () => {
    setCoverVersion((v) => v + 1);
    onCoverChanged?.();
  };
  const load = useCallback(() => useCases.files.list(modelId), [useCases, modelId]);
  const { state, reload } = useAsyncResult(load);

  const act = async <T,>(work: () => Promise<Result<T>>, message: string | null, after?: () => void) => {
    const result = await action.submit(work);
    // null = the user cancelled a dialog.
    if (!result?.ok || result.value === null) return;
    if (message) toast(message);
    after?.();
    await reload();
  };

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const view: ModelFilesView = state.value;
  const canChange = view.workspaceSet && capabilities.canPickLocalFile;
  const illustrator = view.files.filter((f) => f.reference.fileType === 'illustrator');
  const others = view.files.filter((f) => f.reference.fileType !== 'illustrator');
  const tableProps = {
    canOpen: capabilities.canOpenLocalFile && view.workspaceSet,
    canChange,
    busy: action.submitting,
    onOpen: (f: ModelFileItem) => void act(() => useCases.files.open(f.id), null),
    onRelink: (f: ModelFileItem) => void act(() => useCases.files.relink(f.id), t.relinked),
    onUnlink: (f: ModelFileItem) => setUnlinking(f),
    onSetCover: (f: ModelFileItem) => void act(() => useCases.files.setCover(f.id), t.coverSet, coverChanged),
  };

  return (
    <div className="files-tab">
      {!view.workspaceSet && (
        <p className="notice">
          {t.noWorkspace} <Link to={routes.settings()}>{t.toSettings}</Link>
        </p>
      )}

      <section aria-labelledby="cover-title" className="cover-section">
        <h3 id="cover-title">{t.coverTitle}</h3>
        <ModelCover key={coverVersion} modelId={modelId} name={modelName} className="cover-preview" />
        {canChange && (
          <div>
            <button type="button" className="button button--secondary" onClick={() => void act(() => useCases.files.chooseCover(modelId), t.coverSet, coverChanged)} disabled={action.submitting}>
              {view.files.some((f) => f.role === 'cover') ? t.replaceCover : t.chooseCover}
            </button>
            <p className="field-hint">{t.coverHint}</p>
          </div>
        )}
      </section>

      <section aria-labelledby="folder-title">
        <h3 id="folder-title">{t.folderTitle}</h3>
        {view.folder ? (
          <p>
            <bdi>{view.folder.reference.storageKey}</bdi>{' '}
            {view.folder.missing && <span className="badge badge--missing">{t.missing}</span>}
          </p>
        ) : (
          <>
            <p className="muted">{t.noFolder}</p>
            {canChange && <p className="field-hint">{t.folderHint}</p>}
          </>
        )}
        <div className="toolbar">
          {view.folder && capabilities.canOpenLocalFolder && view.workspaceSet && (
            <button type="button" className="button button--secondary" onClick={() => void act(() => useCases.files.openFolder(modelId), null)} disabled={action.submitting}>
              {t.openFolder}
            </button>
          )}
          {canChange && capabilities.canPickLocalFolder && (
            <button type="button" className="button button--secondary" onClick={() => void act(() => useCases.files.linkModelFolder(modelId), t.folderLinked)} disabled={action.submitting}>
              {t.linkFolder}
            </button>
          )}
        </div>
      </section>

      {canChange && (
        <div className="toolbar">
          <button type="button" className="button" onClick={() => void act(() => useCases.files.attach(modelId), t.attached)} disabled={action.submitting}>
            {t.attach}
          </button>
          <span className="field-hint">{t.attachHint}</span>
        </div>
      )}
      {!unlinking && <ActionError error={action.error} />}

      <section aria-labelledby="illustrator-title">
        <h3 id="illustrator-title">{t.illustratorTitle}</h3>
        {illustrator.length === 0 ? <p className="muted">{t.noIllustrator}</p> : <FilesTable files={illustrator} {...tableProps} />}
      </section>
      <section aria-labelledby="other-files-title">
        <h3 id="other-files-title">{t.otherTitle}</h3>
        {others.length === 0 ? <p className="muted">{t.noOther}</p> : <FilesTable files={others} {...tableProps} />}
      </section>

      {unlinking && (
        <ConfirmDialog
          title={t.unlinkTitle}
          message={fill(t.unlinkConfirm, { name: unlinking.reference.displayName })}
          confirmLabel={t.unlink}
          busy={action.submitting}
          error={action.error ? errorMessage(action.error) : null}
          onCancel={() => {
            setUnlinking(null);
            action.clearError();
          }}
          onConfirm={async () => {
            const result = await action.submit(() => useCases.files.unlink(unlinking.id));
            if (!result?.ok) return;
            const wasCover = unlinking.role === 'cover';
            setUnlinking(null);
            toast(t.unlinked);
            if (wasCover) coverChanged();
            await reload();
          }}
        />
      )}
    </div>
  );
};
