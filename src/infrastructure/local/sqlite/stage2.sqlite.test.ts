import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createUseCases } from '../../../application/createUseCases';
import { FakeClock, SequentialIds, silentLogger } from '../../../application/testing/fakes';
import { failure, value } from '../../../application/testing/setupUseCases';
import type { Uuid } from '../../../shared/ids';
import { openDatabase, type OpenedDatabase } from './openDatabase';
import type { NodeSqlExecutor } from './testing/NodeSqlExecutor';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';

// Stage 2 against a real SQLite file (node:sqlite): sizes, size sets, model sizes, constraints.

const T = '2026-10-20T08:00:00.000Z';
const SARAFAN = '5d0f7a3e-1c2b-4e6a-9f10-000000000101'; // seeded by 0002
const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'] as const;

describe('stage 2 on SQLite', () => {
  let db: TempDatabase;
  let raw: NodeSqlExecutor;
  let opened: OpenedDatabase;

  const open = async (executor = db.open()) => {
    raw = executor;
    opened = await openDatabase(executor, { databaseLocation: db.path, logger: testLogger });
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
    for (const label of [...LABELS, '14']) size[label] = value(await useCases.sizes.create({ label, sizeType: 'numeric' })).id;
    const id = (label: string) => size[label] ?? '';
    const girls = value(await useCases.sizeSets.create({ name: 'בנות 3-12', sizeIds: LABELS.map(id), defaultBaseSizeId: id('6') }));
    const details = { clientId: client.id, seasonId: winter.id, name: 'סרפן בנות', modelTypeId: SARAFAN };
    const model = value(await useCases.models.create({ ...details, sizeSetId: girls.id, sizeIds: LABELS.map(id), baseSizeId: id('6') }));
    return { useCases, client, winter, id, girls, details, model };
  };

  beforeEach(() => {
    db = createTempDatabase();
  });
  afterEach(() => db.cleanup());

  describe('use cases on SQLite', () => {
    it('sizes, a set and a model with its sizes survive closing and reopening (BR-01)', async () => {
      const { model, girls } = await seed();
      raw.close();

      const reopened = await open();

      expect(value(await reopened.sizes.list()).map((s) => [s.label, s.sortOrder])).toEqual(
        [...LABELS, '14'].map((label, i) => [label, i + 1]),
      );
      expect(value(await reopened.sizeSets.get(girls.id))).toMatchObject({
        name: 'בנות 3-12',
        defaultBaseSizeLabel: '6',
        usageCount: 1,
        items: LABELS.map((label, i) => ({ label, sortOrder: i + 1, sizeIsActive: true })),
      });
      expect(value(await reopened.modelSizes.list(model.id)).map((s) => [s.label, s.sortOrder, s.source])).toEqual(
        LABELS.map((label, i) => [label, i + 1, 'size_set']),
      );
      expect(value(await reopened.models.get(model.id))).toMatchObject({
        initialSizeSetId: girls.id,
        initialSizeSetName: 'בנות 3-12',
        baseSizeLabel: '6',
        firstSizeLabel: '3',
        lastSizeLabel: '12',
        activeSizeCount: 8,
      });
    });

    it('adds 14 after 12, deactivates 12 and blocks deactivating the base size (AT-05 without versions)', async () => {
      const { useCases, id, model } = await seed();

      value(await useCases.modelSizes.add(model.id, id('14')));
      const sizes = value(await useCases.modelSizes.list(model.id));
      expect(sizes.map((s) => s.label)).toEqual([...LABELS, '14']);

      const twelve = sizes.find((s) => s.label === '12');
      const six = sizes.find((s) => s.label === '6');
      value(await useCases.modelSizes.setActive(twelve?.id ?? '', false));
      expect(failure(await useCases.modelSizes.setActive(six?.id ?? '', false)).details).toEqual({ reason: 'base_size_locked' });

      expect(value(await useCases.modelSizes.list(model.id)).find((s) => s.label === '12')).toMatchObject({ isActive: false });
      expect(value(await useCases.models.get(model.id))).toMatchObject({ lastSizeLabel: '14', activeSizeCount: 8 });
    });

    it('counts usage of sizes and sets: used ones are deactivated, unused ones deleted (BR-18)', async () => {
      const { useCases, id, girls } = await seed();
      const spare = value(await useCases.sizes.create({ label: 'XL', sizeType: 'letter' }));

      expect(value(await useCases.sizes.list()).find((s) => s.label === '6')?.usageCount).toBe(4); // set item, set default, model size, model base
      expect(value(await useCases.sizes.delete(spare.id))).toBe('deleted');
      expect(value(await useCases.sizes.delete(id('6')))).toBe('deactivated');
      expect(value(await useCases.sizeSets.delete(girls.id))).toBe('deactivated');
    });

    it('rejects duplicates: size label per type ignoring case, set name ignoring case', async () => {
      const { useCases, id } = await seed();
      value(await useCases.sizes.create({ label: 'XS', sizeType: 'letter' }));

      expect(failure(await useCases.sizes.create({ label: 'xs', sizeType: 'letter' })).details).toEqual({ label: 'duplicate' });
      expect(failure(await useCases.sizeSets.create({ name: 'בנות 3-12', sizeIds: [id('3')] })).details).toEqual({ name: 'duplicate' });
    });

    it('a failure while writing model sizes leaves no model behind (one transaction)', async () => {
      const { details } = await seed();
      const before = await raw.select('SELECT COUNT(*) AS n FROM models');

      await expect(
        opened.uow.run(async (repos) => {
          await repos.models.insert({
            id: 'new-model' as Uuid,
            ...details,
            clientId: details.clientId,
            seasonId: details.seasonId,
            modelTypeId: SARAFAN as Uuid,
            modelNumber: null,
            status: 'draft',
            categoryId: null,
            sourceType: 'scratch',
            sourceMasterModelId: null,
            sourceModelId: null,
            initialSizeSetId: null,
            baseSizeId: null,
            notes: null,
            archivedAt: null,
            createdAt: T as never,
            updatedAt: T as never,
          });
          await repos.modelSizes.insert({
            id: 'ms' as Uuid,
            modelId: 'new-model' as Uuid,
            sizeId: 'missing-size' as Uuid,
            sortOrder: 1,
            isActive: true,
            source: 'manual',
            createdAt: T as never,
            updatedAt: T as never,
          });
        }),
      ).rejects.toThrow();

      expect(await raw.select('SELECT COUNT(*) AS n FROM models')).toEqual(before);
      expect(await raw.select("SELECT COUNT(*) AS n FROM model_sizes WHERE model_id = 'new-model'")).toEqual([{ n: 0 }]);
    });
  });

  describe('database constraints', () => {
    const insertSize = (sid: string, label: string, sizeType = 'numeric') =>
      raw.execute('INSERT INTO sizes (id, label, sort_order, size_type, is_active, created_at, updated_at) VALUES (?, ?, 99, ?, 1, ?, ?)', [
        sid,
        label,
        sizeType,
        T,
        T,
      ]);

    it('UNIQUE: size label per type ignoring case; set name ignoring case; a size once per model and per set', async () => {
      const { id, model, girls } = await seed();
      await insertSize('z1', 'XS', 'letter');
      await expect(insertSize('z2', 'xs', 'letter')).rejects.toThrow(/UNIQUE constraint failed/);
      await insertSize('z3', 'XS', 'other');
      await expect(
        raw.execute("INSERT INTO size_sets (id, name, is_active, created_at, updated_at) VALUES ('ss9', 'בנות 3-12', 1, ?, ?)", [T, T]),
      ).rejects.toThrow(/UNIQUE constraint failed/);
      await expect(
        raw.execute(
          "INSERT INTO model_sizes (id, model_id, size_id, sort_order, is_active, created_at, updated_at) VALUES ('ms9', ?, ?, 99, 1, ?, ?)",
          [model.id, id('6'), T, T],
        ),
      ).rejects.toThrow(/UNIQUE constraint failed/);
      await expect(
        raw.execute(
          "INSERT INTO size_set_items (id, size_set_id, size_id, sort_order, is_active, created_at, updated_at) VALUES ('i9', ?, ?, 99, 1, ?, ?)",
          [girls.id, id('6'), T, T],
        ),
      ).rejects.toThrow(/UNIQUE constraint failed/);
    });

    it('CHECK: untrimmed label, unknown size type, unknown model size source', async () => {
      const { id, model } = await seed();
      await expect(insertSize('z1', ' 16')).rejects.toThrow(/CHECK constraint failed/);
      await expect(insertSize('z2', '16', 'shoe')).rejects.toThrow(/CHECK constraint failed/);
      await expect(
        raw.execute(
          "INSERT INTO model_sizes (id, model_id, size_id, sort_order, is_active, source, created_at, updated_at) VALUES ('ms9', ?, ?, 9, 1, 'guess', ?, ?)",
          [model.id, id('14'), T, T],
        ),
      ).rejects.toThrow(/CHECK constraint failed/);
    });

    it('RESTRICT: a size used by a model, a set or as a base size cannot be deleted', async () => {
      const { id } = await seed();
      await expect(raw.execute('DELETE FROM sizes WHERE id = ?', [id('6')])).rejects.toThrow(/FOREIGN KEY constraint failed/);
      await expect(raw.execute('DELETE FROM sizes WHERE id = ?', [id('3')])).rejects.toThrow(/FOREIGN KEY constraint failed/);
      await raw.execute('DELETE FROM sizes WHERE id = ?', [id('14')]); // unused
    });

    it('FK: a model cannot point at a missing base size or set; a set used by a model cannot be deleted', async () => {
      const { model, girls } = await seed();
      await expect(raw.execute("UPDATE models SET base_size_id = 'missing' WHERE id = ?", [model.id])).rejects.toThrow(
        /FOREIGN KEY constraint failed/,
      );
      await expect(raw.execute("UPDATE models SET initial_size_set_id = 'missing' WHERE id = ?", [model.id])).rejects.toThrow(
        /FOREIGN KEY constraint failed/,
      );
      await expect(raw.execute('DELETE FROM size_sets WHERE id = ?', [girls.id])).rejects.toThrow(/FOREIGN KEY constraint failed/);
    });

    it('CASCADE: deleting a model removes its sizes; deleting a set removes its items', async () => {
      const { useCases, id, model } = await seed();
      const spare = value(await useCases.sizeSets.create({ name: 'ספייר', sizeIds: [id('3'), id('4')] }));

      value(await useCases.models.delete(model.id));
      await raw.execute('DELETE FROM size_sets WHERE id = ?', [spare.id]);

      expect(await raw.select('SELECT COUNT(*) AS n FROM model_sizes WHERE model_id = ?', [model.id])).toEqual([{ n: 0 }]);
      expect(await raw.select('SELECT COUNT(*) AS n FROM size_set_items WHERE size_set_id = ?', [spare.id])).toEqual([{ n: 0 }]);
      expect(await raw.select('PRAGMA foreign_key_check')).toEqual([]);
    });
  });
});
