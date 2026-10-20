import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ConfirmDialog } from '../components/Dialog';
import { ActionError, ErrorView, LoadingView } from '../components/StatusViews';
import { useToast } from '../components/Toast';
import { modelStatusLabel } from '../features/labels';
import { ModelGeneralTab } from '../features/models/ModelGeneralTab';
import { he } from '../i18n/he';
import { errorMessage } from '../lib/errorMessages';
import { useAsyncResult } from '../lib/useAsyncResult';
import { useSubmit } from '../lib/useSubmit';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';

const t = he.models;

// docs/02-ui-spec.md §8 – all twelve tabs are listed; only "general" exists in stage 1.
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

/** Model card (docs/02-ui-spec.md §8): header, actions (archive / delete – D-23) and the general tab. */
export const ModelCardPage = () => {
  const { modelId = '' } = useParams();
  const useCases = useUseCases();
  const toast = useToast();
  const navigate = useNavigate();
  const action = useSubmit();
  const [confirmDelete, setConfirmDelete] = useState(false);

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
        <h1>
          {model.name} {model.modelNumber && <bdi dir="ltr" className="muted">{model.modelNumber}</bdi>}
        </h1>
        <span className="badge badge--status">{modelStatusLabel(model.status)}</span>
        {archived && <span className="badge">{t.archived}</span>}
      </header>
      {archived && <p className="notice">{t.archivedNotice}</p>}
      <div className="toolbar">
        <button type="button" className="button button--secondary" onClick={toggleArchive} disabled={action.submitting}>
          {archived ? t.unarchive : t.archive}
        </button>
        <button type="button" className="button button--secondary" onClick={() => setConfirmDelete(true)}>
          {he.app.delete}
        </button>
      </div>
      {!confirmDelete && <ActionError error={action.error} />}

      <div role="tablist" aria-label={t.tabsLabel} className="tabs">
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={tab === 'general'}
            disabled={tab !== 'general'}
            title={tab === 'general' ? undefined : t.tabLater}
            className={tab === 'general' ? 'tab tab--active' : 'tab'}
          >
            {t.tabs[tab]}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={t.tabs.general}>
        <ModelGeneralTab model={model} onSaved={() => void reload()} />
      </div>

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
