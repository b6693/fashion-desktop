import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ConfirmDialog } from '../components/Dialog';
import { ErrorView, LoadingView } from '../components/StatusViews';
import { useToast } from '../components/Toast';
import { productFileStatusLabel } from '../features/labels';
import { ProductFileFiles } from '../features/productFiles/ProductFileFiles';
import { ProductFileFormDialog } from '../features/productFiles/ProductFileFormDialog';
import { ProductFileModels } from '../features/productFiles/ProductFileModels';
import { he } from '../i18n/he';
import { errorMessage } from '../lib/errorMessages';
import { useAsyncResult } from '../lib/useAsyncResult';
import { useSubmit } from '../lib/useSubmit';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';

const t = he.productFiles;

/** Product file card (docs/02-ui-spec.md §14): details, models in order, linked folder and files. */
export const ProductFileCardPage = () => {
  const { productFileId = '' } = useParams();
  const useCases = useUseCases();
  const toast = useToast();
  const navigate = useNavigate();
  const action = useSubmit();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const load = useCallback(() => useCases.productFiles.get(productFileId), [useCases, productFileId]);
  const { state, reload } = useAsyncResult(load);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const detail = state.value;
  const pf = detail.productFile;

  return (
    <section>
      <Breadcrumbs
        items={[
          { label: t.title, to: routes.productFiles() },
          { label: pf.clientName, to: routes.clientCard(pf.clientId) },
          { label: pf.seasonName, to: routes.season(pf.seasonId) },
          { label: pf.name },
        ]}
      />
      <header className="model-header">
        <h1>{pf.name}</h1>
        <span className="badge badge--status">{productFileStatusLabel(pf.status)}</span>
      </header>
      {pf.notes && <p className="pre-line">{pf.notes}</p>}
      <div className="toolbar">
        <button type="button" className="button button--secondary" onClick={() => setEditing(true)}>
          {he.app.edit}
        </button>
        <button type="button" className="button button--secondary" onClick={() => setConfirmDelete(true)}>
          {he.app.delete}
        </button>
      </div>
      <div className="panels">
        <ProductFileModels productFile={pf} models={detail.models} onChanged={() => void reload()} />
        <ProductFileFiles detail={detail} onChanged={() => void reload()} />
      </div>

      {editing && (
        <ProductFileFormDialog
          productFile={pf}
          onClose={() => setEditing(false)}
          onSaved={(_saved, message) => {
            setEditing(false);
            toast(message);
            void reload();
          }}
        />
      )}
      {confirmDelete && (
        <ConfirmDialog
          title={t.deleteTitle}
          message={t.deleteConfirm}
          confirmLabel={he.app.delete}
          busy={action.submitting}
          error={action.error ? errorMessage(action.error) : null}
          onCancel={() => {
            setConfirmDelete(false);
            action.clearError();
          }}
          onConfirm={async () => {
            const result = await action.submit(() => useCases.productFiles.delete(pf.id));
            if (!result?.ok) return;
            toast(t.deleted);
            navigate(routes.productFiles());
          }}
        />
      )}
    </section>
  );
};
