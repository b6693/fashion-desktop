import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { ModelStatus } from '../../domain/models/Model';
import type { ModelListFilter } from '../../ports/repositories/ModelRepository';
import { ok } from '../../shared/Result';
import { SelectField, TextField } from '../components/FormFields';
import { EmptyView, ErrorView, LoadingView } from '../components/StatusViews';
import { modelStatusOptions } from '../features/labels';
import { ModelsTable } from '../features/models/ModelsTable';
import { WorkPeriodFilter, useWorkTotals } from '../features/timeEntries/WorkPeriodFilter';
import { he } from '../i18n/he';
import { useAsyncResult } from '../lib/useAsyncResult';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';

const t = he.models;

/** Model list with search and filters (docs/02-ui-spec.md §5) and hours worked in a chosen period (D-44). Client / season come from the URL. */
export const ModelsPage = () => {
  const useCases = useUseCases();
  const [params, setParams] = useSearchParams();
  const clientId = params.get('clientId') ?? '';
  const seasonId = params.get('seasonId') ?? '';
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | 'open' | ModelStatus>('');
  const [modelTypeId, setModelTypeId] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);

  const load = useCallback(() => {
    const filter: ModelListFilter = {
      ...(clientId ? { clientId } : {}),
      ...(seasonId ? { seasonId } : {}),
      ...(status ? { status } : {}),
      ...(modelTypeId ? { modelTypeId } : {}),
      ...(search.trim() ? { search } : {}),
      includeArchived,
    };
    return useCases.models.list(filter);
  }, [useCases, clientId, seasonId, status, modelTypeId, search, includeArchived]);
  const { state, reload } = useAsyncResult(load);
  const work = useWorkTotals();

  const loadOptions = useCallback(async () => {
    const [clients, types] = await Promise.all([useCases.clients.list(), useCases.modelTypes.list({ includeInactive: true })]);
    const seasons = clientId ? await useCases.seasons.listByClient(clientId) : ok([]);
    if (!clients.ok) return clients;
    if (!types.ok) return types;
    if (!seasons.ok) return seasons;
    return ok({ clients: clients.value, types: types.value, seasons: seasons.value });
  }, [useCases, clientId]);
  const options = useAsyncResult(loadOptions).state;
  const opts = options.status === 'success' ? options.value : { clients: [], types: [], seasons: [] };

  const filtered = Boolean(clientId || seasonId || status || modelTypeId || search.trim() || includeArchived);
  const setQuery = (next: { clientId?: string; seasonId?: string }) =>
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)) as Record<string, string>, { replace: true });
  const clearFilters = () => {
    setQuery({});
    setSearch('');
    setStatus('');
    setModelTypeId('');
    setIncludeArchived(false);
  };

  return (
    <section>
      <h1>{t.title}</h1>
      <div className="toolbar">
        <Link className="button" to={routes.newModel({ clientId, seasonId })}>
          {t.newModel}
        </Link>
        <Link className="button button--secondary" to={routes.gallery()}>
          {he.gallery.toGallery}
        </Link>
      </div>
      <div className="filters">
        <TextField label={t.filters.search} value={search} onChange={setSearch} />
        <SelectField
          label={t.filters.client}
          value={clientId}
          onChange={(value) => setQuery({ clientId: value })}
          options={opts.clients.map((c) => ({ value: c.id, label: c.name }))}
          placeholder={he.app.all}
        />
        <SelectField
          label={t.filters.season}
          value={seasonId}
          onChange={(value) => setQuery({ clientId, seasonId: value })}
          options={opts.seasons.map((s) => ({ value: s.id, label: s.name }))}
          placeholder={he.app.all}
        />
        <SelectField
          label={t.filters.status}
          value={status}
          onChange={(value) => setStatus(value as '' | 'open' | ModelStatus)}
          options={[{ value: 'open', label: t.filters.open }, ...modelStatusOptions]}
          placeholder={he.app.all}
        />
        <SelectField
          label={t.filters.type}
          value={modelTypeId}
          onChange={setModelTypeId}
          options={opts.types.map((type) => ({ value: type.id, label: type.name }))}
          placeholder={he.app.all}
        />
        <label className="checkbox">
          <input type="checkbox" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} />
          {t.filters.showArchived}
        </label>
        <WorkPeriodFilter work={work} />
      </div>

      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && state.value.length === 0 && (
        <EmptyView message={filtered ? t.noResults : t.empty}>
          {filtered ? (
            <button type="button" className="button button--secondary" onClick={clearFilters}>
              {he.app.clearFilters}
            </button>
          ) : (
            <Link className="button" to={routes.newModel()}>
              {t.newModel}
            </Link>
          )}
        </EmptyView>
      )}
      {state.status === 'success' && state.value.length > 0 && <ModelsTable models={state.value} workMinutes={work.totals} />}
    </section>
  );
};
