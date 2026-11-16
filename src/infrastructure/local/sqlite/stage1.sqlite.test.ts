import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createUseCases } from '../../../application/createUseCases';
import { FakeClock, SequentialIds, silentLogger } from '../../../application/testing/fakes';
import { failure, value } from '../../../application/testing/setupUseCases';
import { openDatabase } from './openDatabase';
import type { NodeSqlExecutor } from './testing/NodeSqlExecutor';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';

// Stage 1 against a real SQLite file (node:sqlite): repositories, constraints and persistence.

const T = '2026-10-20T08:00:00.000Z';
const SARAFAN = '5d0f7a3e-1c2b-4e6a-9f10-000000000101'; // seeded by 0002
const GOLF = '5d0f7a3e-1c2b-4e6a-9f10-000000000102';
const GIRLS = '5d0f7a3e-1c2b-4e6a-9f10-000000000202';

describe('stage 1 on SQLite', () => {
  let db: TempDatabase;
  let raw: NodeSqlExecutor;

  const open = async (executor = db.open()) => {
    raw = executor;
    const opened = await openDatabase(executor, { databaseLocation: db.path, logger: testLogger });
    const useCases = createUseCases({
      uow: opened.uow,
      diagnostics: opened.diagnostics,
      clock: new FakeClock(T),
      ids: new SequentialIds(),
      logger: silentLogger,
      appInfo: { name: 'MiddaTova', version: '0.1.0' },
    });
    return useCases;
  };

  const seed = async () => {
    const useCases = await open();
    const clientA = value(await useCases.clients.create({ name: 'לקוחה א' }));
    const clientB = value(await useCases.clients.create({ name: 'לקוחה ב' }));
    const winterA = value(await useCases.seasons.create(clientA.id, { name: 'חורף 2027', code: 'FW-27', year: 2027 }));
    const winterB = value(await useCases.seasons.create(clientB.id, { name: 'חורף 2027' }));
    // Stage 2 (D-20): every new model has sizes and a base size.
    const size6 = value(await useCases.sizes.create({ label: '6', sizeType: 'numeric' }));
    const sz = { sizeIds: [size6.id], baseSizeId: size6.id };
    return { useCases, clientA, clientB, winterA, winterB, sz };
  };

  beforeEach(() => {
    db = createTempDatabase();
  });
  afterEach(() => db.cleanup());

  describe('use cases on SQLite', () => {
    it('client → season → model survives closing and reopening the database (AT-01, AT-02 basic)', async () => {
      const { useCases, sz, clientA, winterA } = await seed();
      const model = value(
        await useCases.models.create({
          ...sz,
          clientId: clientA.id,
          seasonId: winterA.id,
          name: 'סרפן בנות',
          modelNumber: '1001',
          modelTypeId: SARAFAN,
          categoryId: GIRLS,
          notes: 'הערה',
        }),
      );
      raw.close();

      const reopened = await open();

      expect(value(await reopened.clients.list())).toMatchObject([
        { name: 'לקוחה א', seasonCount: 1, modelCount: 1, openModelCount: 1 },
        { name: 'לקוחה ב', seasonCount: 1, modelCount: 0 },
      ]);
      expect(value(await reopened.seasons.listByClient(clientA.id))).toMatchObject([
        { name: 'חורף 2027', code: 'FW-27', year: 2027, status: 'active', modelCount: 1, clientName: 'לקוחה א' },
      ]);
      expect(value(await reopened.models.get(model.id))).toEqual({
        ...model,
        clientName: 'לקוחה א',
        seasonName: 'חורף 2027',
        modelTypeName: 'סרפן',
        categoryName: 'ילדות',
        initialSizeSetName: null,
        baseSizeLabel: '6',
        firstSizeLabel: '6',
        lastSizeLabel: '6',
        activeSizeCount: 1,
        sourceMasterName: null,
        sourceMasterVersion: null,
        sourceModelName: null,
      });
      expect(value(await reopened.dashboard.getSummary())).toEqual({ activeClientCount: 2, openModelCount: 1, outstandingPayments: [], overduePayments: [], activeTimer: null, awaitingSample: { count: 0, models: [] }, awaitingCorrections: { count: 0, models: [] } });
    });

    it('rejects duplicates: client name ignoring case, season per client, model number per season (D-28)', async () => {
      const { useCases, sz, clientA, clientB, winterA, winterB } = await seed();
      value(await useCases.clients.create({ name: 'Dorel' }));
      const base = { name: 'x', modelTypeId: SARAFAN, modelNumber: '1001' };
      value(await useCases.models.create({ ...sz, ...base, clientId: clientA.id, seasonId: winterA.id }));

      expect(failure(await useCases.clients.create({ name: 'DOREL' })).details).toEqual({ name: 'duplicate' });
      expect(failure(await useCases.seasons.create(clientA.id, { name: 'חורף 2027' })).details).toEqual({ name: 'duplicate' });
      expect(failure(await useCases.models.create({ ...sz, ...base, clientId: clientA.id, seasonId: winterA.id })).details).toEqual({
        modelNumber: 'duplicate',
      });
      expect(value(await useCases.models.create({ ...sz, ...base, clientId: clientB.id, seasonId: winterB.id })).modelNumber).toBe('1001');
    });

    it('rejects a model for a season of another client and moving a model there (AT-02, D-28)', async () => {
      const { useCases, sz, clientA, winterA, winterB } = await seed();

      expect(
        failure(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterB.id, name: 'x', modelTypeId: SARAFAN })).details,
      ).toEqual({ seasonId: 'season_not_in_client' });

      const model = value(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: 'x', modelTypeId: SARAFAN }));
      expect(
        failure(await useCases.models.update(model.id, { seasonId: winterB.id, name: 'x', modelTypeId: SARAFAN })).details,
      ).toEqual({ seasonId: 'season_not_in_client' });
      expect(value(await useCases.models.list({ includeArchived: true }))).toHaveLength(1);
    });

    it('archives, filters and restores (D-23); deletes a model without dependents', async () => {
      const { useCases, sz, clientA, winterA } = await seed();
      const kept = value(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: 'נשאר', modelTypeId: SARAFAN }));
      const gone = value(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: 'נמחק', modelTypeId: GOLF, status: 'completed' }));

      value(await useCases.models.archive(kept.id));
      expect(value(await useCases.models.list()).map((m) => m.name)).toEqual(['נמחק']);
      expect(value(await useCases.models.list({ includeArchived: true, status: 'open' })).map((m) => m.name)).toEqual(['נשאר']);
      expect(value(await useCases.models.unarchive(kept.id)).archivedAt).toBeNull();

      value(await useCases.models.delete(gone.id));
      expect(value(await useCases.models.list()).map((m) => m.name)).toEqual(['נשאר']);
    });

    it('searches clients and models by text, including % and _ literally', async () => {
      const { useCases, sz, clientA, winterA } = await seed();
      value(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: 'סרפן 100%', modelNumber: 'A_1', modelTypeId: SARAFAN }));
      value(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: 'סרפן 1000', modelNumber: 'AB1', modelTypeId: SARAFAN }));

      expect(value(await useCases.clients.list({ search: 'א' })).map((c) => c.name)).toEqual(['לקוחה א']);
      expect(value(await useCases.models.list({ search: '100%' })).map((m) => m.name)).toEqual(['סרפן 100%']);
      expect(value(await useCases.models.list({ search: 'a_1' })).map((m) => m.name)).toEqual(['סרפן 100%']);
    });

    it('blocks deleting a client with seasons and a season with models (BR-18)', async () => {
      const { useCases, sz, clientA, winterA } = await seed();
      value(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: 'x', modelTypeId: SARAFAN }));

      expect(failure(await useCases.clients.delete(clientA.id)).code).toBe('CONFLICT_FOREIGN_KEY');
      expect(failure(await useCases.seasons.delete(winterA.id)).code).toBe('CONFLICT_FOREIGN_KEY');
    });

    it('manages value lists: a used value cannot be deleted, an unused one can (D-25)', async () => {
      const { useCases, sz, clientA, winterA } = await seed();
      value(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: 'x', modelTypeId: SARAFAN }));
      const added = value(await useCases.modelTypes.create('שמלה'));

      expect(failure(await useCases.modelTypes.delete(SARAFAN)).details).toMatchObject({ reason: 'lookup_in_use' });
      value(await useCases.modelTypes.move(added.id, 'up'));
      value(await useCases.modelTypes.setActive(GOLF, false));

      expect(value(await useCases.modelTypes.list()).map((t) => t.name)).toEqual(['סרפן', 'שמלה', 'חצאית']);
      value(await useCases.modelTypes.delete(added.id));
      expect(value(await useCases.modelTypes.list({ includeInactive: true })).map((t) => [t.name, t.isActive, t.usageCount])).toEqual([
        ['סרפן', true, 1],
        ['גולף', false, 0],
        ['חצאית', true, 0],
      ]);
    });
  });

  describe('database constraints (the last line of defence)', () => {
    const insertModel = (id: string, clientId: string, seasonId: string, extra: { modelNumber?: string; typeId?: string } = {}) =>
      raw.execute(
        `INSERT INTO models (id, client_id, season_id, name, model_number, status, model_type_id, source_type, created_at, updated_at)
         VALUES (?, ?, ?, 'x', ?, 'draft', ?, 'scratch', ?, ?)`,
        [id, clientId, seasonId, extra.modelNumber ?? null, extra.typeId ?? SARAFAN, T, T],
      );

    it('composite FK: a model cannot point at a season of another client', async () => {
      const { clientA, winterB } = await seed();
      await expect(insertModel('m1', clientA.id, winterB.id)).rejects.toThrow(/FOREIGN KEY constraint failed/);
    });

    it('UNIQUE: client name ignoring case; season name per client; model number per season', async () => {
      const { clientA, winterA } = await seed();
      await expect(
        raw.execute("INSERT INTO clients (id, name, status, created_at, updated_at) VALUES ('c9', 'לקוחה א', 'active', ?, ?)", [T, T]),
      ).rejects.toThrow(/UNIQUE constraint failed/);
      await raw.execute("INSERT INTO clients (id, name, status, created_at, updated_at) VALUES ('c8', 'Dorel', 'active', ?, ?)", [T, T]);
      await expect(
        raw.execute("INSERT INTO clients (id, name, status, created_at, updated_at) VALUES ('c7', 'dorel', 'active', ?, ?)", [T, T]),
      ).rejects.toThrow(/UNIQUE constraint failed/);
      await expect(
        raw.execute("INSERT INTO seasons (id, client_id, name, status, created_at, updated_at) VALUES ('s9', ?, 'חורף 2027', 'active', ?, ?)", [
          clientA.id,
          T,
          T,
        ]),
      ).rejects.toThrow(/UNIQUE constraint failed/);
      await insertModel('m1', clientA.id, winterA.id, { modelNumber: '7' });
      await expect(insertModel('m2', clientA.id, winterA.id, { modelNumber: '7' })).rejects.toThrow(/UNIQUE constraint failed/);
      await insertModel('m3', clientA.id, winterA.id); // several models without a number are fine
      await insertModel('m4', clientA.id, winterA.id);
    });

    it('CHECK: end date before start date, unknown status, untrimmed name', async () => {
      const { clientA } = await seed();
      await expect(
        raw.execute(
          "INSERT INTO seasons (id, client_id, name, status, start_date, end_date, created_at, updated_at) VALUES ('s9', ?, 'x', 'active', '2027-03-01', '2027-02-01', ?, ?)",
          [clientA.id, T, T],
        ),
      ).rejects.toThrow(/CHECK constraint failed/);
      await expect(
        raw.execute("INSERT INTO clients (id, name, status, created_at, updated_at) VALUES ('c9', 'x', 'deleted', ?, ?)", [T, T]),
      ).rejects.toThrow(/CHECK constraint failed/);
      await expect(
        raw.execute("INSERT INTO clients (id, name, status, created_at, updated_at) VALUES ('c9', ' x', 'active', ?, ?)", [T, T]),
      ).rejects.toThrow(/CHECK constraint failed/);
    });

    it('RESTRICT: deleting a client with seasons, a season with models, or a type in use', async () => {
      const { clientB, winterA, clientA } = await seed();
      await insertModel('m1', clientA.id, winterA.id);
      await expect(raw.execute('DELETE FROM clients WHERE id = ?', [clientB.id])).rejects.toThrow(/FOREIGN KEY constraint failed/);
      await expect(raw.execute('DELETE FROM seasons WHERE id = ?', [winterA.id])).rejects.toThrow(/FOREIGN KEY constraint failed/);
      await expect(raw.execute('DELETE FROM model_types WHERE id = ?', [SARAFAN])).rejects.toThrow(/FOREIGN KEY constraint failed/);
    });
  });
});
