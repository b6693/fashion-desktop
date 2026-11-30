import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Season } from '../../domain/seasons/Season';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ConfirmDialog } from '../components/Dialog';
import { ActionError, EmptyView, ErrorView, LoadingView } from '../components/StatusViews';
import { useToast } from '../components/Toast';
import { ClientFormDialog } from '../features/clients/ClientFormDialog';
import { billingTypeLabel, clientStatusLabel } from '../features/labels';
import { ModelsTable } from '../features/models/ModelsTable';
import { PaymentsPanel } from '../features/payments/PaymentsPanel';
import { SeasonFormDialog } from '../features/seasons/SeasonFormDialog';
import { SeasonsTable } from '../features/seasons/SeasonsTable';
import { he } from '../i18n/he';
import { errorMessage } from '../lib/errorMessages';
import { currentMonth } from '../lib/format';
import { loadAll } from '../lib/loadAll';
import { useAsyncResult } from '../lib/useAsyncResult';
import { useSubmit } from '../lib/useSubmit';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';

const t = he.clients;
const RECENT_MODELS = 5;

/** Client card (docs/02-ui-spec.md §3) with its seasons (§4), a short model list and all its charges (D-42). */
export const ClientCardPage = () => {
  const { clientId = '' } = useParams();
  const useCases = useUseCases();
  const toast = useToast();
  const navigate = useNavigate();
  const action = useSubmit();
  const [dialog, setDialog] = useState<'edit' | 'delete' | 'newSeason' | { season: Season } | null>(null);

  const load = useCallback(
    () =>
      loadAll({
        client: useCases.clients.get(clientId),
        seasons: useCases.seasons.listByClient(clientId),
        models: useCases.models.list({ clientId }),
      }),
    [useCases, clientId],
  );
  const { state, reload } = useAsyncResult(load);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const { client, seasons, models } = state.value;
  const canDelete = client.seasonCount === 0 && client.modelCount === 0;

  const toggleStatus = async () => {
    const next = client.status === 'active' ? 'inactive' : 'active';
    const result = await action.submit(() => useCases.clients.setStatus(client.id, next));
    if (result?.ok) {
      toast(next === 'inactive' ? t.markedInactive : t.markedActive);
      await reload();
    }
  };

  const closeDialog = () => {
    setDialog(null);
    action.clearError();
  };

  return (
    <section>
      <Breadcrumbs items={[{ label: he.nav.clients, to: routes.clients() }, { label: client.name }]} />
      <h1>{client.name}</h1>
      <div className="toolbar">
        <button type="button" className="button" onClick={() => setDialog('edit')}>
          {he.app.edit}
        </button>
        <button type="button" className="button button--secondary" onClick={toggleStatus} disabled={action.submitting}>
          {client.status === 'active' ? t.markInactive : t.markActive}
        </button>
        <button type="button" className="button button--secondary" onClick={() => setDialog('delete')} disabled={!canDelete}>
          {he.app.delete}
        </button>
      </div>
      {!canDelete && <p className="muted">{t.deleteBlocked}</p>}
      {dialog === null && <ActionError error={action.error} />}

      <h2>{t.details}</h2>
      <dl className="details">
        <dt>{t.fields.status}</dt>
        <dd>{clientStatusLabel(client.status)}</dd>
        <dt>{t.fields.billingType}</dt>
        <dd>{billingTypeLabel(client.billingType)}</dd>
        <dt>{t.fields.contactName}</dt>
        <dd>{client.contactName ?? he.app.none}</dd>
        <dt>{t.fields.phone}</dt>
        <dd>
          <bdi dir="ltr">{client.phone ?? he.app.none}</bdi>
        </dd>
        <dt>{t.fields.email}</dt>
        <dd>
          <bdi dir="ltr">{client.email ?? he.app.none}</bdi>
        </dd>
        <dt>{t.fields.notes}</dt>
        <dd className="pre-line">{client.notes ?? he.app.none}</dd>
      </dl>

      <h2>{t.seasonsTitle}</h2>
      <div className="toolbar">
        <button type="button" className="button" onClick={() => setDialog('newSeason')}>
          {he.seasons.newSeason}
        </button>
      </div>
      {seasons.length === 0 ? (
        <EmptyView message={he.seasons.empty} />
      ) : (
        <SeasonsTable seasons={seasons} onEdit={(season) => setDialog({ season })} />
      )}

      <h2>{t.modelsTitle}</h2>
      <div className="toolbar">
        <Link className="button" to={routes.newModel({ clientId: client.id })}>
          {he.models.newModel}
        </Link>
        {models.length > 0 && <Link to={routes.models({ clientId: client.id })}>{t.allModels}</Link>}
      </div>
      {models.length === 0 ? <EmptyView message={he.models.empty} /> : <ModelsTable models={models.slice(0, RECENT_MODELS)} showClient={false} />}

      <h2>{t.paymentsTitle}</h2>
      <PaymentsPanel
        filter={{ clientId: client.id }}
        context={{
          clientId: client.id,
          clientFixed: true,
          // D-42: a monthly charge has no model, stage "other", and the month it covers.
          ...(client.billingType === 'monthly' ? { billingStage: 'other', billingMonth: currentMonth() } : {}),
        }}
        refs="seasonModel"
        emptyMessage={he.payments.emptyClient}
      />

      {dialog === 'edit' && (
        <ClientFormDialog
          client={client}
          onClose={closeDialog}
          onSaved={() => {
            toast(t.updated);
            closeDialog();
            void reload();
          }}
        />
      )}
      {(dialog === 'newSeason' || (typeof dialog === 'object' && dialog !== null)) && (
        <SeasonFormDialog
          clientId={client.id}
          season={typeof dialog === 'object' && dialog !== null ? dialog.season : null}
          onClose={closeDialog}
          onSaved={() => {
            toast(dialog === 'newSeason' ? he.seasons.created : he.seasons.updated);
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
            const result = await action.submit(() => useCases.clients.delete(client.id));
            if (result?.ok) {
              toast(t.deleted);
              navigate(routes.clients());
            }
          }}
        />
      )}
    </section>
  );
};
