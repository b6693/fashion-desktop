import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import type { TimeEntry } from '../../../domain/timeEntries/TimeEntry';
import type { Result } from '../../../shared/Result';
import { Dialog } from '../../components/Dialog';
import { ActionError } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { formatDuration, formatTime } from '../../lib/format';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { routes } from '../../routes';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';

const t = he.timer;

/**
 * "Start work" / "Stop work" in the model header (docs/02-ui-spec.md §8, BR-22). D-21: one timer in the
 * program – a timer on another model opens "stop there and start here". No live clock [SYS §23].
 * The parent remounts it (key) when the time entries tab changes the timer.
 */
export const TimerButton = ({ modelId, onChanged }: { modelId: string; onChanged: () => void }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const action = useSubmit();
  const [elsewhere, setElsewhere] = useState<{ name: string; modelId: string } | null>(null);
  const load = useCallback(() => useCases.timeEntries.active(), [useCases]);
  const { state, reload } = useAsyncResult(load);
  const active = state.status === 'success' ? state.value : null;
  const runningHere = active !== null && active.modelId === modelId;

  const done = async (result: Result<TimeEntry> | null, message: (entry: TimeEntry) => string) => {
    if (!result?.ok) return false;
    toast(message(result.value));
    await reload();
    onChanged();
    return true;
  };

  const start = async (stopOther = false) => {
    const result = await action.submit(() => useCases.timeEntries.start(modelId, { stopOther }));
    if (result && !result.ok && result.error.details?.['reason'] === 'timer_running_elsewhere') {
      action.clearError();
      setElsewhere({ name: String(result.error.details['text'] ?? ''), modelId: String(result.error.details['modelId'] ?? '') });
      return;
    }
    if (await done(result, () => t.started)) setElsewhere(null);
  };

  const stop = async () => {
    const result = await action.submit(() => useCases.timeEntries.stop());
    await done(result, (entry) => fill(t.stopped, { duration: formatDuration(entry.durationMinutes ?? 0) }));
  };

  if (state.status !== 'success') return null;
  return (
    <div className="timer">
      {runningHere ? (
        <>
          <span className="badge badge--ok">{fill(t.runningSince, { time: formatTime(active.startedAt) })}</span>
          <button type="button" className="button" onClick={() => void stop()} disabled={action.submitting}>
            {t.stop}
          </button>
        </>
      ) : (
        <button type="button" className="button button--secondary" onClick={() => void start()} disabled={action.submitting}>
          {t.start}
        </button>
      )}
      {!elsewhere && <ActionError error={action.error} />}
      {elsewhere && (
        <Dialog title={t.elsewhereTitle} onClose={() => setElsewhere(null)}>
          <p>{fill(t.elsewhere, { name: elsewhere.name })}</p>
          <ActionError error={action.error} />
          <div className="dialog-actions">
            <button type="button" className="button" onClick={() => void start(true)} disabled={action.submitting}>
              {t.stopAndStart}
            </button>
            <Link className="button button--secondary" to={routes.modelCard(elsewhere.modelId)} onClick={() => setElsewhere(null)}>
              {t.openOther}
            </Link>
            <button type="button" className="button button--ghost" onClick={() => setElsewhere(null)}>
              {he.app.cancel}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
};
