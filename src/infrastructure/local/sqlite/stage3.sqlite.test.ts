import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createUseCases } from '../../../application/createUseCases';
import { FakeClock, SequentialIds, silentLogger } from '../../../application/testing/fakes';
import { failure, value } from '../../../application/testing/setupUseCases';
import { openDatabase } from './openDatabase';
import type { NodeSqlExecutor } from './testing/NodeSqlExecutor';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';

// Stage 3 against a real SQLite file (node:sqlite): library, parameters, rules, constraints.

const T = '2026-10-21T08:00:00.000Z';
const SARAFAN = '5d0f7a3e-1c2b-4e6a-9f10-000000000101'; // seeded by 0002
const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'] as const;

describe('stage 3 on SQLite', () => {
  let db: TempDatabase;
  let raw: NodeSqlExecutor;

  const open = async (executor = db.open()) => {
    raw = executor;
    const opened = await openDatabase(executor, { databaseLocation: db.path, logger: testLogger });
    return createUseCases({
      uow: opened.uow,
      diagnostics: opened.diagnostics,
      clock: new FakeClock(T),
      ids: new SequentialIds(),
      logger: silentLogger,
      appInfo: { name: 'MiddaTova', version: '0.1.0' },
    });
  };

  const seed = async () => {
    const useCases = await open();
    const client = value(await useCases.clients.create({ name: 'לקוחה א' }));
    const winter = value(await useCases.seasons.create(client.id, { name: 'חורף 2027' }));
    const size: Record<string, string> = {};
    for (const label of ['2', ...LABELS, '18']) size[label] = value(await useCases.sizes.create({ label, sizeType: 'numeric' })).id;
    const id = (label: string) => size[label] ?? '';
    const model = value(
      await useCases.models.create({ clientId: client.id, seasonId: winter.id, name: 'סרפן', modelTypeId: SARAFAN, sizeIds: LABELS.map(id), baseSizeId: id('6') }),
    );
    const entry = value(await useCases.parameterDictionary.create({ name: 'רוחב חזה', category: 'רוחב' }));
    const a = value(await useCases.parameters.create(model.id, { letter: 'A', name: 'רוחב חזה', dictionaryId: entry.id }));
    const b = value(await useCases.parameters.create(model.id, { letter: 'B', name: 'אורך' }));
    return { useCases, id, model, entry, a, b };
  };

  beforeEach(() => {
    db = createTempDatabase();
  });
  afterEach(() => db.cleanup());

  it('parameters, base values and rules survive closing and reopening; the model becomes ready', async () => {
    const { useCases, id, model, a, b } = await seed();
    value(await useCases.parameters.saveBaseValues(model.id, [
      { parameterId: a.id, baseValue: 68.99 },
      { parameterId: b.id, baseValue: 40 },
    ]));
    value(await useCases.gradingRules.save(a.id, {
      method: 'range',
      ranges: [
        { fromSizeId: id('2'), toSizeId: id('8'), increment: 3, notes: 'עליון' },
        { fromSizeId: id('8'), toSizeId: id('18'), increment: 2 },
      ],
    }));
    const transitions = LABELS.slice(1).map((to, i) => ({ fromSizeId: id(LABELS[i] ?? ''), toSizeId: id(to), increment: i - 1.5 }));
    value(await useCases.gradingRules.save(b.id, { method: 'manual', manual: transitions }));
    raw.close();

    const reopened = await open();
    const overview = value(await reopened.gradingRules.overview(model.id));

    expect(overview.parameters.map((p) => [p.parameter.letter, p.parameter.baseValue, p.parameter.gradingMethod])).toEqual([
      ['A', 68.99, 'range'],
      ['B', 40, 'manual'],
    ]);
    expect(overview.parameters[0]?.ranges.map((r) => [r.increment, r.notes])).toEqual([
      [3, 'עליון'],
      [2, null],
    ]);
    expect(overview.parameters[1]?.manual.map((r) => r.increment)).toEqual([-1.5, -0.5, 0.5, 1.5, 2.5, 3.5, 4.5]);
    expect(value(await reopened.parameters.checkIntegrity(model.id))).toMatchObject({ blocking: [], ready: true });
  });

  it('library: duplicate name ignoring case; an entry in use is deactivated, not deleted', async () => {
    const { useCases, entry } = await seed();
    expect(failure(await useCases.parameterDictionary.create({ name: 'רוחב חזה ' })).details).toEqual({ name: 'duplicate' });
    expect(value(await useCases.parameterDictionary.delete(entry.id))).toBe('deactivated');
  });

  it('a size used by a rule counts as used (BR-18); RESTRICT blocks deleting it in the database', async () => {
    const { useCases, id, a } = await seed();
    value(await useCases.gradingRules.save(a.id, { method: 'range', ranges: [{ fromSizeId: id('2'), toSizeId: id('18'), increment: 3 }] }));

    expect(value(await useCases.sizes.list()).find((s) => s.label === '18')?.usageCount).toBe(1);
    await expect(raw.execute('DELETE FROM sizes WHERE id = ?', [id('18')])).rejects.toThrow(/FOREIGN KEY constraint failed/);
    expect(value(await useCases.sizes.delete(id('18')))).toBe('deactivated');
  });

  it('CASCADE: deleting a parameter removes its rules; deleting a model removes parameters and rules', async () => {
    const { useCases, id, model, a, b } = await seed();
    value(await useCases.gradingRules.save(a.id, { method: 'range', ranges: [{ fromSizeId: id('3'), toSizeId: id('12'), increment: 3 }] }));
    value(await useCases.gradingRules.save(b.id, { method: 'range', ranges: [{ fromSizeId: id('3'), toSizeId: id('12'), increment: 1 }] }));

    value(await useCases.parameters.delete(a.id));
    expect(await raw.select('SELECT COUNT(*) AS n FROM range_grading_rules')).toEqual([{ n: 1 }]);

    value(await useCases.models.delete(model.id));
    expect(await raw.select('SELECT (SELECT COUNT(*) FROM model_parameters) AS p, (SELECT COUNT(*) FROM range_grading_rules) AS r')).toEqual([{ p: 0, r: 0 }]);
  });

  it('constraints: letter length and trim, unit cm only, method values, same bound twice, duplicate rule', async () => {
    const { model, a, id } = await seed();
    const insertParameter = (pid: string, letter: string, method: string | null = null) =>
      raw.execute(
        `INSERT INTO model_parameters (id, model_id, letter, name, sort_order, source, grading_method, created_at, updated_at)
         VALUES (?, ?, ?, 'x', 9, 'manual', ?, ?, ?)`,
        [pid, model.id, letter, method, T, T],
      );
    const insertRange = (rid: string, from: string, to: string) =>
      raw.execute(
        `INSERT INTO range_grading_rules (id, model_parameter_id, from_size_id, to_size_id, increment, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, ?, ?)`,
        [rid, a.id, from, to, T, T],
      );

    await expect(insertParameter('p1', 'ABCDEF')).rejects.toThrow(/CHECK constraint failed/);
    await expect(insertParameter('p2', ' A')).rejects.toThrow(/CHECK constraint failed/);
    await expect(insertParameter('p3', 'Z', 'curve')).rejects.toThrow(/CHECK constraint failed/);
    await insertParameter('p4', 'A'); // a duplicate letter is not blocked by the database [BP §38.10]
    await expect(
      raw.execute("INSERT INTO parameter_dictionary (id, name, unit, is_active, created_at, updated_at) VALUES ('d9', 'x', 'inch', 1, ?, ?)", [T, T]),
    ).rejects.toThrow(/CHECK constraint failed/);
    await expect(insertRange('r1', id('3'), id('3'))).rejects.toThrow(/CHECK constraint failed/);
    await insertRange('r2', id('3'), id('8'));
    await expect(insertRange('r3', id('3'), id('8'))).rejects.toThrow(/UNIQUE constraint failed/);
  });
});
