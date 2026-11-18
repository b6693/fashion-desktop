import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ConfirmDialog } from '../components/Dialog';
import { ActionError, ErrorView, LoadingView } from '../components/StatusViews';
import { useToast } from '../components/Toast';
import { modelStatusLabel } from '../features/labels';
import { CorrectionsTab } from '../features/corrections/CorrectionsTab';
import { FilesTab } from '../features/files/FilesTab';
import { PaymentsTab } from '../features/payments/PaymentsTab';
import { TimeEntriesTab } from '../features/timeEntries/TimeEntriesTab';
import { ProductFileTab } from '../features/productFiles/ProductFileTab';
import { TimerButton } from '../features/timeEntries/TimerButton';
import { useTimer } from '../features/timeEntries/TimerContext';
import { ModelCover } from '../features/files/ModelCover';
import { SaveAsMasterDialog } from '../features/masterModels/SaveAsMasterDialog';
import { ModelGeneralTab } from '../features/models/ModelGeneralTab';
import { BaseValuesTab } from '../features/parameters/BaseValuesTab';
import { GradingRulesTab } from '../features/parameters/GradingRulesTab';
import { ParametersTab } from '../features/parameters/ParametersTab';
import { ModelSizesTab } from '../features/sizes/ModelSizesTab';
import { VersionsTab } from '../features/versions/VersionsTab';
import { WorkingTableTab } from '../features/workingTable/WorkingTableTab';
import { he } from '../i18n/he';
import { errorMessage } from '../lib/errorMessages';
import { useAsyncResult } from '../lib/useAsyncResult';
import { useSubmit } from '../lib/useSubmit';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';

const t = he.models;

// docs/02-ui-spec.md §8 – all twelve tabs; stage 8ג enables the last one (product file).
const TABS = [
  'general',
  'files',
  'sizes',
  'parameters',
  'baseSize',
  'gradingRules',
  'workingTable',
  'versions',
  'corrections',
  'productFile',
  'payments',
  'timeEntries',
] as const;
type Tab = (typeof TABS)[number];
const ENABLED: ReadonlySet<Tab> = new Set<Tab>(['general', 'files', 'sizes', 'parameters', 'baseSize', 'gradingRules', 'workingTable', 'versions', 'corrections', 'productFile', 'payments', 'timeEntries']);

/** Model card (docs/02-ui-spec.md §8): header, actions (archive / delete – D-23) and the tabs built so far. */
export const ModelCardPage = () => {
  const { modelId = '' } = useParams();
  const useCases = useUseCases();
  const toast = useToast();
  const navigate = useNavigate();
  const action = useSubmit();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savingAsMaster, setSavingAsMaster] = useState(false);
  // Bumped when the cover changes so the header image reloads.
  const [coverVersion, setCoverVersion] = useState(0);
  // The timer is shared (top bar, header, ▶ buttons): its version reloads the time entries tab; a change in
  // the tab (editing or deleting the running entry) reloads the timer.
  const timer = useTimer();
  const timeChanged = () => void timer.reload();
  // The open tab lives in the URL (?tab=sizes) so it survives a reload.
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab') as Tab | null;
  const tab: Tab = requested && ENABLED.has(requested) ? requested : 'general';

  const load = useCallback(() => useCases.models.get(modelId), [useCases, modelId]);
  const { state, reload } = useAsyncResult(load);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const model = state.value;
  const archived = model.archivedAt !== null;

  const toggleArchive = async () => {
    const result = await action.submit(() => (archived ? useCases.models.unarchive(model.id) : useCases.models.archive(model.id)));
    if (result?.ok) {
      toast(archived ? t.unarchivedDone : t.archivedDone);
      await reload();
    }
  };

  return (
    <section>
      <Breadcrumbs
        items={[
          { label: model.clientName, to: routes.clientCard(model.clientId) },
          { label: model.seasonName, to: routes.season(model.seasonId) },
          { label: model.name },
        ]}
      />
      <header className="model-header">
        <ModelCover key={coverVersion} modelId={model.id} name={model.name} className="model-cover" />
        <h1>
          {model.name} {model.modelNumber && <bdi dir="ltr" className="muted">{model.modelNumber}</bdi>}
        </h1>
        <span className="badge badge--status">{modelStatusLabel(model.status)}</span>
        {archived && <span className="badge">{t.archived}</span>}
        <TimerButton modelId={model.id} />
      </header>
      {archived && <p className="notice">{t.archivedNotice}</p>}
      <div className="toolbar">
        <button type="button" className="button button--secondary" onClick={() => setSavingAsMaster(true)}>
          {he.saveAsMaster.open}
        </button>
        <Link className="button button--secondary" to={routes.newModel({ duplicateOf: model.id })}>
          {t.duplicate}
        </Link>
        <button type="button" className="button button--secondary" onClick={toggleArchive} disabled={action.submitting}>
          {archived ? t.unarchive : t.archive}
        </button>
        <button type="button" className="button button--secondary" onClick={() => setConfirmDelete(true)}>
          {he.app.delete}
        </button>
      </div>
      {!confirmDelete && <ActionError error={action.error} />}

      <div role="tablist" aria-label={t.tabsLabel} className="tabs">
        {TABS.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={item === tab}
            disabled={!ENABLED.has(item)}
            title={ENABLED.has(item) ? undefined : t.tabLater}
            className={item === tab ? 'tab tab--active' : 'tab'}
            onClick={() => setParams(item === 'general' ? {} : { tab: item }, { replace: true })}
          >
            {t.tabs[item]}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={t.tabs[tab]}>
        {tab === 'general' && <ModelGeneralTab model={model} onSaved={() => void reload()} />}
        {tab === 'files' && <FilesTab modelId={model.id} modelName={model.name} onCoverChanged={() => setCoverVersion((v) => v + 1)} />}
        {tab === 'sizes' && <ModelSizesTab model={model} onChanged={() => void reload()} />}
        {tab === 'parameters' && <ParametersTab modelId={model.id} />}
        {tab === 'baseSize' && <BaseValuesTab model={model} />}
        {tab === 'gradingRules' && <GradingRulesTab modelId={model.id} />}
        {tab === 'workingTable' && <WorkingTableTab modelId={model.id} />}
        {tab === 'versions' && <VersionsTab modelId={model.id} />}
        {tab === 'corrections' && <CorrectionsTab modelId={model.id} />}
        {tab === 'productFile' && <ProductFileTab model={model} />}
        {tab === 'payments' && <PaymentsTab model={model} />}
        {tab === 'timeEntries' && <TimeEntriesTab key={`entries-${timer.version}`} modelId={model.id} onChanged={timeChanged} />}
      </div>

      {savingAsMaster && (
        <SaveAsMasterDialog
          model={model}
          onClose={() => setSavingAsMaster(false)}
          onSaved={(message) => {
            setSavingAsMaster(false);
            toast(message);
          }}
        />
      )}
      {confirmDelete && (
        <ConfirmDialog
          title={t.deleteTitle}
          message={t.deleteConfirm}
          confirmLabel={he.app.delete}
          busy={action.submitting}
          error={action.error ? (action.error.code === 'CONFLICT_FOREIGN_KEY' ? t.deleteBlocked : errorMessage(action.error)) : null}
          onCancel={() => {
            setConfirmDelete(false);
            action.clearError();
          }}
          onConfirm={async () => {
            const result = await action.submit(() => useCases.models.delete(model.id));
            if (result?.ok) {
              toast(t.deleted);
              navigate(routes.season(model.seasonId));
            }
          }}
        />
      )}
    </section>
  );
};
