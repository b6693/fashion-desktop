import { Link } from 'react-router-dom';
import type { DashboardSummary, ModelShortList } from '../../../application/UseCases';
import { ActionError } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { formatDuration, formatTime } from '../../lib/format';
import { useSubmit } from '../../lib/useSubmit';
import { routes } from '../../routes';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';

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

/** Dashboard (docs/02-ui-spec.md §1): the running timer with "stop" (D-21), and models waiting for a sample / for corrections. */
export const DashboardWork = ({ summary, onStopped }: { summary: DashboardSummary; onStopped: () => void }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const action = useSubmit();
  const timer = summary.activeTimer;

  const stop = async () => {
    const result = await action.submit(() => useCases.timeEntries.stop());
    if (!result?.ok) return;
    toast(fill(he.timer.stopped, { duration: formatDuration(result.value.durationMinutes ?? 0) }));
    onStopped();
  };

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
          <button type="button" className="button" onClick={() => void stop()} disabled={action.submitting}>
            {t.stopTimer}
          </button>
          <ActionError error={action.error} />
        </section>
      )}
      {summary.awaitingSample.count > 0 && <Waiting title={t.awaitingSample} list={summary.awaitingSample} />}
      {summary.awaitingCorrections.count > 0 && <Waiting title={t.awaitingCorrections} list={summary.awaitingCorrections} />}
    </div>
  );
};
