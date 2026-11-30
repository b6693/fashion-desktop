import { useCallback, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { ClientStatus } from '../../domain/clients/Client';
import { SelectField, TextField } from '../components/FormFields';
import { EmptyView, ErrorView, LoadingView } from '../components/StatusViews';
import { useToast } from '../components/Toast';
import { ClientFormDialog } from '../features/clients/ClientFormDialog';
import { WorkHours, WorkPeriodFilter, useWorkTotals } from '../features/timeEntries/WorkPeriodFilter';
import { clientStatusLabel, clientStatusOptions } from '../features/labels';
import { he } from '../i18n/he';
import { useAsyncResult } from '../lib/useAsyncResult';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';

const t = he.clients;

/** Clients list (docs/02-ui-spec.md §2) with hours worked in a chosen period (D-44). `?new=1` opens the new-client dialog (from the dashboard). */
export const ClientsPage = () => {
  const useCases = useUseCases();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | ClientStatus>('');
  const creating = params.get('new') === '1';

  const load = useCallback(
    () => useCases.clients.list({ ...(search.trim() ? { search } : {}), ...(status ? { status } : {}) }),
    [useCases, search, status],
  );
  const { state, reload } = useAsyncResult(load);
  const work = useWorkTotals();
  const filtered = search.trim() !== '' || status !== '';

  const setCreating = (open: boolean) => setParams(open ? { new: '1' } : {}, { replace: true });

  return (
    <section>
      <h1>{t.title}</h1>
      <div className="toolbar">
        <button type="button" className="button" onClick={() => setCreating(true)}>
          {t.newClient}
        </button>
      </div>
      <div className="filters">
        <TextField label={t.search} value={search} onChange={setSearch} />
        <SelectField
          label={t.statusFilter}
          value={status}
          onChange={(value) => setStatus(value as '' | ClientStatus)}
          options={clientStatusOptions}
          placeholder={he.app.all}
        />
        <WorkPeriodFilter work={work} />
      </div>

      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && state.value.length === 0 && !filtered && (
        <EmptyView message={t.empty}>
          <button type="button" className="button" onClick={() => setCreating(true)}>
            {t.newClient}
          </button>
        </EmptyView>
      )}
      {state.status === 'success' && state.value.length === 0 && filtered && (
        <EmptyView message={t.noResults}>
          <button
            type="button"
            className="button button--secondary"
            onClick={() => {
              setSearch('');
              setStatus('');
            }}
          >
            {he.app.clearFilters}
          </button>
        </EmptyView>
      )}
      {state.status === 'success' && state.value.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th scope="col">{t.columns.name}</th>
              <th scope="col">{t.columns.seasons}</th>
              <th scope="col">{t.columns.models}</th>
              <th scope="col">{t.columns.openModels}</th>
              <th scope="col">{t.columns.status}</th>
              <th scope="col" title={he.workTime.hint}>
                {he.workTime.column}
              </th>
            </tr>
          </thead>
          <tbody>
            {state.value.map((client) => (
              <tr key={client.id}>
                <td>
                  <Link to={routes.clientCard(client.id)}>{client.name}</Link>
                </td>
                <td>
                  <bdi dir="ltr">{client.seasonCount}</bdi>
                </td>
                <td>
                  <bdi dir="ltr">{client.modelCount}</bdi>
                </td>
                <td>
                  <bdi dir="ltr">{client.openModelCount}</bdi>
                </td>
                <td>{clientStatusLabel(client.status)}</td>
                <td>
                  <WorkHours minutes={work.totals?.byClient[client.id]} loading={work.totals === null} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {creating && (
        <ClientFormDialog
          client={null}
          onClose={() => setCreating(false)}
          onSaved={(client) => {
            toast(t.created);
            navigate(routes.clientCard(client.id));
          }}
        />
      )}
    </section>
  );
};
