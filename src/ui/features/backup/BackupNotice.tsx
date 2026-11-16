import { useCallback, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { he } from '../../i18n/he';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { routes } from '../../routes';
import { useUseCases } from '../../ServicesProvider';

/**
 * Dashboard: the first-run wizard for an empty database (AT-22), and a warning when there is no recent
 * backup (D-08). Errors are ignored here – the backup screen shows them.
 */
export const BackupNotice = () => {
  const useCases = useUseCases();
  const navigate = useNavigate();
  const loadFirstRun = useCallback(() => useCases.backup.firstRun(), [useCases]);
  const firstRun = useAsyncResult(loadFirstRun).state;
  const loadStatus = useCallback(() => useCases.backup.status(), [useCases]);
  const status = useAsyncResult(loadStatus).state;
  const needed = firstRun.status === 'success' && firstRun.value.needed;

  useEffect(() => {
    if (needed) navigate(routes.welcome(), { replace: true });
  }, [needed, navigate]);

  if (status.status !== 'success' || status.value.warning === null) return null;
  return (
    <p className="notice notice--warning" role="status">
      {he.backup.warnings[status.value.warning]} <Link to={routes.backup()}>{he.backup.toBackup}</Link>
    </p>
  );
};
