import { useState } from 'react';
import { Link } from 'react-router-dom';
import { he } from '../../i18n/he';
import { formatTime } from '../../lib/format';
import { routes } from '../../routes';
import { fill } from '../labels';
import { StartTimerDialog } from './StartTimerDialog';
import { TimerError } from './TimerButton';
import { useTimer } from './TimerContext';

const t = he.timer;

/** The timer in the top bar of every screen (D-21): the running model and its start time, or "Start work…". */
export const TimerBar = () => {
  const timer = useTimer();
  const [choosing, setChoosing] = useState(false);
  const active = timer.active;

  return (
    <div className="timer-bar" role="region" aria-label={t.bar}>
      {active ? (
        <>
          <Link to={routes.modelCard(active.modelId)} className="timer-bar__running">
            {fill(t.runningBar, { name: active.modelName, time: formatTime(active.startedAt) })}
          </Link>
          <button type="button" className="button button--small" onClick={() => void timer.stop()} disabled={timer.submitting} aria-label={fill(t.stopFor, { name: active.modelName })}>
            {t.stop}
          </button>
        </>
      ) : (
        <button type="button" className="button button--secondary button--small" onClick={() => setChoosing(true)} disabled={timer.submitting}>
          {t.startAny}
        </button>
      )}
      <TimerError />
      {choosing && <StartTimerDialog onClose={() => setChoosing(false)} />}
    </div>
  );
};

/** ▶ next to a model in the model list and the gallery: starts the timer on that model. */
export const QuickStartButton = ({ modelId, name }: { modelId: string; name: string }) => {
  const timer = useTimer();
  if (timer.active?.modelId === modelId) {
    return (
      <span className="quick-start quick-start--running" title={t.runningRow} aria-label={t.runningRow} role="img">
        ●
      </span>
    );
  }
  return (
    <button type="button" className="button button--ghost button--small quick-start" onClick={() => void timer.start(modelId)} disabled={timer.submitting} aria-label={fill(t.quickStart, { name })} title={fill(t.quickStart, { name })}>
      ▶
    </button>
  );
};
