import { useCallback, useMemo, useState } from 'react';
import type { WorkTotals } from '../../../application/UseCases';
import { ok } from '../../../shared/Result';
import { SelectField, TextField } from '../../components/FormFields';
import { ActionError } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { formatDuration } from '../../lib/format';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { WORK_PERIODS, workPeriodRange, type WorkPeriod, type WorkPeriodChoice } from '../../lib/workPeriod';
import { useUseCases } from '../../ServicesProvider';

const t = he.workTime;
const NO_TOTALS: WorkTotals = { byModel: {}, byClient: {} };

/**
 * D-44: the hours of the client and model lists for a chosen period (this month by default).
 * `totals` is null while loading, or when the range is reversed (`invalid`).
 */
export const useWorkTotals = () => {
  const useCases = useUseCases();
  const [choice, setChoice] = useState<WorkPeriodChoice>({ period: 'month', from: '', to: '' });
  const range = useMemo(() => workPeriodRange(choice), [choice]);
  const from = range?.from ?? null;
  const to = range?.to ?? null;
  const valid = range !== null;
  const load = useCallback(() => (valid ? useCases.timeEntries.totals({ from, to }) : Promise.resolve(ok(NO_TOTALS))), [useCases, valid, from, to]);
  const { state, reload } = useAsyncResult(load);
  return {
    choice,
    setChoice,
    invalid: !valid,
    totals: valid && state.status === 'success' ? state.value : null,
    error: state.status === 'error' ? state.error : null,
    reload,
  };
};

export type WorkTotalsState = ReturnType<typeof useWorkTotals>;

/** The period select (and the two dates of a range), placed with the list filters. */
export const WorkPeriodFilter = ({ work }: { work: WorkTotalsState }) => {
  const { choice, setChoice } = work;
  return (
    <>
      <SelectField
        label={t.period}
        value={choice.period}
        onChange={(value) => setChoice({ ...choice, period: value as WorkPeriod })}
        options={WORK_PERIODS.map((p) => ({ value: p, label: t.periods[p] }))}
      />
      {choice.period === 'range' && (
        <>
          <TextField label={t.from} type="date" value={choice.from} onChange={(from) => setChoice({ ...choice, from })} />
          <TextField label={t.to} type="date" value={choice.to} onChange={(to) => setChoice({ ...choice, to })} error={work.invalid ? t.rangeInvalid : undefined} />
        </>
      )}
      {work.error && <ActionError error={work.error} />}
    </>
  );
};

/** One hours cell: H:MM, "–" without time in the period, empty while loading. */
export const WorkHours = ({ minutes, loading }: { minutes: number | undefined; loading: boolean }) =>
  loading ? null : minutes ? <bdi dir="ltr">{formatDuration(minutes)}</bdi> : <>{t.none}</>;
