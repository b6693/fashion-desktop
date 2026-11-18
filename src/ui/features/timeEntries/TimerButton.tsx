import { ActionError } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { formatTime } from '../../lib/format';
import { fill } from '../labels';
import { useTimer } from './TimerContext';

const t = he.timer;

/**
 * "Start work" / "Stop work" in the model header (docs/02-ui-spec.md §8, BR-22). The timer itself, and the
 * "stop there and start here" dialog of D-21, live in TimerProvider. No live clock [SYS §23].
 */
export const TimerButton = ({ modelId }: { modelId: string }) => {
  const timer = useTimer();
  const runningHere = timer.active !== null && timer.active.modelId === modelId;

  return (
    <div className="timer">
      {runningHere && timer.active ? (
        <>
          <span className="badge badge--ok">{fill(t.runningSince, { time: formatTime(timer.active.startedAt) })}</span>
          <button type="button" className="button" onClick={() => void timer.stop()} disabled={timer.submitting}>
            {t.stop}
          </button>
        </>
      ) : (
        <button type="button" className="button button--secondary" onClick={() => void timer.start(modelId)} disabled={timer.submitting}>
          {t.start}
        </button>
      )}
    </div>
  );
};

/** The timer's error, shown once in the top bar. */
export const TimerError = () => <ActionError error={useTimer().error} />;
