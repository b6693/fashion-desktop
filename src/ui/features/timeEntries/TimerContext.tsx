import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { ActiveTimeEntry } from '../../../ports/repositories/TimeEntryRepository';
import type { AppError } from '../../../shared/AppError';
import { Dialog } from '../../components/Dialog';
import { ActionError } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { formatDuration } from '../../lib/format';
import { useSubmit } from '../../lib/useSubmit';
import { routes } from '../../routes';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';

const t = he.timer;

/**
 * The one timer of the program (D-21, BR-22), shared by the top bar, the model header and the ▶ buttons
 * in the model list and gallery. A start on another model's timer opens "stop there and start here" here,
 * once for every place. `version` changes after every start / stop so model screens can reload their entries.
 */
export interface TimerApi {
  readonly active: ActiveTimeEntry | null;
  readonly version: number;
  readonly submitting: boolean;
  readonly error: AppError | null;
  /** True when the timer started (false when it failed or waits for "stop there and start here"). */
  start(modelId: string, options?: { readonly workType?: string | null }): Promise<boolean>;
  stop(): Promise<boolean>;
  reload(): Promise<void>;
}

const TimerContext = createContext<TimerApi | null>(null);

export const useTimer = (): TimerApi => {
  const timer = useContext(TimerContext);
  if (!timer) throw new Error('useTimer outside TimerProvider');
  return timer;
};

interface Elsewhere {
  readonly modelId: string;
  readonly workType: string | null;
  readonly name: string;
  readonly otherModelId: string;
}

export const TimerProvider = ({ children }: { children: ReactNode }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const action = useSubmit();
  const [active, setActive] = useState<ActiveTimeEntry | null>(null);
  const [version, setVersion] = useState(0);
  const [elsewhere, setElsewhere] = useState<Elsewhere | null>(null);

  const reload = useCallback(async () => {
    // A failed read leaves the bar as it was; the model screens show their own errors.
    const result = await useCases.timeEntries.active().catch(() => null);
    if (result?.ok) setActive(result.value);
  }, [useCases]);

  useEffect(() => {
    let mounted = true;
    void useCases.timeEntries
      .active()
      .catch(() => null)
      .then((result) => {
        if (mounted && result?.ok) setActive(result.value);
      });
    return () => {
      mounted = false;
    };
  }, [useCases]);

  const changed = useCallback(async () => {
    await reload();
    setVersion((v) => v + 1);
  }, [reload]);

  const start = useCallback(
    async (modelId: string, options: { readonly workType?: string | null; readonly stopOther?: boolean } = {}) => {
      const workType = options.workType ?? null;
      const result = await action.submit(() => useCases.timeEntries.start(modelId, { stopOther: options.stopOther ?? false, ...(workType ? { workType } : {}) }));
      if (result && !result.ok && result.error.details?.['reason'] === 'timer_running_elsewhere') {
        action.clearError();
        setElsewhere({ modelId, workType, name: String(result.error.details['text'] ?? ''), otherModelId: String(result.error.details['modelId'] ?? '') });
        return false;
      }
      if (!result?.ok) return false;
      setElsewhere(null);
      toast(t.started);
      await changed();
      return true;
    },
    [action, useCases, toast, changed],
  );

  const stop = useCallback(async () => {
    const result = await action.submit(() => useCases.timeEntries.stop());
    if (!result?.ok) return false;
    toast(fill(t.stopped, { duration: formatDuration(result.value.durationMinutes ?? 0) }));
    await changed();
    return true;
  }, [action, useCases, toast, changed]);

  const api = useMemo<TimerApi>(
    () => ({ active, version, submitting: action.submitting, error: elsewhere ? null : action.error, start: (id, o) => start(id, o), stop, reload: changed }),
    [active, version, action.submitting, action.error, elsewhere, start, stop, changed],
  );

  return (
    <TimerContext.Provider value={api}>
      {children}
      {elsewhere && (
        <Dialog title={t.elsewhereTitle} onClose={() => setElsewhere(null)}>
          <p>{fill(t.elsewhere, { name: elsewhere.name })}</p>
          <ActionError error={action.error} />
          <div className="dialog-actions">
            <button type="button" className="button" onClick={() => void start(elsewhere.modelId, { workType: elsewhere.workType, stopOther: true })} disabled={action.submitting}>
              {t.stopAndStart}
            </button>
            <Link className="button button--secondary" to={routes.modelCard(elsewhere.otherModelId)} onClick={() => setElsewhere(null)}>
              {t.openOther}
            </Link>
            <button type="button" className="button button--ghost" onClick={() => setElsewhere(null)}>
              {he.app.cancel}
            </button>
          </div>
        </Dialog>
      )}
    </TimerContext.Provider>
  );
};
