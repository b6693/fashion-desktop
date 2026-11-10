import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ErrorView, LoadingView } from '../components/StatusViews';
import { useToast } from '../components/Toast';
import { fill, masterStatusLabel } from '../features/labels';
import { MasterDetailsForm } from '../features/masterModels/MasterDetailsForm';
import { MasterParametersTable } from '../features/masterModels/MasterParametersTable';
import { he } from '../i18n/he';
import { formatDateTime } from '../lib/format';
import { useAsyncResult } from '../lib/useAsyncResult';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';

const t = he.masterModels;
const f = t.fields;

/**
 * Master card (docs/02-ui-spec.md §9): details, the set's sizes, parameters (read only – D-17) and the
 * versions of the family. "Create a model" opens the wizard with this master (active only – D-30).
 */
export const MasterModelCardPage = () => {
  const { masterModelId = '' } = useParams();
  const useCases = useUseCases();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const load = useCallback(() => useCases.masterModels.get(masterModelId), [useCases, masterModelId]);
  const { state, reload } = useAsyncResult(load);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const { master, sizes, parameters, sizeLabels, family } = state.value;
  const active = master.status === 'active';

  return (
    <section>
      <Breadcrumbs items={[{ label: t.title, to: routes.masterModels() }, { label: master.name }]} />
      <header className="model-header">
        <h1>
          {master.name} <span className="muted">{fill(t.versionLabel, { number: master.versionNumber })}</span>
        </h1>
        <span className="badge badge--status">{masterStatusLabel(master.status)}</span>
      </header>
      <div className="toolbar">
        {active ? (
          <Link className="button" to={routes.newModel({ masterId: master.id })}>
            {t.createModel}
          </Link>
        ) : (
          <p className="muted">{t.createModelBlocked}</p>
        )}
        {!editing && (
          <button type="button" className="button button--secondary" onClick={() => setEditing(true)}>
            {he.app.edit}
          </button>
        )}
      </div>

      {editing ? (
        <MasterDetailsForm
          master={master}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            toast(t.updated);
            setEditing(false);
            void reload();
          }}
        />
      ) : (
        <dl className="details">
          <dt>{f.type}</dt>
          <dd>{master.modelTypeName}</dd>
          <dt>{f.category}</dt>
          <dd>{master.categoryName ?? he.app.none}</dd>
          <dt>{f.sizeSet}</dt>
          <dd>{master.sizeSetName}</dd>
          <dt>{f.baseSize}</dt>
          <dd>
            <bdi dir="ltr">{master.baseSizeLabel}</bdi>
          </dd>
          <dt>{f.createdFrom}</dt>
          <dd>
            {master.createdFromModelId && master.createdFromModelName ? (
              <Link to={routes.modelCard(master.createdFromModelId)}>{master.createdFromModelName}</Link>
            ) : (
              he.app.none
            )}
          </dd>
          <dt>{f.usage}</dt>
          <dd>
            <bdi dir="ltr">{master.usageCount}</bdi>
          </dd>
          <dt>{f.notes}</dt>
          <dd className="pre-line">{master.notes ?? he.app.none}</dd>
          <dt>{f.updatedAt}</dt>
          <dd>
            <bdi dir="ltr">{formatDateTime(master.updatedAt)}</bdi>
          </dd>
        </dl>
      )}

      <h2>{t.sizesTitle}</h2>
      <p className="size-chips">
        {sizes.map((s) => (
          <bdi key={s.id} dir="ltr" className={s.id === master.baseSizeId ? 'size-chip size-chip--base' : 'size-chip'}>
            {s.label}
          </bdi>
        ))}
      </p>

      <h2>{t.parametersTitle}</h2>
      <p className="field-hint">{t.parametersReadOnly}</p>
      <MasterParametersTable parameters={parameters} sizeLabels={sizeLabels} />

      <h2>{t.familyTitle}</h2>
      <ul className="plain-list">
        {family.map((m) => (
          <li key={m.id}>
            {m.id === master.id ? (
              <strong>{fill(t.versionLabel, { number: m.versionNumber })}</strong>
            ) : (
              <Link to={routes.masterModelCard(m.id)}>{fill(t.versionLabel, { number: m.versionNumber })}</Link>
            )}{' '}
            – {m.name} · {masterStatusLabel(m.status)}
          </li>
        ))}
      </ul>
    </section>
  );
};
