import { describe, expect, it } from 'vitest';
import { failure, setupUseCases, value } from './testing/setupUseCases';

// Stage 1 use cases against in-memory repositories (no SQLite, no Tauri).

const seed = async () => {
  const ctx = setupUseCases();
  const { useCases } = ctx;
  const sarafan = value(await useCases.modelTypes.create('סרפן'));
  const golf = value(await useCases.modelTypes.create('גולף'));
  const girls = value(await useCases.modelCategories.create('ילדות'));
  const clientA = value(await useCases.clients.create({ name: 'לקוחה א' }));
  const clientB = value(await useCases.clients.create({ name: 'לקוחה ב' }));
  const winterA = value(await useCases.seasons.create(clientA.id, { name: 'חורף 2027', code: 'FW-27', year: 2027 }));
  const winterB = value(await useCases.seasons.create(clientB.id, { name: 'חורף 2027' }));
  // Stage 2 (D-20): every new model has sizes and a base size.
  const size6 = value(await useCases.sizes.create({ label: '6', sizeType: 'numeric' }));
  const sz = { sizeIds: [size6.id], baseSizeId: size6.id };
  return { ...ctx, sarafan, golf, girls, clientA, clientB, winterA, winterB, sz };
};

describe('clients', () => {
  it('creates a client that appears in the list with 0 seasons and 0 models (AT-01)', async () => {
    const { useCases } = setupUseCases();
    const created = value(await useCases.clients.create({ name: '  לקוחה א ', status: 'active' }));

    expect(created.name).toBe('לקוחה א');
    expect(value(await useCases.clients.list())).toMatchObject([{ name: 'לקוחה א', seasonCount: 0, modelCount: 0 }]);
  });

  it('rejects a duplicate name, ignoring case and spaces (D-28)', async () => {
    const { useCases } = setupUseCases();
    value(await useCases.clients.create({ name: 'Dorel' }));

    const error = failure(await useCases.clients.create({ name: ' dorel ' }));

    expect(error).toMatchObject({ code: 'VALIDATION_FAILED', details: { name: 'duplicate' } });
  });

  it('allows saving a client under its own name and reports field errors', async () => {
    const { useCases } = setupUseCases();
    const client = value(await useCases.clients.create({ name: 'א' }));

    expect(value(await useCases.clients.update(client.id, { name: 'א', phone: '03-1234567' })).phone).toBe('03-1234567');
    expect(failure(await useCases.clients.update(client.id, { name: '', email: 'x' }))).toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { name: 'required', email: 'invalid_email' },
    });
  });

  it('filters by search text and status', async () => {
    const { useCases } = setupUseCases();
    const a = value(await useCases.clients.create({ name: 'דוראל' }));
    value(await useCases.clients.create({ name: 'קסטרו' }));
    value(await useCases.clients.setStatus(a.id, 'inactive'));

    expect(value(await useCases.clients.list({ search: 'קסט' })).map((c) => c.name)).toEqual(['קסטרו']);
    expect(value(await useCases.clients.list({ status: 'inactive' })).map((c) => c.name)).toEqual(['דוראל']);
  });

  it('blocks deleting a client that has seasons (BR-18) and deletes one without', async () => {
    const { useCases, clientA } = await seed();
    const empty = value(await useCases.clients.create({ name: 'ריקה' }));

    expect(failure(await useCases.clients.delete(clientA.id))).toMatchObject({
      code: 'CONFLICT_FOREIGN_KEY',
      details: { reason: 'client_has_seasons' },
    });
    expect(value(await useCases.clients.delete(empty.id))).toBeNull();
    expect(failure(await useCases.clients.get(empty.id)).code).toBe('NOT_FOUND');
  });
});

describe('seasons', () => {
  it('rejects a second season with the same name for the same client, but accepts it for another (AT-01)', async () => {
    const { useCases, clientA, winterB } = await seed();

    expect(failure(await useCases.seasons.create(clientA.id, { name: 'חורף 2027' }))).toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { name: 'duplicate' },
    });
    expect(winterB.name).toBe('חורף 2027');
  });

  it('blocks an end date before the start date (AT-01)', async () => {
    const { useCases, clientA } = await seed();
    const error = failure(
      await useCases.seasons.create(clientA.id, { name: 'קיץ 2027', startDate: '2027-03-01', endDate: '2027-02-01' }),
    );
    expect(error.details).toEqual({ endDate: 'end_before_start' });
  });

  it('lists seasons of a client with model counts and blocks deleting a season with models', async () => {
    const { useCases, sz, clientA, winterA, sarafan } = await seed();
    value(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: 'סרפן', modelTypeId: sarafan.id }));

    expect(value(await useCases.seasons.listByClient(clientA.id))).toMatchObject([{ name: 'חורף 2027', modelCount: 1 }]);
    expect(failure(await useCases.seasons.delete(winterA.id)).details).toMatchObject({ reason: 'season_has_models' });
  });

  it('returns NOT_FOUND for an unknown client', async () => {
    const { useCases } = setupUseCases();
    expect(failure(await useCases.seasons.create('missing', { name: 'x' })).code).toBe('NOT_FOUND');
  });
});

