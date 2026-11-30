import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createUseCases } from '../../../application/createUseCases';
import { FakeClock, SequentialIds, silentLogger } from '../../../application/testing/fakes';
import { failure, value } from '../../../application/testing/setupUseCases';
import { openDatabase } from './openDatabase';
import type { NodeSqlExecutor } from './testing/NodeSqlExecutor';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';

// Stage 8א against a real SQLite file (node:sqlite): charges, the composite foreign keys to the client's
// season and model, CHECK constraints, RESTRICT on delete and persistence (BR-21, D-22).

const T = '2026-11-15T10:00:00.000Z';
const SARAFAN = '5d0f7a3e-1c2b-4e6a-9f10-000000000101'; // seeded by 0002

describe('stage 8א on SQLite', () => {
  let db: TempDatabase;
  let raw: NodeSqlExecutor;

  const open = async () => {
    raw = db.open();
    const opened = await openDatabase(raw, { databaseLocation: db.path, logger: testLogger });
    return createUseCases({ uow: opened.uow, diagnostics: opened.diagnostics, clock: new FakeClock(T), ids: new SequentialIds(), logger: silentLogger, appInfo: { name: 'MiddaTova', version: '0.1.0' } });
  };

  beforeEach(() => {
    db = createTempDatabase();
  });
  afterEach(() => db.cleanup());

  it('charges survive reopening with names, totals and overdue; the database enforces the rules', async () => {
    const useCases = await open();
    const client = value(await useCases.clients.create({ name: 'ארנסטר' }));
    const other = value(await useCases.clients.create({ name: 'אורדמן' }));
    const season = value(await useCases.seasons.create(client.id, { name: 'קיץ 27 רוזס' }));
    const size = value(await useCases.sizes.create({ label: '6', sizeType: 'numeric' }));
    const model = value(await useCases.models.create({ clientId: client.id, seasonId: season.id, name: 'נייסי', modelTypeId: SARAFAN, sizeIds: [size.id], baseSizeId: size.id }));
    const charge = value(
      await useCases.payments.create({ clientId: client.id, seasonId: season.id, modelId: model.id, billingStage: 'model_sample', amount: 1250.5, dueDate: '2026-11-01', accountingDocUrl: 'https://x.co/1' }),
    );
    value(await useCases.payments.create({ clientId: client.id, billingStage: 'other', amount: 30, currency: 'USD' }));
    raw.close();

    const reopened = await open();
    const list = value(await reopened.payments.list({ clientId: client.id }));
    expect(list.payments.find((p) => p.id === charge.id)).toMatchObject({ amountMinor: 125050, modelName: 'נייסי', seasonName: 'קיץ 27 רוזס', overdue: true, accountingDocUrl: 'https://x.co/1' });
    expect(list.totals.outstanding).toEqual([
      { currency: 'ILS', amountMinor: 125050, count: 1 },
      { currency: 'USD', amountMinor: 3000, count: 1 },
    ]);
    expect(value(await reopened.payments.markPaid(charge.id))).toMatchObject({ status: 'paid', paidDate: '2026-11-15' });

    // Composite FKs: a model or season of another client; CHECKs: paid without a date, zero, unknown currency.
    const insert = (columns: string, values: string) =>
      raw.execute(`INSERT INTO payments (id, client_id, billing_stage, amount_minor, created_at, updated_at${columns}) VALUES ('x', ?, 'other', 100, ?, ?${values})`, [other.id, T, T]);
    await expect(insert(', model_id', `, '${model.id}'`)).rejects.toThrow();
    await expect(insert(', season_id', `, '${season.id}'`)).rejects.toThrow();
    await expect(insert(', status', ", 'paid'")).rejects.toThrow();
    await expect(insert(', currency', ", 'EUR'")).rejects.toThrow();
    await expect(raw.execute("UPDATE payments SET amount_minor = 0 WHERE id = ?", [charge.id])).rejects.toThrow();

    expect(failure(await reopened.models.delete(model.id)).details).toMatchObject({ reason: 'model_has_payments' });
    await expect(raw.execute('DELETE FROM models WHERE id = ?', [model.id])).rejects.toThrow();
    expect(await raw.select('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('D-42: the billing type of a client and the month of a charge survive reopening', async () => {
    const useCases = await open();
    const client = value(await useCases.clients.create({ name: 'ארנסטר', billingType: 'monthly' }));
    const perModel = value(await useCases.clients.create({ name: 'אורדמן' }));
    const charge = value(await useCases.payments.create({ clientId: client.id, billingStage: 'other', billingMonth: '2026-11', amount: 3000 }));
    raw.close();

    const reopened = await open();
    expect(value(await reopened.clients.get(client.id)).billingType).toBe('monthly');
    expect(value(await reopened.clients.get(perModel.id)).billingType).toBe('per_model');
    expect(value(await reopened.payments.get(charge.id))).toMatchObject({ billingMonth: '2026-11', modelId: null, billingStage: 'other' });
    expect(value(await reopened.payments.update(charge.id, { clientId: client.id, billingStage: 'other', billingMonth: '2026-12', amount: 3000 })).billingMonth).toBe('2026-12');
    expect(value(await reopened.clients.update(client.id, { name: 'ארנסטר', billingType: 'per_model' })).billingType).toBe('per_model');
    expect(value(await reopened.clients.get(client.id)).billingType).toBe('per_model');
  });
});
