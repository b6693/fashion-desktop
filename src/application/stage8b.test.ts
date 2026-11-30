import { describe, expect, it } from 'vitest';
import { minutesBetween, totalMinutes, validateTimeEntryInput } from '../domain/timeEntries/TimeEntry';
import type { IsoDateTime } from '../shared/time';
import { createUseCases } from './createUseCases';
import { FakeClock, InMemoryUnitOfWork, SequentialIds, fakeDiagnostics, silentLogger } from './testing/fakes';
import { failure, value } from './testing/setupUseCases';

// Stage 8ב – time tracking (BR-22, D-21, D-25; docs/02-ui-spec.md §8.12, §1).

const at = (time: string) => `2026-11-15T${time}:00.000Z` as IsoDateTime;

describe('time entry rules (domain)', () => {
  it('minutes are rounded; the total counts finished entries only', () => {
    expect(minutesBetween(at('08:00'), at('09:25'))).toBe(85);
    expect(minutesBetween(at('08:00'), '2026-11-15T08:00:31.000Z' as IsoDateTime)).toBe(1);
    expect(totalMinutes([{ durationMinutes: 85 }, { durationMinutes: null }, { durationMinutes: 15 }])).toBe(100);
  });

  it('validation: start required, end not before start, work type from the fixed list (D-25)', () => {
    expect(validateTimeEntryInput({ startedAt: '', endedAt: null }).errors).toEqual({ startedAt: 'required' });
    expect(validateTimeEntryInput({ startedAt: at('10:00'), endedAt: at('09:00') }).errors).toEqual({ endedAt: 'end_before_start' });
    expect(validateTimeEntryInput({ startedAt: '15/11/2026', endedAt: null }).errors).toEqual({ startedAt: 'invalid_date' });
    expect(validateTimeEntryInput({ startedAt: at('08:00'), endedAt: null, workType: 'knitting' }).errors).toEqual({ workType: 'invalid_value' });
    expect(validateTimeEntryInput({ startedAt: at('08:00'), endedAt: null, workType: 'sample' }).fields.workType).toBe('sample');
    expect(validateTimeEntryInput({ startedAt: at('08:00'), endedAt: null, workType: '' }).fields.workType).toBeNull();
  });
});

const seed = async () => {
  const uow = new InMemoryUnitOfWork();
  const clock = new FakeClock(at('08:00'));
  const useCases = createUseCases({ uow, clock, diagnostics: fakeDiagnostics(), ids: new SequentialIds(), logger: silentLogger, appInfo: { name: 'MiddaTova', version: '0.1.0' } });
  const type = value(await useCases.modelTypes.create('סרפן'));
  const client = value(await useCases.clients.create({ name: 'ארנסטר' }));
  const season = value(await useCases.seasons.create(client.id, { name: 'קיץ 27 רוזס' }));
  const size = value(await useCases.sizes.create({ label: '6', sizeType: 'numeric' }));
  const create = async (name: string) =>
    value(await useCases.models.create({ clientId: client.id, seasonId: season.id, name, modelTypeId: type.id, sizeIds: [size.id], baseSizeId: size.id }));
  return { uow, clock, useCases, model: await create('נייסי'), other: await create('גולף') };
};

describe('timer (D-21, AT-19)', () => {
  it('start and stop: the duration is saved and added to the model total; the timer shows on the dashboard', async () => {
    const { useCases, clock, model } = await seed();
    const started = value(await useCases.timeEntries.start(model.id, { workType: 'drafting' }));
    expect(started).toMatchObject({ startedAt: at('08:00'), endedAt: null, durationMinutes: null, workType: 'drafting' });
    expect(value(await useCases.dashboard.getSummary()).activeTimer).toMatchObject({ modelId: model.id, modelName: 'נייסי', clientName: 'ארנסטר' });

    clock.set(at('09:25'));
    expect(value(await useCases.timeEntries.stop())).toMatchObject({ endedAt: at('09:25'), durationMinutes: 85 });
    const list = value(await useCases.timeEntries.list(model.id));
    expect(list).toMatchObject({ totalMinutes: 85, active: null });
    expect(value(await useCases.dashboard.getSummary()).activeTimer).toBeNull();
    expect(failure(await useCases.timeEntries.stop()).details).toEqual({ reason: 'no_active_timer' });
  });

  it('one timer in the whole program: another model is refused with its name; "stop there and start here" does both', async () => {
    const { useCases, clock, model, other } = await seed();
    value(await useCases.timeEntries.start(model.id));
    expect(failure(await useCases.timeEntries.start(model.id)).details).toEqual({ reason: 'timer_running_here' });
    expect(failure(await useCases.timeEntries.start(other.id)).details).toEqual({ reason: 'timer_running_elsewhere', text: 'נייסי', modelId: model.id });

    clock.set(at('08:30'));
    value(await useCases.timeEntries.start(other.id, { stopOther: true }));
    expect(value(await useCases.timeEntries.list(model.id))).toMatchObject({ totalMinutes: 30, active: { modelId: other.id } });
  });

  it('a running timer survives: it is a stored row without an end', async () => {
    const { useCases, uow, model } = await seed();
    value(await useCases.timeEntries.start(model.id));
    expect([...uow.tables.timeEntries.values()].filter((e) => e.endedAt === null)).toHaveLength(1);
    expect(value(await useCases.timeEntries.active())?.modelId).toBe(model.id);
  });
});

