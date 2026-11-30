import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ErrorView, LoadingView } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { formatDuration } from '../../lib/format';
import { loadAll } from '../../lib/loadAll';
import { pieParts, slicePath, type PiePart } from '../../lib/pie';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { workPeriodRange, type WorkPeriod } from '../../lib/workPeriod';
import { routes } from '../../routes';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';

const t = he.dashboard.workHours;

const rangeOf = (period: WorkPeriod) => workPeriodRange({ period, from: '', to: '' }) ?? { from: null, to: null };
const sum = (minutes: Readonly<Record<string, number>>) => Object.values(minutes).reduce((a, b) => a + b, 0);
const percent = (share: number) => `${Math.round(share * 100)}%`;
const partLabel = (p: PiePart) => `${p.name}: ${formatDuration(p.value)} (${percent(p.share)})`;

/**
 * Home page – hours this month (D-44; docs/02-ui-spec.md §1): the total, last month beside it, and a pie of the clients'
 * share of this month's hours. Slice colours come in a fixed order (validated adjacent pairs, the last slice beside
 * the first), "others" in grey; the legend prints every name, time and share, so identity never rests on colour
 * alone. The client list (hours column, any period) is the table view. `reloadKey` changes when a timer starts or stops.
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
  const parts = pieParts(
    clients.map((c) => ({ id: c.id, name: c.name, value: month.byClient[c.id] ?? 0 })),
    t.others,
  );

  return (
    <>
      <span className="stat-value">
        <bdi dir="ltr">{formatDuration(sum(month.byClient))}</bdi>
      </span>
      <p className="muted">
        <bdi dir="ltr">{fill(t.lastMonth, { duration: formatDuration(sum(last.byClient)) })}</bdi>
      </p>
      {parts.length === 0 ? <p className="muted">{t.none}</p> : <ClientPie parts={parts} />}
      <Link to={routes.clients()}>{t.toClients}</Link>
    </>
  );
};

const SIZE = 160;
const R = SIZE / 2 - 2;

/** Slot colours by position; the folded "others" is always grey. */
const colourOf = (p: PiePart, index: number) => (p.id === null ? 'var(--chart-other)' : `var(--chart-series-${index + 1})`);

const ClientPie = ({ parts }: { parts: readonly PiePart[] }) => (
  <div className="pie-chart">
    <svg className="pie" width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`${t.byClient}: ${parts.map(partLabel).join(', ')}`}>
      {parts.map((p, i) => {
        const d = slicePath(SIZE / 2, SIZE / 2, R, p.start, p.end);
        return d === null ? (
          <circle key={p.id ?? 'others'} cx={SIZE / 2} cy={SIZE / 2} r={R} fill={colourOf(p, i)}>
            <title>{partLabel(p)}</title>
          </circle>
        ) : (
          <path key={p.id ?? 'others'} d={d} fill={colourOf(p, i)}>
            <title>{partLabel(p)}</title>
          </path>
        );
      })}
    </svg>
    <ul className="pie-legend" aria-label={t.byClient}>
      {parts.map((p, i) => (
        <li key={p.id ?? 'others'}>
          <span className="pie-swatch" style={{ background: colourOf(p, i) }} aria-hidden="true" />
          {p.id === null ? <span>{fill(t.othersCount, { count: p.count })}</span> : <Link to={routes.clientCard(p.id)}>{p.name}</Link>}
          <bdi dir="ltr" className="pie-value">
            {formatDuration(p.value)}
          </bdi>
          <bdi dir="ltr" className="pie-share muted">
            {percent(p.share)}
          </bdi>
        </li>
      ))}
    </ul>
  </div>
);
