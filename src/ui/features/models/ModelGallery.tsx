import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ModelSummary } from '../../../ports/repositories/ModelRepository';
import { SelectField, TextField } from '../../components/FormFields';
import { EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { loadAll } from '../../lib/loadAll';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { routes } from '../../routes';
import { useUseCases } from '../../ServicesProvider';
import { modelStatusLabel } from '../labels';
import { ModelCover } from '../files/ModelCover';
import { QuickStartButton } from '../timeEntries/TimerBar';

const t = he.gallery;

/**
 * Model gallery (docs/02-ui-spec.md §6): a card per model with a placeholder until cover images
 * arrive (stage 7). `onPick` = "choose a model to duplicate" mode inside the wizard.
 */
export const ModelGallery = ({ selectedId, onPick }: { selectedId?: string; onPick?: (model: ModelSummary) => void }) => {
  const useCases = useUseCases();
  const [search, setSearch] = useState('');
  const [clientId, setClientId] = useState('');

  const load = useCallback(
    () =>
      loadAll({
        models: useCases.models.list({ ...(clientId ? { clientId } : {}), ...(search.trim() ? { search } : {}) }),
        clients: useCases.clients.list(),
      }),
    [useCases, clientId, search],
  );
  const { state, reload } = useAsyncResult(load);
  const filtered = Boolean(clientId || search.trim());

  return (
    <div className="gallery">
      <div className="filters">
        <TextField label={t.search} value={search} onChange={setSearch} />
        <SelectField
          label={he.models.filters.client}
          value={clientId}
          onChange={setClientId}
          options={state.status === 'success' ? state.value.clients.map((c) => ({ value: c.id, label: c.name })) : []}
          placeholder={he.app.all}
        />
      </div>
      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && state.value.models.length === 0 && <EmptyView message={filtered ? t.noResults : t.empty} />}
      {state.status === 'success' && state.value.models.length > 0 && (
        <ul className="gallery-grid">
          {state.value.models.map((model) => {
            const chosen = model.id === selectedId;
            return (
              <li key={model.id} className={chosen ? 'gallery-card gallery-card--chosen' : 'gallery-card'}>
                <ModelCover modelId={model.id} name={model.name} />
                <p className="gallery-name">
                  {model.name} {model.modelNumber && <bdi dir="ltr" className="muted">{model.modelNumber}</bdi>}
                </p>
                <p className="muted">
                  {model.clientName} · {model.seasonName}
                </p>
                <p className="muted">
                  {model.modelTypeName} · {modelStatusLabel(model.status)}
                </p>
                <div className="gallery-actions">
                  {onPick ? (
                    <button
                      type="button"
                      className={chosen ? 'button button--small' : 'button button--secondary button--small'}
                      aria-pressed={chosen}
                      aria-label={`${chosen ? t.chosen : t.choose}: ${model.name}`}
                      onClick={() => onPick(model)}
                    >
                      {chosen ? t.chosen : t.choose}
                    </button>
                  ) : (
                    <>
                      <Link className="button button--secondary button--small" to={routes.modelCard(model.id)}>
                        {t.open}
                      </Link>
                      <Link className="button button--secondary button--small" to={routes.newModel({ duplicateOf: model.id })}>
                        {t.duplicate}
                      </Link>
                      {model.archivedAt === null && <QuickStartButton modelId={model.id} name={model.name} />}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
