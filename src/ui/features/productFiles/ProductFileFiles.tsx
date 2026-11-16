import { Link } from 'react-router-dom';
import type { ProductFileDetail } from '../../../application/UseCases';
import type { Result } from '../../../shared/Result';
import { ActionError } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { useSubmit } from '../../lib/useSubmit';
import { routes } from '../../routes';
import { useCapabilities, useUseCases } from '../../ServicesProvider';

const t = he.productFiles;

/** The linked folder and files of a product file (D-06, D-09); opening follows the capabilities (D-38). */
export const ProductFileFiles = ({ detail, onChanged }: { detail: ProductFileDetail; onChanged: () => void }) => {
  const useCases = useUseCases();
  const capabilities = useCapabilities();
  const toast = useToast();
  const action = useSubmit();
  const { productFile, files, folderMissing, workspaceSet } = detail;
  const canChange = workspaceSet && capabilities.canPickLocalFile;
  const canOpen = workspaceSet && capabilities.canOpenLocalFile;

  /** `fromDialog`: null means the user cancelled the dialog. */
  const act = async <T,>(work: () => Promise<Result<T>>, message: string | null, fromDialog = false) => {
    const result = await action.submit(work);
    if (!result?.ok || (fromDialog && result.value === null)) return;
    if (message) toast(message);
    onChanged();
  };

  return (
    <section className="panel" aria-labelledby="pf-files">
      <h2 id="pf-files">{t.filesTitle}</h2>
      {!workspaceSet && (
        <p className="notice">
          {t.noWorkspace} <Link to={routes.settings()}>{he.files.toSettings}</Link>
        </p>
      )}
      <h3>{t.folderTitle}</h3>
      {productFile.folder ? (
        <p>
          <bdi>{productFile.folder.storageKey}</bdi> {folderMissing && <span className="badge badge--missing">{he.files.missing}</span>}
        </p>
      ) : (
        <>
          <p className="muted">{t.noFolder}</p>
          {canChange && <p className="field-hint">{t.folderHint}</p>}
        </>
      )}
      <div className="toolbar">
        {productFile.folder && canOpen && capabilities.canOpenLocalFolder && (
          <button type="button" className="button button--secondary" disabled={action.submitting} onClick={() => void act(() => useCases.productFiles.openFolder(productFile.id), null)}>
            {t.openFolder}
          </button>
        )}
        {canChange && capabilities.canPickLocalFolder && (
          <button type="button" className="button button--secondary" disabled={action.submitting} onClick={() => void act(() => useCases.productFiles.linkFolder(productFile.id), t.folderLinked, true)}>
            {t.linkFolder}
          </button>
        )}
      </div>

      <h3>{t.filesTitle}</h3>
      {files.length === 0 ? (
        <p className="muted">{t.noFiles}</p>
      ) : (
        <ul className="plain-list">
          {files.map((f) => (
            <li key={f.id}>
              <bdi>{f.reference.displayName}</bdi> {f.missing && <span className="badge badge--missing">{he.files.missing}</span>}
              <span className="row-actions">
                {canOpen && !f.missing && (
                  <button type="button" className="button button--ghost button--small" disabled={action.submitting} onClick={() => void act(() => useCases.productFiles.openFile(f.id), null)} aria-label={`${t.open}: ${f.reference.displayName}`}>
                    {t.open}
                  </button>
                )}
                {canChange && (
                  <button type="button" className="button button--ghost button--small" disabled={action.submitting} onClick={() => void act(() => useCases.productFiles.unlinkFile(f.id), t.unlinked)} aria-label={`${t.unlink}: ${f.reference.displayName}`}>
                    {t.unlink}
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {canChange && (
        <div className="toolbar">
          <button type="button" className="button" disabled={action.submitting} onClick={() => void act(() => useCases.productFiles.attachFile(productFile.id), t.attached, true)}>
            {t.attach}
          </button>
          <span className="field-hint">{t.attachHint}</span>
        </div>
      )}
      <ActionError error={action.error} />
    </section>
  );
};
