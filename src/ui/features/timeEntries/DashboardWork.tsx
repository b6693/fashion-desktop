import { Link } from 'react-router-dom';
import type { DashboardSummary, ModelShortList } from '../../../application/UseCases';
import { he } from '../../i18n/he';
import { formatTime } from '../../lib/format';
import { routes } from '../../routes';
import { fill } from '../labels';
import { useTimer } from './TimerContext';

const t = he.dashboard;

const Waiting = ({ title, list }: { title: string; list: ModelShortList }) => (
  <section className="panel" aria-label={title}>
    <h2>
      {title} <bdi dir="ltr">({list.count})</bdi>
    </h2>
    {list.models.length > 0 && (
      <ul className="plain-list">
        {list.models.map((m) => (
          <li key={m.id}>
            <Link to={routes.modelCard(m.id)}>{m.name}</Link> <span className="muted">{m.clientName}</span>
          </li>
        ))}
      </ul>
    )}
    {list.count > list.models.length && <p className="muted">{fill(t.more, { count: list.count - list.models.length })}</p>}
  </section>
);

/**
 * Dashboard (docs/02-ui-spec.md §1): the running timer with "stop" (D-21), and models waiting for a sample / for
 * corrections. "Stop" goes through the shared timer, so the top bar follows; the dashboard reloads on every
 * timer change, wherever it was made.
 */
export const DashboardWork = ({ summary }: { summary: DashboardSummary }) => {
  const shared = useTimer();
  const timer = summary.activeTimer;

  return (
    <div className="panels">
      {timer && (
        <section className="panel panel--timer" aria-label={t.activeTimer}>
          <h2>{t.activeTimer}</h2>
          <p>
            <Link to={routes.modelCard(timer.modelId)}>{timer.modelName}</Link> <span className="muted">{timer.clientName}</span>
          </p>
          <p>
            <bdi dir="ltr">{fill(t.activeSince, { time: formatTime(timer.startedAt) })}</bdi>
          </p>
          <button type="button" className="button" onClick={() => void shared.stop()} disabled={shared.submitting}>
            {t.stopTimer}
          </button>
        </section>
      )}
      {summary.awaitingSample.count > 0 && <Waiting title={t.awaitingSample} list={summary.awaitingSample} />}
      {summary.awaitingCorrections.count > 0 && <Waiting title={t.awaitingCorrections} list={summary.awaitingCorrections} />}
    </div>
  );
};