describe('models', () => {
  it('creates a draft model from scratch linked to client and season (AT-02, basic part)', async () => {
    const { useCases, sz, clientA, winterA, sarafan, girls } = await seed();

    const model = value(
      await useCases.models.create({
        ...sz,
        clientId: clientA.id,
        seasonId: winterA.id,
        name: 'סרפן בנות',
        modelTypeId: sarafan.id,
        categoryId: girls.id,
      }),
    );

    expect(model).toMatchObject({ status: 'draft', sourceType: 'scratch', clientId: clientA.id, seasonId: winterA.id, archivedAt: null });
    expect(value(await useCases.models.get(model.id))).toMatchObject({
      clientName: 'לקוחה א',
      seasonName: 'חורף 2027',
      modelTypeName: 'סרפן',
      categoryName: 'ילדות',
    });
  });

  it('rejects a season that belongs to another client (AT-02)', async () => {
    const { useCases, sz, clientA, winterB, sarafan } = await seed();

    const error = failure(
      await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterB.id, name: 'x', modelTypeId: sarafan.id }),
    );

    expect(error).toMatchObject({ code: 'VALIDATION_FAILED', details: { seasonId: 'season_not_in_client' } });
    expect(value(await useCases.models.list())).toEqual([]);
  });

  it('requires name and model type (AT-02)', async () => {
    const { useCases, sz, clientA, winterA } = await seed();
    const error = failure(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: '', modelTypeId: '' }));
    expect(error.details).toEqual({ name: 'required', modelTypeId: 'required' });
  });

  it('keeps model numbers unique per season, not across seasons (D-28)', async () => {
    const { useCases, sz, clientA, clientB, winterA, winterB, sarafan } = await seed();
    const base = { name: 'x', modelTypeId: sarafan.id, modelNumber: '1001' };
    value(await useCases.models.create({ ...sz, ...base, clientId: clientA.id, seasonId: winterA.id }));

    expect(failure(await useCases.models.create({ ...sz, ...base, clientId: clientA.id, seasonId: winterA.id })).details).toEqual({
      modelNumber: 'duplicate',
    });
    expect(value(await useCases.models.create({ ...sz, ...base, clientId: clientB.id, seasonId: winterB.id })).modelNumber).toBe('1001');
  });

  it('moves a model to another season of the same client only (D-28)', async () => {
    const { useCases, sz, clientA, winterA, winterB, sarafan } = await seed();
    const summer = value(await useCases.seasons.create(clientA.id, { name: 'קיץ 2027' }));
    const model = value(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: 'x', modelTypeId: sarafan.id }));

    expect(value(await useCases.models.update(model.id, { seasonId: summer.id, name: 'x', modelTypeId: sarafan.id })).seasonId).toBe(summer.id);
    expect(failure(await useCases.models.update(model.id, { seasonId: winterB.id, name: 'x', modelTypeId: sarafan.id })).details).toEqual({
      seasonId: 'season_not_in_client',
    });
  });

  it('archives and restores; archived models are hidden by default (D-23)', async () => {
    const { useCases, sz, clientA, winterA, sarafan, clock } = await seed();
    const model = value(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: 'x', modelTypeId: sarafan.id }));

    clock.set('2026-10-20T10:00:00.000Z');
    expect(value(await useCases.models.archive(model.id)).archivedAt).toBe('2026-10-20T10:00:00.000Z');
    expect(value(await useCases.models.list())).toEqual([]);
    expect(value(await useCases.models.list({ includeArchived: true }))).toHaveLength(1);
    expect(value(await useCases.dashboard.getSummary())).toEqual({ activeClientCount: 2, openModelCount: 0, outstandingPayments: [], overduePayments: [], activeTimer: null, awaitingSample: { count: 0, models: [] }, awaitingCorrections: { count: 0, models: [] } });

    expect(value(await useCases.models.unarchive(model.id)).archivedAt).toBeNull();
    expect(value(await useCases.models.list())).toHaveLength(1);
  });

  it('filters by status "open", type and search text', async () => {
    const { useCases, sz, clientA, winterA, sarafan, golf } = await seed();
    const base = { clientId: clientA.id, seasonId: winterA.id };
    value(await useCases.models.create({ ...sz, ...base, name: 'סרפן כותנה', modelTypeId: sarafan.id, modelNumber: 'A-1' }));
    value(await useCases.models.create({ ...sz, ...base, name: 'גולף', modelTypeId: golf.id, status: 'completed' }));

    expect(value(await useCases.models.list({ status: 'open' })).map((m) => m.name)).toEqual(['סרפן כותנה']);
    expect(value(await useCases.models.list({ modelTypeId: golf.id })).map((m) => m.name)).toEqual(['גולף']);
    expect(value(await useCases.models.list({ search: 'a-1' })).map((m) => m.name)).toEqual(['סרפן כותנה']);
  });

  it('deletes a model without dependents', async () => {
    const { useCases, sz, clientA, winterA, sarafan } = await seed();
    const model = value(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: 'x', modelTypeId: sarafan.id }));

    expect(value(await useCases.models.delete(model.id))).toBeNull();
    expect(failure(await useCases.models.get(model.id)).code).toBe('NOT_FOUND');
  });

  it('does not allow choosing an inactive type, but keeps one already assigned (D-25)', async () => {
    const { useCases, sz, clientA, winterA, sarafan, golf } = await seed();
    const model = value(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: 'x', modelTypeId: sarafan.id }));
    value(await useCases.modelTypes.setActive(sarafan.id, false));
    value(await useCases.modelTypes.setActive(golf.id, false));

    expect(value(await useCases.models.update(model.id, { seasonId: winterA.id, name: 'y', modelTypeId: sarafan.id })).name).toBe('y');
    expect(failure(await useCases.models.update(model.id, { seasonId: winterA.id, name: 'y', modelTypeId: golf.id })).details).toEqual({
      modelTypeId: 'inactive',
    });
  });
});

