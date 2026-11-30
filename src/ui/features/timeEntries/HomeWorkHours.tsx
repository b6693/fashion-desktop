import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ErrorView, LoadingView } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { formatDuration } from '../../lib/format';
import { loadAll } from '../../lib/loadAll';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { workPeriodRange, type WorkPeriod } from '../../lib/workPeriod';
import { routes } from '../../routes';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';

const t = he.dashboard.workHours;
const TOP = 5;

const rangeOf = (period: WorkPeriod) => workPeriodRange({ period, from: '', to: '' }) ?? { from: null, to: null };
const sum = (minutes: Readonly<Record<string, number>>) => Object.values(minutes).reduce((a, b) => a + b, 0);

/**
 * Home page – hours this month (D-44; docs/02-ui-spec.md §1): the total, last month beside it, and one bar per client
 * with time this month, largest first, on one baseline. Names and figures are printed, so the bars need no legend; the
 * client list (hours column, any period) is the table view. `reloadKey` changes when a timer starts or stops.
 */
export const HomeWorkHours = ({ reloadKey }: { reloadKey: number }) => {
  const useCases = useUseCases();
  const load = useCallback(() => {
    void reloadKey; // a stopped timer adds hours – read again
    return loadAll({
      month: useCases.timeEntries.totals(rangeOf('month')),
      last: useCases.timeEntries.totals(rangeOf('lastMonth')),
      clients: useCases.clients.list(),
    });
  }, [useCases, reloadKey]);
  const { state, reload } = useAsyncResult(load);

  return (
    <section className="panel work-hours" aria-label={t.title}>
      <h2>{t.title}</h2>
      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} message={t.loadFailed} />}
      {state.status === 'success' && <Figures {...state.value} />}
    </section>
  );
};

const Figures = ({
  month,
  last,
  clients,
}: {
  month: { readonly byClient: Readonly<Record<string, number>> };
  last: { readonly byClient: Readonly<Record<string, number>> };
  clients: readonly { readonly id: string; readonly name: string }[];
}) => {
  const rows = clients
    .map((c) => ({ id: c.id, name: c.name, minutes: month.byClient[c.id] ?? 0 }))
    .filter((r) => r.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name, 'he'));
  const max = rows[0]?.minutes ?? 0;

  return (
    <>
      <span className="stat-value">
        <bdi dir="ltr">{formatDuration(sum(month.byClient))}</bdi>
      </span>
      <p className="muted">
        <bdi dir="ltr">{fill(t.lastMonth, { duration: formatDuration(sum(last.byClient)) })}</bdi>
      </p>
      {rows.length === 0 ? (
        <p className="muted">{t.none}</p>
      ) : (
        <ul className="bar-list" aria-label={t.byClient}>
          {rows.slice(0, TOP).map((row) => (
            <li key={row.id}>
              <Link to={routes.clientCard(row.id)}>{row.name}</Link>
              <span className="bar-track" aria-hidden="true">
                <span className="bar" style={{ inlineSize: `${(row.minutes / max) * 100}%` }} title={`${row.name}: ${formatDuration(row.minutes)}`} />
              </span>
              <bdi dir="ltr" className="bar-value">
                {formatDuration(row.minutes)}
              </bdi>
            </li>
          ))}
        </ul>
      )}
      {rows.length > TOP && <p className="muted">{fill(t.more, { count: rows.length - TOP })}</p>}
      <Link to={routes.clients()}>{t.toClients}</Link>
    </>
  );
};
