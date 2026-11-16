import { useCallback, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ok } from '../../shared/Result';
import { SelectField } from '../components/FormFields';
import { EmptyView, ErrorView, LoadingView } from '../components/StatusViews';
import { useToast } from '../components/Toast';
import { productFileStatusLabel } from '../features/labels';
import { ProductFileFormDialog } from '../features/productFiles/ProductFileFormDialog';
import { he } from '../i18n/he';
import { loadAll } from '../lib/loadAll';
import { useAsyncResult } from '../lib/useAsyncResult';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';

const t = he.productFiles;

/** Product files list (docs/02-ui-spec.md §14): filters by client and season live in the URL. */
export const ProductFilesPage = () => {
  const useCases = useUseCases();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const clientId = params.get('clientId') ?? '';
  const seasonId = params.get('seasonId') ?? '';
  const [includeArchived, setIncludeArchived] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(
    () => useCases.productFiles.list({ ...(clientId ? { clientId } : {}), ...(seasonId ? { seasonId } : {}), includeArchived }),
    [useCases, clientId, seasonId, includeArchived],
  );
  const { state, reload } = useAsyncResult(load);
  const loadOptions = useCallback(
    () => loadAll({ clients: useCases.clients.list(), seasons: clientId ? useCases.seasons.listByClient(clientId) : Promise.resolve(ok([])) }),
    [useCases, clientId],
  );
  const options = useAsyncResult(loadOptions).state;
  const opts = options.status === 'success' ? options.value : { clients: [], seasons: [] };
  const setQuery = (next: { clientId?: string; seasonId?: string }) =>
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)) as Record<string, string>, { replace: true });
  const filtered = Boolean(clientId || seasonId);

  return (
    <section>
      <h1>{t.title}</h1>
      <div className="toolbar">
        <button type="button" className="button" onClick={() => setCreating(true)}>
          {t.newProductFile}
        </button>
      </div>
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
        <label className="checkbox">
          <input type="checkbox" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} />
          {t.showArchived}
        </label>
      </div>

      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && state.value.length === 0 && <EmptyView message={filtered ? t.noResults : t.empty} />}
      {state.status === 'success' && state.value.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th scope="col">{t.columns.name}</th>
              <th scope="col">{t.columns.client}</th>
              <th scope="col">{t.columns.season}</th>
              <th scope="col">{t.columns.status}</th>
              <th scope="col">{t.columns.models}</th>
            </tr>
          </thead>
          <tbody>
            {state.value.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link to={routes.productFileCard(p.id)}>{p.name}</Link>
                </td>
                <td>{p.clientName}</td>
                <td>{p.seasonName}</td>
                <td>{productFileStatusLabel(p.status)}</td>
                <td>
                  <bdi dir="ltr">{p.modelCount}</bdi>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {creating && (
        <ProductFileFormDialog
          productFile={null}
          preset={{ ...(clientId ? { clientId } : {}), ...(seasonId ? { seasonId } : {}) }}
          onClose={() => setCreating(false)}
          onSaved={(saved, message) => {
            setCreating(false);
            toast(message);
            navigate(routes.productFileCard(saved.id));
          }}
        />
      )}
    </section>
  );
};
