import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ConfirmDialog } from '../components/Dialog';
import { EmptyView, ErrorView, LoadingView } from '../components/StatusViews';
import { useToast } from '../components/Toast';
import { seasonStatusLabel } from '../features/labels';
import { ModelsTable } from '../features/models/ModelsTable';
import { SeasonFormDialog } from '../features/seasons/SeasonFormDialog';
import { he } from '../i18n/he';
import { errorMessage } from '../lib/errorMessages';
import { formatDate } from '../lib/format';
import { loadAll } from '../lib/loadAll';
import { useAsyncResult } from '../lib/useAsyncResult';
import { useSubmit } from '../lib/useSubmit';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';

const t = he.seasons;

/** Season screen (docs/02-ui-spec.md §4): details and the season's models. */
export const SeasonPage = () => {
  const { seasonId = '' } = useParams();
  const useCases = useUseCases();
  const toast = useToast();
  const navigate = useNavigate();
  const action = useSubmit();
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null);

  const load = useCallback(
    () => loadAll({ season: useCases.seasons.get(seasonId), models: useCases.models.list({ seasonId }) }),
    [useCases, seasonId],
  );
  const { state, reload } = useAsyncResult(load);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const { season, models } = state.value;

  const closeDialog = () => {
    setDialog(null);
    action.clearError();
  };

  return (
    <section>
      <Breadcrumbs
        items={[
          { label: he.nav.clients, to: routes.clients() },
          { label: season.clientName, to: routes.clientCard(season.clientId) },
          { label: season.name },
        ]}
      />
      <h1>{season.name}</h1>
      <div className="toolbar">
        <button type="button" className="button" onClick={() => setDialog('edit')}>
          {he.app.edit}
        </button>
        <button type="button" className="button button--secondary" onClick={() => setDialog('delete')} disabled={season.modelCount > 0}>
          {he.app.delete}
        </button>
      </div>
      {season.modelCount > 0 && <p className="muted">{t.deleteBlocked}</p>}

      <h2>{t.details}</h2>
      <dl className="details">
        <dt>{t.fields.code}</dt>
        <dd>
          <bdi dir="ltr">{season.code ?? he.app.none}</bdi>
        </dd>
        <dt>{t.fields.year}</dt>
        <dd>
          <bdi dir="ltr">{season.year ?? he.app.none}</bdi>
        </dd>
        <dt>{t.fields.status}</dt>
        <dd>{seasonStatusLabel(season.status)}</dd>
        <dt>{t.fields.startDate}</dt>
        <dd>
          <bdi dir="ltr">{formatDate(season.startDate) || he.app.none}</bdi>
        </dd>
        <dt>{t.fields.endDate}</dt>
        <dd>
          <bdi dir="ltr">{formatDate(season.endDate) || he.app.none}</bdi>
        </dd>
      </dl>

      <h2>{he.models.title}</h2>
      <div className="toolbar">
        <Link className="button" to={routes.newModel({ clientId: season.clientId, seasonId: season.id })}>
          {he.models.newModel}
        </Link>
      </div>
      {models.length === 0 ? <EmptyView message={t.noModels} /> : <ModelsTable models={models} showClient={false} />}

      {dialog === 'edit' && (
        <SeasonFormDialog
          clientId={season.clientId}
          season={season}
          onClose={closeDialog}
          onSaved={() => {
            toast(t.updated);
            closeDialog();
            void reload();
          }}
        />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={t.deleteTitle}
          message={t.deleteConfirm}
          confirmLabel={he.app.delete}
          busy={action.submitting}
          error={action.error ? errorMessage(action.error) : null}
          onCancel={closeDialog}
          onConfirm={async () => {
            const result = await action.submit(() => useCases.seasons.delete(season.id));
            if (result?.ok) {
              toast(t.deleted);
              navigate(routes.clientCard(season.clientId));
            }
          }}
        />
      )}
    </section>
  );
};
