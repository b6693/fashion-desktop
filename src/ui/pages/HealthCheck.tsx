import { useCallback } from 'react';
import type { HealthCheckReport } from '../../application/UseCases';
import { he } from '../i18n/he';
import { ErrorView, LoadingView } from '../components/StatusViews';
import { formatDateTime } from '../lib/format';
import { useAsyncResult } from '../lib/useAsyncResult';
import { useUseCases } from '../ServicesProvider';

// TEMPORARY (stage 0): proves the database, migrations, persistence and transactions work.

const Report = ({ report }: { report: HealthCheckReport }) => (
  <>
    <p className={report.allPassed ? 'banner banner--ok' : 'banner banner--fail'} role="status">
      {report.allPassed ? he.healthCheck.allPassed : he.healthCheck.someFailed}
    </p>

    <h2>{he.healthCheck.checksTitle}</h2>
    <ul className="checks">
      {report.checks.map((check) => (
        <li key={check.id} className={check.passed ? 'check check--ok' : 'check check--fail'}>
          <span className="check-mark" aria-hidden="true">
            {check.passed ? '✓' : '✗'}
          </span>
          <span className="check-label">{he.healthCheck.checks[check.id]}</span>
          <span className="check-result">
            {check.passed ? he.healthCheck.passed : he.healthCheck.failed} · <bdi dir="ltr">{check.detail}</bdi>
          </span>
        </li>
      ))}
    </ul>

    <h2>{he.healthCheck.persistenceTitle}</h2>
    <p className="muted">{he.healthCheck.persistenceHint}</p>
    {report.launchStats ? (
      <dl className="details">
        <dt>{he.healthCheck.launchCount}</dt>
        <dd>
          <bdi dir="ltr" data-testid="launch-count">
            {report.launchStats.launchCount}
          </bdi>
        </dd>
        <dt>{he.healthCheck.firstLaunchAt}</dt>
        <dd>
          <bdi dir="ltr">{formatDateTime(report.launchStats.firstLaunchAt)}</bdi>
        </dd>
        <dt>{he.healthCheck.lastLaunchAt}</dt>
        <dd>
          <bdi dir="ltr">{formatDateTime(report.launchStats.lastLaunchAt)}</bdi>
        </dd>
      </dl>
    ) : (
      <p>{he.healthCheck.noLaunchStats}</p>
    )}

    <h2>{he.healthCheck.databaseTitle}</h2>
    <dl className="details">
      <dt>{he.about.databaseLocation}</dt>
      <dd>
        <bdi dir="ltr">{report.database.databaseLocation}</bdi>
      </dd>
      <dt>{he.about.schemaVersion}</dt>
      <dd>
        <bdi dir="ltr">{report.database.schemaVersion}</bdi>
      </dd>
      <dt>{he.about.sqliteVersion}</dt>
      <dd>
        <bdi dir="ltr">{report.database.sqliteVersion}</bdi>
      </dd>
    </dl>

    <p className="muted">
      {he.healthCheck.checkedAt} <bdi dir="ltr">{formatDateTime(report.checkedAt)}</bdi>
    </p>
  </>
);

export const HealthCheckPage = () => {
  const useCases = useUseCases();
  const load = useCallback(() => useCases.system.runHealthCheck(), [useCases]);
  const { state, reload } = useAsyncResult(load);

  return (
    <section>
      <h1>{he.healthCheck.title}</h1>
      <p className="notice">{he.healthCheck.temporaryNotice}</p>
      <button type="button" className="button" onClick={reload} disabled={state.status === 'loading'}>
        {state.status === 'loading' ? he.healthCheck.running : he.healthCheck.run}
      </button>
      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && <Report report={state.value} />}
    </section>
  );
};