describe('model types / categories (D-25)', () => {
  it('appends new values, rejects duplicates and lists only active values by default', async () => {
    const { useCases } = setupUseCases();
    const a = value(await useCases.modelTypes.create('סרפן'));
    const b = value(await useCases.modelTypes.create('גולף'));
    value(await useCases.modelTypes.setActive(a.id, false));

    expect(b.sortOrder).toBe(a.sortOrder + 1);
    expect(failure(await useCases.modelTypes.create(' סרפן ')).details).toEqual({ name: 'duplicate' });
    expect(value(await useCases.modelTypes.list()).map((t) => t.name)).toEqual(['גולף']);
    expect(value(await useCases.modelTypes.list({ includeInactive: true })).map((t) => t.name)).toEqual(['סרפן', 'גולף']);
  });

  it('renames and reorders', async () => {
    const { useCases } = setupUseCases();
    const a = value(await useCases.modelCategories.create('בייבי'));
    value(await useCases.modelCategories.create('ילדות'));
    const c = value(await useCases.modelCategories.create('נערות'));

    value(await useCases.modelCategories.rename(a.id, 'תינוקות'));
    value(await useCases.modelCategories.move(c.id, 'up'));
    value(await useCases.modelCategories.move(c.id, 'up'));
    value(await useCases.modelCategories.move(c.id, 'up')); // already first – no change

    const list = value(await useCases.modelCategories.list());
    expect(list.map((x) => x.name)).toEqual(['נערות', 'תינוקות', 'ילדות']);
    expect(list.map((x) => x.sortOrder)).toEqual([1, 2, 3]);
  });

  it('does not delete a value in use; an unused value is deleted', async () => {
    const { useCases, sz, clientA, winterA, sarafan, golf } = await seed();
    value(await useCases.models.create({ ...sz, clientId: clientA.id, seasonId: winterA.id, name: 'x', modelTypeId: sarafan.id }));

    expect(failure(await useCases.modelTypes.delete(sarafan.id)).details).toMatchObject({ reason: 'lookup_in_use', count: 1 });
    expect(value(await useCases.modelTypes.delete(golf.id))).toBeNull();
  });
});

describe('transactions in use cases', () => {
  it('a failed create leaves nothing behind', async () => {
    const { useCases, uow } = setupUseCases();
    const before = uow.tables.clients.size;

    failure(await useCases.clients.create({ name: '' }));

    expect(uow.tables.clients.size).toBe(before);
  });
});
