import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createUseCases } from '../../../application/createUseCases';
import { FakeClock, SequentialIds, silentLogger } from '../../../application/testing/fakes';
import { failure, value } from '../../../application/testing/setupUseCases';
import { openDatabase } from './openDatabase';
import type { NodeSqlExecutor } from './testing/NodeSqlExecutor';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';
import type { IsoDateTime } from '../../../shared/time';

// Stage 8ב against a real SQLite file (node:sqlite): the running timer survives closing the program, the
// database allows one running timer only, CHECK constraints, RESTRICT (BR-22, D-21).

const SARAFAN = '5d0f7a3e-1c2b-4e6a-9f10-000000000101'; // seeded by 0002
const utc = (value: string) => value as IsoDateTime;

describe('stage 8ב on SQLite', () => {
  let db: TempDatabase;
  let raw: NodeSqlExecutor;
  const clock = new FakeClock('2026-11-15T08:00:00.000Z');

  const open = async () => {
    raw = db.open();
    const opened = await openDatabase(raw, { databaseLocation: db.path, logger: testLogger });
    return createUseCases({ uow: opened.uow, diagnostics: opened.diagnostics, clock, ids: new SequentialIds(), logger: silentLogger, appInfo: { name: 'MiddaTova', version: '0.1.0' } });
  };

  beforeEach(() => {
    db = createTempDatabase();
  });
  afterEach(() => db.cleanup());

  it('a timer started before closing is still running after reopening and stops with the right duration', async () => {
    const useCases = await open();
    const client = value(await useCases.clients.create({ name: 'ארנסטר' }));
    const season = value(await useCases.seasons.create(client.id, { name: 'קיץ 27 רוזס' }));
    const size = value(await useCases.sizes.create({ label: '6', sizeType: 'numeric' }));
    const model = value(await useCases.models.create({ clientId: client.id, seasonId: season.id, name: 'נייסי', modelTypeId: SARAFAN, sizeIds: [size.id], baseSizeId: size.id }));
    value(await useCases.timeEntries.create(model.id, { startedAt: '2026-11-14T10:00:00.000Z', endedAt: '2026-11-14T11:00:00.000Z', workType: 'grading' }));
    value(await useCases.timeEntries.start(model.id, { workType: 'drafting' }));
    raw.close();

    clock.set('2026-11-15T09:25:00.000Z');
    const reopened = await open();
    expect(value(await reopened.timeEntries.active())).toMatchObject({ modelName: 'נייסי', startedAt: '2026-11-15T08:00:00.000Z', workType: 'drafting' });
    expect(value(await reopened.timeEntries.stop())).toMatchObject({ durationMinutes: 85 });
    expect(value(await reopened.timeEntries.list(model.id)).totalMinutes).toBe(145);

    // One running timer in the database; end before start and an unknown work type are refused.
    const T = '2026-11-15T10:00:00.000Z';
    const insert = (id: string, end: string | null, workType: string | null = null) =>
      raw.execute(
        'INSERT INTO time_entries (id, model_id, started_at, ended_at, duration_minutes, work_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [id, model.id, T, end, end === null ? null : 0, workType, T, T],
      );
    await insert('a', null);
    await expect(insert('b', null)).rejects.toThrow();
    await expect(insert('c', '2026-11-15T09:00:00.000Z')).rejects.toThrow();
    await expect(insert('d', T, 'knitting')).rejects.toThrow();
    expect(failure(await reopened.models.delete(model.id)).details).toMatchObject({ reason: 'model_has_time_entries' });
    await expect(raw.execute('DELETE FROM models WHERE id = ?', [model.id])).rejects.toThrow();
  });

  it('D-44: hours per model and per client in a period – finished entries by their start, the running timer left out', async () => {
    const useCases = await open();
    const client = value(await useCases.clients.create({ name: 'ארנסטר' }));
    const season = value(await useCases.seasons.create(client.id, { name: 'קיץ 27 רוזס' }));
    const size = value(await useCases.sizes.create({ label: '6', sizeType: 'numeric' }));
    const create = async (name: string) =>
      value(await useCases.models.create({ clientId: client.id, seasonId: season.id, name, modelTypeId: SARAFAN, sizeIds: [size.id], baseSizeId: size.id }));
    const a = await create('נייסי');
    const b = await create('גולף');
    value(await useCases.timeEntries.create(a.id, { startedAt: '2026-11-14T10:00:00.000Z', endedAt: '2026-11-14T11:00:00.000Z' }));
    value(await useCases.timeEntries.create(a.id, { startedAt: '2026-10-20T10:00:00.000Z', endedAt: '2026-10-20T10:30:00.000Z' }));
    value(await useCases.timeEntries.create(b.id, { startedAt: '2026-11-30T23:59:00.000Z', endedAt: '2026-12-01T00:14:00.000Z' }));
    value(await useCases.timeEntries.start(b.id));

    const november = value(await useCases.timeEntries.totals({ from: utc('2026-11-01T00:00:00.000Z'), to: utc('2026-12-01T00:00:00.000Z') }));
    expect(november).toEqual({ byModel: { [a.id]: 60, [b.id]: 15 }, byClient: { [client.id]: 75 } });
    expect(value(await useCases.timeEntries.totals({ from: null, to: null })).byClient).toEqual({ [client.id]: 105 });
    expect(value(await useCases.timeEntries.totals({ from: utc('2026-12-01T00:00:00.000Z'), to: null }))).toEqual({ byModel: {}, byClient: {} });
  });
});
