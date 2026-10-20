import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { EmptyView, ErrorView, LoadingView } from '../components/StatusViews';
import { he } from '../i18n/he';
import { useAsyncResult } from '../lib/useAsyncResult';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';

const t = he.dashboard;

/** Stage 1 dashboard (docs/02-ui-spec.md §1): client and open-model counts only. */
export const DashboardPage = () => {
  const useCases = useUseCases();
  const load = useCallback(() => useCases.dashboard.getSummary(), [useCases]);
  const { state, reload } = useAsyncResult(load);

  return (
    <section>
      <h1>{he.nav.dashboard}</h1>
      <div className="toolbar">
        <Link className="button" to={routes.clients({ new: '1' })}>
          {t.newClient}
        </Link>
        <Link className="button button--secondary" to={routes.newModel()}>
          {t.newModel}
        </Link>
      </div>
      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} message={t.loadFailed} />}
      {state.status === 'success' && (
        <>
          <div className="stat-cards">
            <Link className="stat-card" to={routes.clients()}>
              <span className="stat-value">
                <bdi dir="ltr">{state.value.activeClientCount}</bdi>
              </span>
              <span className="stat-label">{t.activeClients}</span>
            </Link>
            <Link className="stat-card" to={routes.models()}>
              <span className="stat-value">
                <bdi dir="ltr">{state.value.openModelCount}</bdi>
              </span>
              <span className="stat-label">{t.openModels}</span>
            </Link>
          </div>
          {state.value.activeClientCount === 0 && <EmptyView message={t.noClients} />}
          {state.value.activeClientCount > 0 && state.value.openModelCount === 0 && <EmptyView message={t.noModels} />}
        </>
      )}
    </section>
  );
};