describe('hours per model and per client in a period (D-44)', () => {
  it('finished entries started in [from, to) are summed per model and per client; the running timer is not counted', async () => {
    const { useCases, model, other } = await seed();
    const other2 = value(await useCases.clients.create({ name: 'אורדמן' }));
    const season2 = value(await useCases.seasons.create(other2.id, { name: 'חורף' }));
    const otherClientModel = value(
      await useCases.models.create({ clientId: other2.id, seasonId: season2.id, name: 'חצאית', modelTypeId: model.modelTypeId, sizeIds: [model.baseSizeId ?? ''], baseSizeId: model.baseSizeId ?? '' }),
    );
    value(await useCases.timeEntries.create(model.id, { startedAt: at('09:00'), endedAt: at('10:30') }));
    value(await useCases.timeEntries.create(model.id, { startedAt: '2026-10-31T21:00:00.000Z', endedAt: '2026-10-31T22:00:00.000Z' }));
    value(await useCases.timeEntries.create(other.id, { startedAt: at('11:00'), endedAt: at('11:45') }));
    value(await useCases.timeEntries.create(otherClientModel.id, { startedAt: at('12:00'), endedAt: at('12:20') }));
    value(await useCases.timeEntries.start(otherClientModel.id));

    const november = { from: '2026-11-01T00:00:00.000Z' as IsoDateTime, to: '2026-12-01T00:00:00.000Z' as IsoDateTime };
    expect(value(await useCases.timeEntries.totals(november))).toEqual({
      byModel: { [model.id]: 90, [other.id]: 45, [otherClientModel.id]: 20 },
      byClient: { [model.clientId]: 135, [other2.id]: 20 },
    });
    expect(value(await useCases.timeEntries.totals({ from: null, to: null })).byModel[model.id]).toBe(150);
    expect(value(await useCases.timeEntries.totals({ from: null, to: november.from })).byClient).toEqual({ [model.clientId]: 60 });
  });

  it('a range that ends before it starts is refused', async () => {
    const { useCases } = await seed();
    expect(failure(await useCases.timeEntries.totals({ from: at('10:00'), to: at('09:00') })).details).toEqual({ to: 'end_before_start' });
  });
});

describe('manual entries (D-21)', () => {
  it('add, edit and delete; a manual entry needs an end; the end is not before the start', async () => {
    const { useCases, model } = await seed();
    expect(failure(await useCases.timeEntries.create(model.id, { startedAt: at('10:00'), endedAt: null })).details).toEqual({ endedAt: 'required' });
    expect(failure(await useCases.timeEntries.create(model.id, { startedAt: at('10:00'), endedAt: at('09:00') })).details).toEqual({ endedAt: 'end_before_start' });

    const entry = value(await useCases.timeEntries.create(model.id, { startedAt: at('10:00'), endedAt: at('11:30'), workType: 'sample', note: 'מדידה' }));
    expect(entry).toMatchObject({ durationMinutes: 90, workType: 'sample', note: 'מדידה' });
    expect(value(await useCases.timeEntries.update(entry.id, { startedAt: at('10:00'), endedAt: at('10:45'), workType: 'corrections' }))).toMatchObject({ durationMinutes: 45, workType: 'corrections', note: null });
    expect(failure(await useCases.timeEntries.update(entry.id, { startedAt: at('10:00'), endedAt: null })).details).toEqual({ endedAt: 'required' });

    value(await useCases.timeEntries.delete(entry.id));
    expect(value(await useCases.timeEntries.list(model.id))).toMatchObject({ entries: [], totalMinutes: 0 });
  });

  it('the running entry can be edited without an end (a forgotten timer gets an earlier start)', async () => {
    const { useCases, model } = await seed();
    const running = value(await useCases.timeEntries.start(model.id));
    expect(value(await useCases.timeEntries.update(running.id, { startedAt: at('07:30'), endedAt: null }))).toMatchObject({ startedAt: at('07:30'), endedAt: null, durationMinutes: null });
  });

  it('entries are newest first; a model with time entries is not deleted (D-23)', async () => {
    const { useCases, model } = await seed();
    value(await useCases.timeEntries.create(model.id, { startedAt: at('06:00'), endedAt: at('07:00') }));
    value(await useCases.timeEntries.create(model.id, { startedAt: at('09:00'), endedAt: at('09:10') }));
    expect(value(await useCases.timeEntries.list(model.id)).entries.map((e) => e.durationMinutes)).toEqual([10, 60]);
    expect(failure(await useCases.models.delete(model.id)).details).toMatchObject({ reason: 'model_has_time_entries' });
  });
});

describe('dashboard – waiting models (docs/02 §1)', () => {
  it('counts models waiting for a sample and for corrections, with up to five names', async () => {
    const { useCases, model, other } = await seed();
    value(await useCases.models.update(model.id, { seasonId: model.seasonId, name: model.name, modelTypeId: model.modelTypeId, status: 'awaiting_sample' }));
    value(await useCases.models.update(other.id, { seasonId: other.seasonId, name: other.name, modelTypeId: other.modelTypeId, status: 'awaiting_corrections' }));
    const summary = value(await useCases.dashboard.getSummary());
    expect(summary.awaitingSample).toEqual({ count: 1, models: [{ id: model.id, name: 'נייסי', clientName: 'ארנסטר' }] });
    expect(summary.awaitingCorrections.count).toBe(1);
  });
});
