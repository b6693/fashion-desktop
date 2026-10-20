import { useCallback } from 'react';
import { he } from '../i18n/he';
import { ErrorView, LoadingView } from '../components/StatusViews';
import { useAsyncResult } from '../lib/useAsyncResult';
import { useUseCases } from '../ServicesProvider';

export const AboutPage = () => {
  const useCases = useUseCases();
  const load = useCallback(() => useCases.system.getSystemInfo(), [useCases]);
  const { state, reload } = useAsyncResult(load);

  return (
    <section>
      <h1>{he.about.title}</h1>
      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && (
        <dl className="details">
          <dt>{he.about.appVersion}</dt>
          <dd>
            <bdi dir="ltr">{state.value.appVersion}</bdi>
          </dd>
          <dt>{he.about.schemaVersion}</dt>
          <dd>
            <bdi dir="ltr">{state.value.database.schemaVersion}</bdi>
          </dd>
          <dt>{he.about.sqliteVersion}</dt>
          <dd>
            <bdi dir="ltr">{state.value.database.sqliteVersion}</bdi>
          </dd>
          <dt>{he.about.databaseLocation}</dt>
          <dd>
            <bdi dir="ltr">{state.value.database.databaseLocation}</bdi>
          </dd>
        </dl>
      )}
    </section>
  );
};
