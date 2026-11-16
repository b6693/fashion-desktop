import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ModelSummary } from '../../../ports/repositories/ModelRepository';
import type { Result } from '../../../shared/Result';
import { SelectField } from '../../components/FormFields';
import { ActionError, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { routes } from '../../routes';
import { useUseCases } from '../../ServicesProvider';
import { productFileStatusLabel } from '../labels';
import { ProductFileFormDialog } from './ProductFileFormDialog';

const t = he.productFiles;

/**
 * Model card → Product file tab (docs/02-ui-spec.md §8.10; D-06): the one product file of the model with its
 * other models, or a product file of the model's season to join, or a new one.
 */
export const ProductFileTab = ({ model }: { model: ModelSummary }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const action = useSubmit();
  const [chosen, setChosen] = useState('');
  const [creating, setCreating] = useState(false);
  const load = useCallback(() => useCases.productFiles.forModel(model.id), [useCases, model.id]);
  const { state, reload } = useAsyncResult(load);

  const act = async <T,>(work: () => Promise<Result<T>>, message: string) => {
    const result = await action.submit(work);
    if (!result?.ok) return false;
    toast(message);
    await reload();
    return true;
  };

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const { productFile, models, candidates } = state.value;

  if (productFile) {
    const others = models.filter((m) => m.modelId !== model.id);
    return (
      <div className="product-file-tab">
        <p>
          <Link to={routes.productFileCard(productFile.id)}>{productFile.name}</Link> <span className="badge badge--status">{productFileStatusLabel(productFile.status)}</span>
        </p>
        <h3>{t.tabOtherModels}</h3>
        {others.length === 0 ? (
          <p className="muted">{he.app.none}</p>
        ) : (
          <ul className="plain-list">
            {others.map((m) => (
              <li key={m.id}>
                <Link to={routes.modelCard(m.modelId)}>{m.modelName}</Link>
              </li>
            ))}
          </ul>
        )}
        <div className="toolbar">
          <button type="button" className="button button--secondary" disabled={action.submitting} onClick={() => void act(() => useCases.productFiles.removeModel(productFile.id, model.id), t.tabRemoved)}>
            {t.remove}
          </button>
        </div>
        <ActionError error={action.error} />
      </div>
    );
  }

  return (
    <div className="product-file-tab">
      <p className="muted">{t.tabEmpty}</p>
      {candidates.length === 0 ? (
        <p className="field-hint">{t.tabNoCandidates}</p>
      ) : (
        <div className="inline-form">
          <SelectField label={t.tabChoose} value={chosen} onChange={setChosen} options={candidates.map((p) => ({ value: p.id, label: p.name }))} placeholder={he.app.none} />
          <button type="button" className="button" disabled={!chosen || action.submitting} onClick={() => void act(() => useCases.productFiles.addModel(chosen, model.id), t.tabLinked)}>
            {t.tabLink}
          </button>
        </div>
      )}
      <div className="toolbar">
        <button type="button" className="button button--secondary" onClick={() => setCreating(true)}>
          {t.newForModel}
        </button>
      </div>
      <ActionError error={action.error} />
      {creating && (
        <ProductFileFormDialog
          productFile={null}
          preset={{ clientId: model.clientId, seasonId: model.seasonId, fixed: true }}
          onClose={() => setCreating(false)}
          onSaved={(saved) => {
            setCreating(false);
            void act(() => useCases.productFiles.addModel(saved.id, model.id), t.tabLinked);
          }}
        />
      )}
    </div>
  );
};
