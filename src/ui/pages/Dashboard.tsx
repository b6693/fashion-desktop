import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { EmptyView, ErrorView, LoadingView } from '../components/StatusViews';
import { he } from '../i18n/he';
import { useAsyncResult } from '../lib/useAsyncResult';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';
import type { CurrencyTotal } from '../../domain/payments/Payment';
import { formatMoney } from '../features/labels';
import { DashboardWork } from '../features/timeEntries/DashboardWork';
import { HomeWorkHours } from '../features/timeEntries/HomeWorkHours';
import { useTimer } from '../features/timeEntries/TimerContext';
import { BackupNotice } from '../features/backup/BackupNotice';

const t = he.dashboard;

/** Count and amount per currency, e.g. "2 · 1,250.50 ₪ · 30.00 $" (D-22). */
const Money = ({ totals }: { totals: readonly CurrencyTotal[] }) => {
  const count = totals.reduce((sum, x) => sum + x.count, 0);
  return (
    <span className="stat-value">
      <bdi dir="ltr">{count}</bdi>
      {totals.map((x) => (
        <bdi key={x.currency} dir="ltr" className="money-line">
          {formatMoney(x.amountMinor, x.currency)}
        </bdi>
      ))}
    </span>
  );
};

/** Home page – "דף הבית" (docs/02-ui-spec.md §1): clients, open models, outstanding / overdue charges (D-22), hours this month (D-44). */
export const DashboardPage = () => {
  const useCases = useUseCases();
  // Reloads after every start / stop of the shared timer (top bar, ▶, model header, here).
  const timer = useTimer();
  const timerVersion = timer.version;
  const load = useCallback(() => {
    void timerVersion; // a new timer version is a new load, so the summary is read again
    return useCases.dashboard.getSummary();
  }, [useCases, timerVersion]);
  const { state, reload } = useAsyncResult(load);

  return (
    <section>
      <h1>{he.nav.dashboard}</h1>
      <BackupNotice />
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
            <Link className="stat-card" to={routes.payments()}>
              <Money totals={state.value.outstandingPayments} />
              <span className="stat-label">{t.outstandingPayments}</span>
            </Link>
            <Link className={state.value.overduePayments.length > 0 ? 'stat-card stat-card--alert' : 'stat-card'} to={routes.payments()}>
              <Money totals={state.value.overduePayments} />
              <span className="stat-label">{t.overduePayments}</span>
            </Link>
          </div>
          <HomeWorkHours reloadKey={timerVersion} />
          <DashboardWork summary={state.value} />
          {state.value.activeClientCount === 0 && <EmptyView message={t.noClients} />}
          {state.value.activeClientCount > 0 && state.value.openModelCount === 0 && <EmptyView message={t.noModels} />}
        </>
      )}
    </section>
  );
};
