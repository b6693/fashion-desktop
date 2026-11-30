import { hasErrors } from '../../domain/common/validation';
import { minutesBetween, totalMinutes, validateTimeEntryInput, type TimeEntry, type TimeEntryFields } from '../../domain/timeEntries/TimeEntry';
import { AppErrorException, appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { ActiveTimeEntry } from '../../ports/repositories/TimeEntryRepository';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { TimeEntryUseCases } from '../UseCases';
import { createRunner, notFound, ruleViolation, validationFailed } from '../common/useCaseRunner';

// Time tracking (BR-22, D-21, D-25; docs/02-ui-spec.md §8.12): one running timer in the whole program,
// manual add / edit / delete. The running timer is a row without an end – it survives a restart.

export interface TimeEntryDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

/** D-21: the running timer belongs to another model – the UI offers "stop there and start here". */
const runningElsewhere = (active: ActiveTimeEntry) =>
  new AppErrorException(
    appError('VALIDATION_FAILED', 'timer_running_elsewhere', { reason: 'timer_running_elsewhere', text: active.modelName, modelId: active.modelId }),
  );

const withDuration = (fields: TimeEntryFields) => ({
  ...fields,
  durationMinutes: fields.endedAt === null ? null : minutesBetween(fields.startedAt, fields.endedAt),
});

export const makeTimeEntryUseCases = ({ uow, clock, ids, logger }: TimeEntryDeps): TimeEntryUseCases => {
  const run = createRunner(logger);

  const requireModel = async (repos: Repositories, modelId: string) => {
    const model = await repos.models.get(modelId);
    if (model === null) throw notFound('model', modelId);
    return model;
  };
  const requireEntry = async (repos: Repositories, id: string) => {
    const entry = await repos.timeEntries.get(id);
    if (entry === null) throw notFound('time_entry', id);
    return entry;
  };

  const stopActive = async (repos: Repositories): Promise<TimeEntry> => {
    const active = await repos.timeEntries.getActive();
    if (active === null) throw ruleViolation('no_active_timer');
    const now = clock.now();
    const { modelName: _m, clientName: _c, ...entry } = active;
    const stopped: TimeEntry = { ...entry, endedAt: now, durationMinutes: minutesBetween(entry.startedAt, now), updatedAt: now };
    await repos.timeEntries.update(stopped);
    logger.info('timer stopped', { timeEntryId: stopped.id, modelId: stopped.modelId, minutes: stopped.durationMinutes });
    return stopped;
  };

  return {
    list: (modelId) =>
      run('timeEntries.list', () =>
        uow.run(async (repos) => {
          await requireModel(repos, modelId);
          const entries = await repos.timeEntries.listByModel(modelId);
          return { entries, totalMinutes: totalMinutes(entries), active: await repos.timeEntries.getActive() };
        }),
      ),

    active: () => run('timeEntries.active', () => uow.run((repos) => repos.timeEntries.getActive())),

    totals: (range) =>
      run('timeEntries.totals', () =>
        uow.run(async (repos) => {
          if (range.from !== null && range.to !== null && range.to <= range.from) throw validationFailed({ to: 'end_before_start' });
          const byModel: Record<string, number> = {};
          const byClient: Record<string, number> = {};
          for (const total of await repos.timeEntries.totalsByModel(range)) {
            byModel[total.modelId] = total.minutes;
            byClient[total.clientId] = (byClient[total.clientId] ?? 0) + total.minutes;
          }
          return { byModel, byClient };
        }),
      ),

    start: (modelId, options = {}) =>
      run('timeEntries.start', () =>
        uow.run(async (repos) => {
          await requireModel(repos, modelId);
          const active = await repos.timeEntries.getActive();
          if (active !== null && active.modelId === modelId) throw ruleViolation('timer_running_here');
          if (active !== null && !options.stopOther) throw runningElsewhere(active);
          // Stopping the other timer and starting this one is one transaction.
          if (active !== null) await stopActive(repos);
          const { fields, errors } = validateTimeEntryInput({ startedAt: clock.now(), endedAt: null, workType: options.workType ?? null, note: options.note ?? null });
          if (hasErrors(errors)) throw validationFailed(errors);
          const now = clock.now();
          const entry: TimeEntry = { id: ids.newId(), modelId: modelId as Uuid, ...withDuration(fields), createdAt: now, updatedAt: now };
          await repos.timeEntries.insert(entry);
          logger.info('timer started', { timeEntryId: entry.id, modelId });
          return entry;
        }),
      ),

    stop: () => run('timeEntries.stop', () => uow.run(stopActive)),

    create: (modelId, input) =>
      run('timeEntries.create', () =>
        uow.run(async (repos) => {
          await requireModel(repos, modelId);
          const { fields, errors } = validateTimeEntryInput(input);
          // A manual entry always has an end; running timers come from "start" only.
          if (fields.endedAt === null && errors['endedAt'] === undefined) errors['endedAt'] = 'required';
          if (hasErrors(errors)) throw validationFailed(errors);
          const now = clock.now();
          const entry: TimeEntry = { id: ids.newId(), modelId: modelId as Uuid, ...withDuration(fields), createdAt: now, updatedAt: now };
          await repos.timeEntries.insert(entry);
          logger.info('time entry added', { timeEntryId: entry.id, modelId });
          return entry;
        }),
      ),

    update: (id, input) =>
      run('timeEntries.update', () =>
        uow.run(async (repos) => {
          const existing = await requireEntry(repos, id);
          const { fields, errors } = validateTimeEntryInput(input);
          // Only the running entry may stay without an end.
          if (fields.endedAt === null && existing.endedAt !== null && errors['endedAt'] === undefined) errors['endedAt'] = 'required';
          if (hasErrors(errors)) throw validationFailed(errors);
          const entry: TimeEntry = { ...existing, ...withDuration(fields), updatedAt: clock.now() };
          await repos.timeEntries.update(entry);
          logger.info('time entry updated', { timeEntryId: id });
          return entry;
        }),
      ),

    delete: (id) =>
      run('timeEntries.delete', () =>
        uow.run(async (repos) => {
          await requireEntry(repos, id);
          await repos.timeEntries.delete(id);
          logger.info('time entry deleted', { timeEntryId: id });
          return null;
        }),
      ),
  };
};
