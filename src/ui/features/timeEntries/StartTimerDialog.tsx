import { useCallback, useId, useState } from 'react';
import { Dialog } from '../../components/Dialog';
import { SelectField, TextField } from '../../components/FormFields';
import { ErrorView, LoadingView } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useUseCases } from '../../ServicesProvider';
import { workTypeOptions } from '../labels';
import { useTimer } from './TimerContext';

const t = he.timer;
const SHOWN = 30;

/** "Start work…" from the top bar: search an open model, choose a work type (optional), start (D-21). */
export const StartTimerDialog = ({ onClose }: { onClose: () => void }) => {
  const useCases = useUseCases();
  const timer = useTimer();
  const listId = useId();
  const [search, setSearch] = useState('');
  const [modelId, setModelId] = useState<string | null>(null);
  const [workType, setWorkType] = useState('');
  const [missing, setMissing] = useState(false);
  const load = useCallback(() => useCases.models.list(search.trim() ? { status: 'open', search: search.trim() } : { status: 'open' }), [useCases, search]);
  const { state, reload } = useAsyncResult(load);

  const start = () => {
    if (modelId === null) {
      setMissing(true);
      return;
    }
    // The dialog closes first: "stop there and start here" and errors are shown by the timer itself.
    onClose();
    void timer.start(modelId, { workType: workType || null });
  };

  return (
    <Dialog title={t.startTitle} onClose={onClose}>
      <TextField label={t.search} value={search} onChange={setSearch} />
      <fieldset className="choice-list" aria-describedby={missing ? listId : undefined}>
        <legend>{t.models}</legend>
        {state.status === 'loading' && <LoadingView />}
        {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
        {state.status === 'success' && state.value.length === 0 && <p className="muted">{t.noModels}</p>}
        {state.status === 'success' &&
          state.value.slice(0, SHOWN).map((m) => (
            <label key={m.id} className="choice">
              <input
                type="radio"
                name="timer-model"
                checked={modelId === m.id}
                onChange={() => {
                  setModelId(m.id);
                  setMissing(false);
                }}
              />
              <span>
                {m.name} {m.modelNumber && <bdi dir="ltr" className="muted">{m.modelNumber}</bdi>}
                <span className="muted">
                  {' · '}
                  {m.clientName} · {m.seasonName}
                </span>
              </span>
            </label>
          ))}
      </fieldset>
      {missing && (
        <p id={listId} className="field-error">
          {t.chooseModel}
        </p>
      )}
      <SelectField label={t.workType} value={workType} onChange={setWorkType} options={workTypeOptions} placeholder={t.noWorkType} />
      <div className="dialog-actions">
        <button type="button" className="button" onClick={start} disabled={timer.submitting}>
          {t.startHere}
        </button>
        <button type="button" className="button button--ghost" onClick={onClose}>
          {he.app.cancel}
        </button>
      </div>
    </Dialog>
  );
};
