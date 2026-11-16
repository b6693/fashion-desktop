import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ProductFileSummary, ProductFileModelView } from '../../../ports/repositories/ProductFileRepository';
import type { Result } from '../../../shared/Result';
import { SelectField } from '../../components/FormFields';
import { ActionError } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { routes } from '../../routes';
import { useUseCases } from '../../ServicesProvider';
import { modelStatusLabel } from '../labels';

const t = he.productFiles;

/** Models of a product file in order – move, remove, add from the season (D-06; docs/02-ui-spec.md §14). */
export const ProductFileModels = ({
  productFile,
  models,
  onChanged,
}: {
  productFile: ProductFileSummary;
  models: readonly ProductFileModelView[];
  onChanged: () => void;
}) => {
  const useCases = useUseCases();
  const toast = useToast();
  const action = useSubmit();
  const [chosen, setChosen] = useState('');
  const { seasonId } = productFile;
  // Models of the season; the ones in any product file are filtered by the use case's check – shown here as a hint only.
  const load = useCallback(() => useCases.models.list({ seasonId }), [useCases, seasonId]);
  const seasonModels = useAsyncResult(load).state;
  const inFile = new Set(models.map((m) => m.modelId));
  const addable = seasonModels.status === 'success' ? seasonModels.value.filter((m) => !inFile.has(m.id)) : [];

  const act = async <T,>(work: () => Promise<Result<T>>, message: string | null) => {
    const result = await action.submit(work);
    if (!result?.ok) return;
    if (message) toast(message);
    onChanged();
  };

  return (
    <section className="panel" aria-labelledby="pf-models">
      <h2 id="pf-models">{t.modelsTitle}</h2>
      {models.length === 0 ? (
        <p className="muted">{t.noModels}</p>
      ) : (
        <ol className="ordered-list">
          {models.map((m, index) => (
            <li key={m.id}>
              <Link to={routes.modelCard(m.modelId)}>{m.modelName}</Link> {m.modelNumber && <bdi dir="ltr" className="muted">{m.modelNumber}</bdi>}{' '}
              <span className="muted">{modelStatusLabel(m.modelStatus)}</span>
              <span className="row-actions">
                <button type="button" className="button button--ghost button--small" disabled={index === 0 || action.submitting} onClick={() => void act(() => useCases.productFiles.moveModel(productFile.id, m.modelId, 'up'), null)} aria-label={`${t.moveUp}: ${m.modelName}`}>
                  ▲
                </button>
                <button type="button" className="button button--ghost button--small" disabled={index === models.length - 1 || action.submitting} onClick={() => void act(() => useCases.productFiles.moveModel(productFile.id, m.modelId, 'down'), null)} aria-label={`${t.moveDown}: ${m.modelName}`}>
                  ▼
                </button>
                <button type="button" className="button button--ghost button--small" disabled={action.submitting} onClick={() => void act(() => useCases.productFiles.removeModel(productFile.id, m.modelId), t.modelRemoved)} aria-label={`${t.remove}: ${m.modelName}`}>
                  {t.remove}
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}
      {addable.length === 0 ? (
        <p className="field-hint">{t.noModelsToAdd}</p>
      ) : (
        <div className="inline-form">
          <SelectField label={t.addModel} value={chosen} onChange={setChosen} options={addable.map((m) => ({ value: m.id, label: m.name }))} placeholder={t.chooseModel} />
          <button
            type="button"
            className="button button--secondary"
            disabled={!chosen || action.submitting}
            onClick={() =>
              void act(() => useCases.productFiles.addModel(productFile.id, chosen), t.modelAdded).then(() => setChosen(''))
            }
          >
            {t.addModel}
          </button>
        </div>
      )}
      <ActionError error={action.error} />
    </section>
  );
};
