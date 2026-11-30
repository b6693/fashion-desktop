import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ok } from '../../shared/Result';
import { SelectField } from '../components/FormFields';
import { PaymentsPanel } from '../features/payments/PaymentsPanel';
import { he } from '../i18n/he';
import { loadAll } from '../lib/loadAll';
import { useAsyncResult } from '../lib/useAsyncResult';
import { useUseCases } from '../ServicesProvider';

const t = he.payments;

/** Payments screen (docs/02-ui-spec.md §10, BR-21): filters by client, season and model live in the URL. */
export const PaymentsPage = () => {
  const useCases = useUseCases();
  const [params, setParams] = useSearchParams();
  const clientId = params.get('clientId') ?? '';
  const seasonId = params.get('seasonId') ?? '';
  const modelId = params.get('modelId') ?? '';

  const loadOptions = useCallback(
    () =>
      loadAll({
        clients: useCases.clients.list(),
        seasons: clientId ? useCases.seasons.listByClient(clientId) : Promise.resolve(ok([])),
        models: clientId ? useCases.models.list({ clientId, ...(seasonId ? { seasonId } : {}), includeArchived: true }) : Promise.resolve(ok([])),
      }),
    [useCases, clientId, seasonId],
  );
  const options = useAsyncResult(loadOptions).state;
  const opts = options.status === 'success' ? options.value : { clients: [], seasons: [], models: [] };
  const setQuery = (next: { clientId?: string; seasonId?: string; modelId?: string }) =>
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)) as Record<string, string>, { replace: true });

  return (
    <section>
      <h1>{t.title}</h1>
      <div className="filters">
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
          disabled={!clientId}
        />
        <SelectField
          label={t.filters.model}
          value={modelId}
          onChange={(value) => setQuery({ clientId, seasonId, modelId: value })}
          options={opts.models.map((m) => ({ value: m.id, label: m.name }))}
          placeholder={he.app.all}
          disabled={!clientId}
        />
      </div>
      <PaymentsPanel
        filter={{ ...(clientId ? { clientId } : {}), ...(seasonId ? { seasonId } : {}), ...(modelId ? { modelId } : {}) }}
        context={{ ...(clientId ? { clientId } : {}), ...(seasonId ? { seasonId } : {}), ...(modelId ? { modelId } : {}) }}
        refs="all"
        emptyMessage={t.empty}
      />
    </section>
  );
};
