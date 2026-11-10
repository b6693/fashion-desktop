import { useCallback, useState } from 'react';
import { SelectField } from '../../components/FormFields';
import { EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { loadAll } from '../../lib/loadAll';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';

const t = he.masterModels;

/** Choosing a master in the wizard: active masters only (D-30), filtered by type. */
export const MasterPicker = ({ selectedId, onPick }: { selectedId: string; onPick: (id: string) => void }) => {
  const useCases = useUseCases();
  const [modelTypeId, setModelTypeId] = useState('');
  const load = useCallback(
    () =>
      loadAll({
        masters: useCases.masterModels.list({ status: 'active', ...(modelTypeId ? { modelTypeId } : {}) }),
        types: useCases.modelTypes.list(),
      }),
    [useCases, modelTypeId],
  );
  const { state, reload } = useAsyncResult(load);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const { masters, types } = state.value;

  return (
    <div className="master-picker">
      <SelectField
        label={t.filters.type}
        value={modelTypeId}
        onChange={setModelTypeId}
        options={types.map((type) => ({ value: type.id, label: type.name }))}
        placeholder={he.app.all}
      />
      {masters.length === 0 ? (
        <EmptyView message={modelTypeId ? t.noResults : he.wizard.noMasters} />
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">{he.gallery.choose}</span>
              </th>
              <th scope="col">{t.fields.name}</th>
              <th scope="col">{t.columns.version}</th>
              <th scope="col">{t.columns.type}</th>
              <th scope="col">{t.columns.sizeSet}</th>
              <th scope="col">{t.columns.parameters}</th>
            </tr>
          </thead>
          <tbody>
            {masters.map((m) => (
              <tr key={m.id} className={m.id === selectedId ? 'row--selected' : undefined}>
                <td>
                  <input
                    type="radio"
                    name="master"
                    checked={m.id === selectedId}
                    onChange={() => onPick(m.id)}
                    aria-label={`${m.name} – ${fill(t.versionLabel, { number: m.versionNumber })}`}
                  />
                </td>
                <td>{m.name}</td>
                <td>
                  <bdi dir="ltr">{m.versionNumber}</bdi>
                </td>
                <td>{m.modelTypeName}</td>
                <td>{m.sizeSetName}</td>
                <td>
                  <bdi dir="ltr">{m.parameterCount}</bdi>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};
