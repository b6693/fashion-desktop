import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import type { MasterStatus } from '../../domain/masterModels/MasterModel';
import type { MasterModelSummary } from '../../ports/repositories/MasterModelRepository';
import { SelectField } from '../components/FormFields';
import { EmptyView, ErrorView, LoadingView } from '../components/StatusViews';
import { fill, masterStatusLabel, masterStatusOptions } from '../features/labels';
import { he } from '../i18n/he';
import { formatDateTime } from '../lib/format';
import { loadAll } from '../lib/loadAll';
import { useAsyncResult } from '../lib/useAsyncResult';
import { routes } from '../routes';
import { useCapabilities, useUseCases } from '../ServicesProvider';

const t = he.masterModels;
const c = t.columns;

/** Families in list order (by name); versions inside a family oldest first. */
const byFamily = (masters: readonly MasterModelSummary[]): MasterModelSummary[][] => {
  const families = new Map<string, MasterModelSummary[]>();
  for (const m of masters) families.set(m.familyId, [...(families.get(m.familyId) ?? []), m]);
  return [...families.values()];
};

/**
 * Master library (docs/02-ui-spec.md §9), grouped by family. Masters are created from a model card
 * ("save as master"); their structure is read-only here (D-17).
 */
export const MasterModelsPage = () => {
  const useCases = useUseCases();
  const capabilities = useCapabilities();
  const [status, setStatus] = useState<'' | MasterStatus>('');
  const [modelTypeId, setModelTypeId] = useState('');
  const [categoryId, setCategoryId] = useState('');

  const load = useCallback(
    () =>
      loadAll({
        masters: useCases.masterModels.list({
          ...(status ? { status } : {}),
          ...(modelTypeId ? { modelTypeId } : {}),
          ...(categoryId ? { categoryId } : {}),
        }),
        types: useCases.modelTypes.list({ includeInactive: true }),
        categories: useCases.modelCategories.list({ includeInactive: true }),
      }),
    [useCases, status, modelTypeId, categoryId],
  );
  const { state, reload } = useAsyncResult(load);
  const filtered = Boolean(status || modelTypeId || categoryId);
  const options = state.status === 'success' ? state.value : { types: [], categories: [] };

  return (
    <section>
      <h1>{t.title}</h1>
      {capabilities.canImportFile && (
        <div className="toolbar">
          <Link className="button" to={routes.importBaseTable({ kind: 'master' })}>
            {he.baseTableImport.open}
          </Link>
        </div>
      )}
      <div className="filters">
        <SelectField
          label={t.filters.status}
          value={status}
          onChange={(value) => setStatus(value as '' | MasterStatus)}
          options={masterStatusOptions}
          placeholder={he.app.all}
        />
        <SelectField
          label={t.filters.type}
          value={modelTypeId}
          onChange={setModelTypeId}
          options={options.types.map((type) => ({ value: type.id, label: type.name }))}
          placeholder={he.app.all}
        />
        <SelectField
          label={t.filters.category}
          value={categoryId}
          onChange={setCategoryId}
          options={options.categories.map((category) => ({ value: category.id, label: category.name }))}
          placeholder={he.app.all}
        />
      </div>
      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && state.value.masters.length === 0 && <EmptyView message={filtered ? t.noResults : t.empty} />}
      {state.status === 'success' &&
        byFamily(state.value.masters).map((family) => {
          const latest = family.at(-1);
          if (!latest) return null;
          return (
            <section key={latest.familyId} className="master-family" aria-label={fill(t.familyLabel, { name: latest.name })}>
              <h2>{latest.name}</h2>
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">{c.version}</th>
                    <th scope="col">{t.fields.name}</th>
                    <th scope="col">{c.status}</th>
                    <th scope="col">{c.type}</th>
                    <th scope="col">{c.category}</th>
                    <th scope="col">{c.sizeSet}</th>
                    <th scope="col">{c.baseSize}</th>
                    <th scope="col">{c.parameters}</th>
                    <th scope="col">{c.createdFrom}</th>
                    <th scope="col">{c.updated}</th>
                  </tr>
                </thead>
                <tbody>
                  {family.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <Link to={routes.masterModelCard(m.id)}>{fill(t.versionLabel, { number: m.versionNumber })}</Link>
                      </td>
                      <td>{m.name}</td>
                      <td>{masterStatusLabel(m.status)}</td>
                      <td>{m.modelTypeName}</td>
                      <td>{m.categoryName ?? he.app.none}</td>
                      <td>{m.sizeSetName}</td>
                      <td>
                        <bdi dir="ltr">{m.baseSizeLabel}</bdi>
                      </td>
                      <td>
                        <bdi dir="ltr">{m.parameterCount}</bdi>
                      </td>
                      <td>
                        {m.createdFromModelId && m.createdFromModelName ? (
                          <Link to={routes.modelCard(m.createdFromModelId)}>{m.createdFromModelName}</Link>
                        ) : (
                          he.app.none
                        )}
                      </td>
                      <td>
                        <bdi dir="ltr">{formatDateTime(m.updatedAt)}</bdi>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          );
        })}
    </section>
  );
};
