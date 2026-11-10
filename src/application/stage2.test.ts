import { describe, expect, it } from 'vitest';
import { failure, setupUseCases, value } from './testing/setupUseCases';
import type { Uuid } from '../shared/ids';

// Stage 2 use cases against in-memory repositories: sizes, size sets, model sizes (BR-01, BR-06, BR-07, D-20).

const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'] as const; // .claude/rules/testing.md standard sizes

const seed = async () => {
  const ctx = setupUseCases();
  const { useCases } = ctx;
  const sarafan = value(await useCases.modelTypes.create('סרפן'));
  const client = value(await useCases.clients.create({ name: 'לקוחה א' }));
  const winter = value(await useCases.seasons.create(client.id, { name: 'חורף 2027' }));
  const size: Record<string, string> = {};
  for (const label of [...LABELS, '14']) size[label] = value(await useCases.sizes.create({ label, sizeType: 'numeric' })).id;
  const id = (label: string) => size[label] ?? '';
  const girls = value(
    await useCases.sizeSets.create({ name: 'בנות 3-12', sizeIds: LABELS.map(id), defaultBaseSizeId: id('6') }),
  );
  const details = { clientId: client.id, seasonId: winter.id, name: 'סרפן בנות', modelTypeId: sarafan.id };
  return { ...ctx, id, girls, details };
};

const labelsOf = (sizes: readonly { label: string }[]) => sizes.map((s) => s.label);

describe('sizes (settings)', () => {
  it('appends by default, inserts at a chosen place and keeps the order 1..n', async () => {
    const { useCases } = setupUseCases();
    value(await useCases.sizes.create({ label: '4', sizeType: 'numeric' }));
    value(await useCases.sizes.create({ label: '8', sizeType: 'numeric' }));
    value(await useCases.sizes.create({ label: '6', sizeType: 'numeric', insertAt: 1 }));

    const list = value(await useCases.sizes.list());
    expect(labelsOf(list)).toEqual(['4', '6', '8']);
    expect(list.map((s) => s.sortOrder)).toEqual([1, 2, 3]);
  });

  it('rejects the same label of the same type ignoring case, allows it for another type', async () => {
    const { useCases } = setupUseCases();
    value(await useCases.sizes.create({ label: 'XS', sizeType: 'letter' }));

    expect(failure(await useCases.sizes.create({ label: ' xs ', sizeType: 'letter' }))).toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { label: 'duplicate' },
    });
    expect(value(await useCases.sizes.create({ label: 'XS', sizeType: 'other' })).label).toBe('XS');
    expect(failure(await useCases.sizes.create({ label: '', sizeType: 'letter' })).details).toEqual({ label: 'required' });
  });

  it('moves, edits and deactivates; inactive sizes are listed only on request', async () => {
    const { useCases } = setupUseCases();
    const a = value(await useCases.sizes.create({ label: 'S', sizeType: 'letter' }));
    const b = value(await useCases.sizes.create({ label: 'M', sizeType: 'letter' }));

    value(await useCases.sizes.move(b.id, 'up'));
    value(await useCases.sizes.update(a.id, { label: 'Small', sizeType: 'letter' }));
    value(await useCases.sizes.setActive(b.id, false));

    expect(labelsOf(value(await useCases.sizes.list()))).toEqual(['Small']);
    expect(labelsOf(value(await useCases.sizes.list({ includeInactive: true })))).toEqual(['M', 'Small']);
  });

  it('deletes an unused size; a used size is deactivated instead (BR-18)', async () => {
    const { useCases, id } = await seed();

    expect(value(await useCases.sizes.delete(id('14')))).toBe('deleted');
    expect(value(await useCases.sizes.delete(id('3')))).toBe('deactivated');
    expect(value(await useCases.sizes.list({ includeInactive: true })).find((s) => s.label === '3')).toMatchObject({ isActive: false });
  });
});

describe('size sets (settings)', () => {
  it('saves the sizes in the given order with the default base size', async () => {
    const { useCases, girls } = await seed();

    const set = value(await useCases.sizeSets.get(girls.id));
    expect(labelsOf(set.items)).toEqual([...LABELS]);
    expect(set.defaultBaseSizeLabel).toBe('6');
  });

  it('requires sizes, a unique name, and a default base size that is in the set', async () => {
    const { useCases, id } = await seed();

    expect(failure(await useCases.sizeSets.create({ name: 'ריק', sizeIds: [] })).details).toEqual({ sizeIds: 'required' });
    expect(failure(await useCases.sizeSets.create({ name: ' בנות 3-12 ', sizeIds: [id('3')] })).details).toEqual({ name: 'duplicate' });
    expect(failure(await useCases.sizeSets.create({ name: 'x', sizeIds: [id('3')], defaultBaseSizeId: id('6') })).details).toEqual({
      defaultBaseSizeId: 'base_not_in_sizes',
    });
  });

  it('blocks removing the default base size from the set before replacing it', async () => {
    const { useCases, id, girls } = await seed();

    const withoutSix = LABELS.filter((l) => l !== '6').map(id);
    expect(failure(await useCases.sizeSets.update(girls.id, { name: girls.name, sizeIds: withoutSix, defaultBaseSizeId: id('6') })).details).toEqual({
      defaultBaseSizeId: 'base_not_in_sizes',
    });
    value(await useCases.sizeSets.update(girls.id, { name: girls.name, sizeIds: withoutSix, defaultBaseSizeId: id('8') }));
    expect(labelsOf(value(await useCases.sizeSets.get(girls.id)).items)).not.toContain('6');
  });

  it('keeps a size that became inactive, but does not accept a newly added inactive size', async () => {
    const { useCases, id, girls } = await seed();
    value(await useCases.sizes.setActive(id('3'), false));
    value(await useCases.sizes.setActive(id('14'), false));

    const sizeIds = LABELS.map(id);
    expect(value(await useCases.sizeSets.update(girls.id, { name: girls.name, sizeIds })).name).toBe(girls.name);
    expect(failure(await useCases.sizeSets.update(girls.id, { name: girls.name, sizeIds: [...sizeIds, id('14')] })).details).toEqual({
      sizeIds: 'inactive',
    });
  });

  it('deletes an unused set; a set that models were created from is deactivated (BR-18)', async () => {
    const { useCases, id, girls, details } = await seed();
    const spare = value(await useCases.sizeSets.create({ name: 'ספייר', sizeIds: [id('3')] }));
    value(await useCases.models.create({ ...details, sizeSetId: girls.id, sizeIds: LABELS.map(id), baseSizeId: id('6') }));

    expect(value(await useCases.sizeSets.delete(spare.id))).toBe('deleted');
    expect(value(await useCases.sizeSets.delete(girls.id))).toBe('deactivated');
    expect(value(await useCases.sizeSets.list())).toEqual([]);
    expect(value(await useCases.sizeSets.list({ includeInactive: true }))).toMatchObject([{ name: 'בנות 3-12', isActive: false, usageCount: 1 }]);
  });
});

describe('creating a model with sizes (BR-01, D-20)', () => {
  it('from a set: model sizes in set order, source "size_set", base size and initial set saved', async () => {
    const { useCases, id, girls, details } = await seed();

    const model = value(await useCases.models.create({ ...details, sizeSetId: girls.id, sizeIds: LABELS.map(id), baseSizeId: id('6') }));

    expect(model).toMatchObject({ initialSizeSetId: girls.id, baseSizeId: id('6') });
    const sizes = value(await useCases.modelSizes.list(model.id));
    expect(labelsOf(sizes)).toEqual([...LABELS]);
    expect(sizes.map((s) => [s.sortOrder, s.isActive, s.source])).toEqual(LABELS.map((_, i) => [i + 1, true, 'size_set']));
    expect(value(await useCases.models.get(model.id))).toMatchObject({
      initialSizeSetName: 'בנות 3-12',
      baseSizeLabel: '6',
      firstSizeLabel: '3',
      lastSizeLabel: '12',
      activeSizeCount: 8,
    });
  });

  it('without a set: sizes chosen manually in the chosen order, source "manual"', async () => {
    const { useCases, id, details } = await seed();

    const model = value(await useCases.models.create({ ...details, sizeIds: [id('4'), id('5'), id('6')], baseSizeId: id('4') }));

    expect(model.initialSizeSetId).toBeNull();
    expect(value(await useCases.modelSizes.list(model.id)).map((s) => [s.label, s.source])).toEqual([
      ['4', 'manual'],
      ['5', 'manual'],
      ['6', 'manual'],
    ]);
  });

  it('a set edited by hand: removed sizes stay out, added sizes are "manual"', async () => {
    const { useCases, id, girls, details } = await seed();

    const model = value(
      await useCases.models.create({ ...details, sizeSetId: girls.id, sizeIds: [id('6'), id('7'), id('14')], baseSizeId: id('6') }),
    );

    expect(value(await useCases.modelSizes.list(model.id)).map((s) => [s.label, s.source])).toEqual([
      ['6', 'size_set'],
      ['7', 'size_set'],
      ['14', 'manual'],
    ]);
  });

  it('rejects a model without sizes or without a base size, or with a base size outside its sizes (D-20)', async () => {
    const { useCases, id, details, uow } = await seed();

    expect(failure(await useCases.models.create({ ...details, sizeIds: [], baseSizeId: '' })).details).toEqual({
      sizeIds: 'required',
      baseSizeId: 'required',
    });
    expect(failure(await useCases.models.create({ ...details, sizeIds: [id('4')], baseSizeId: '' })).details).toEqual({ baseSizeId: 'required' });
    expect(failure(await useCases.models.create({ ...details, sizeIds: [id('4')], baseSizeId: id('6') })).details).toEqual({
      baseSizeId: 'base_not_in_sizes',
    });
    expect(failure(await useCases.models.create({ ...details, sizeIds: [id('4'), id('4')], baseSizeId: id('4') })).details).toEqual({
      sizeIds: 'duplicate',
    });
    expect(uow.tables.models.size).toBe(0);
    expect(uow.tables.modelSizes.size).toBe(0);
  });

  it('rejects inactive or unknown sizes and an inactive set; nothing is saved', async () => {
    const { useCases, id, girls, details, uow } = await seed();
    value(await useCases.sizes.setActive(id('14'), false));

    expect(failure(await useCases.models.create({ ...details, sizeIds: [id('14')], baseSizeId: id('14') })).details).toEqual({
      sizeIds: 'inactive',
    });
    expect(failure(await useCases.models.create({ ...details, sizeIds: ['missing'], baseSizeId: 'missing' })).details).toEqual({
      sizeIds: 'not_found',
    });
    value(await useCases.sizeSets.setActive(girls.id, false));
    expect(failure(await useCases.models.create({ ...details, sizeSetId: girls.id, sizeIds: [id('6')], baseSizeId: id('6') })).details).toEqual({
      sizeSetId: 'inactive',
    });
    expect(uow.tables.models.size).toBe(0);
    expect(uow.tables.modelSizes.size).toBe(0);
  });

  it('changing the set later does not change an existing model [BP §7, §15A]', async () => {
    const { useCases, id, girls, details } = await seed();
    const model = value(await useCases.models.create({ ...details, sizeSetId: girls.id, sizeIds: LABELS.map(id), baseSizeId: id('6') }));

    value(await useCases.sizeSets.update(girls.id, { name: 'בנות חדש', sizeIds: [id('6'), id('14')], defaultBaseSizeId: id('14') }));

    expect(labelsOf(value(await useCases.modelSizes.list(model.id)))).toEqual([...LABELS]);
    expect(value(await useCases.models.get(model.id))).toMatchObject({ baseSizeId: id('6'), initialSizeSetName: 'בנות חדש' });
  });
});

describe('model sizes tab (BR-06, BR-07, D-20)', () => {
  const withModel = async () => {
    const ctx = await seed();
    const model = value(
      await ctx.useCases.models.create({ ...ctx.details, sizeSetId: ctx.girls.id, sizeIds: LABELS.map(ctx.id), baseSizeId: ctx.id('6') }),
    );
    const sizeOf = async (label: string) => {
      const found = value(await ctx.useCases.modelSizes.list(model.id)).find((s) => s.label === label);
      if (!found) throw new Error(`size ${label} not in model`);
      return found;
    };
    return { ...ctx, model, sizeOf };
  };

  it('adds 14 after 12 and keeps the order 1..n (AT-05)', async () => {
    const { useCases, id, model } = await withModel();

    const added = value(await useCases.modelSizes.add(model.id, id('14')));

    expect(added).toMatchObject({ label: '14', sortOrder: 9, source: 'manual', isActive: true });
    expect(labelsOf(value(await useCases.modelSizes.list(model.id)))).toEqual([...LABELS, '14']);
  });

  it('places a new size by the general order, between existing sizes (BR-06)', async () => {
    const { useCases, model } = await withModel();
    const nine = value(await useCases.sizes.create({ label: '9', sizeType: 'numeric', insertAt: 6 })); // after 8 in settings

    value(await useCases.modelSizes.add(model.id, nine.id));

    const sizes = value(await useCases.modelSizes.list(model.id));
    expect(labelsOf(sizes)).toEqual(['3', '4', '5', '6', '7', '8', '9', '10', '12']);
    expect(sizes.map((s) => s.sortOrder)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('rejects a size that is already active in the model, and an inactive size', async () => {
    const { useCases, id, model } = await withModel();
    value(await useCases.sizes.setActive(id('14'), false));

    expect(failure(await useCases.modelSizes.add(model.id, id('6'))).details).toEqual({ sizeId: 'duplicate' });
    expect(failure(await useCases.modelSizes.add(model.id, id('14'))).details).toEqual({ sizeId: 'inactive' });
  });

  it('deactivates and reactivates in place – a re-added size reuses its row (BR-06, BR-07)', async () => {
    const { useCases, id, model, sizeOf } = await withModel();
    const twelve = await sizeOf('12');

    value(await useCases.modelSizes.setActive(twelve.id, false));
    expect(value(await useCases.models.get(model.id))).toMatchObject({ lastSizeLabel: '10', activeSizeCount: 7 });

    const again = value(await useCases.modelSizes.add(model.id, id('12')));
    expect(again).toMatchObject({ id: twelve.id, isActive: true, sortOrder: 8 });
  });

  it('blocks deactivating or deleting the base size before it is replaced (D-20, AT-05)', async () => {
    const { useCases, model, sizeOf } = await withModel();
    const six = await sizeOf('6');

    expect(failure(await useCases.modelSizes.setActive(six.id, false))).toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { reason: 'base_size_locked' },
    });
    expect(failure(await useCases.modelSizes.delete(six.id)).details).toEqual({ reason: 'base_size_locked' });

    const eight = await sizeOf('8');
    expect(value(await useCases.modelSizes.setBase(eight.id)).baseSizeId).toBe(eight.sizeId);
    expect(value(await useCases.modelSizes.setActive(six.id, false)).isActive).toBe(false);
    expect(value(await useCases.models.get(model.id)).baseSizeLabel).toBe('8');
  });

  it('only an active size can become the base size (D-20)', async () => {
    const { useCases, sizeOf } = await withModel();
    const three = await sizeOf('3');
    value(await useCases.modelSizes.setActive(three.id, false));

    expect(failure(await useCases.modelSizes.setBase(three.id)).details).toEqual({ reason: 'base_size_inactive' });
  });

  it('moves a size and deletes one, keeping the order 1..n', async () => {
    const { useCases, model, sizeOf } = await withModel();

    value(await useCases.modelSizes.move((await sizeOf('12')).id, 'up'));
    expect(value(await useCases.modelSizes.delete((await sizeOf('3')).id))).toBe('deleted');

    const sizes = value(await useCases.modelSizes.list(model.id));
    expect(labelsOf(sizes)).toEqual(['4', '5', '6', '7', '8', '12', '10']);
    expect(sizes.map((s) => s.sortOrder)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('does not affect other models (BR-06)', async () => {
    const { useCases, id, details, model, girls } = await withModel();
    const other = value(
      await useCases.models.create({ ...details, name: 'אחר', sizeSetId: girls.id, sizeIds: LABELS.map(id), baseSizeId: id('6') }),
    );

    value(await useCases.modelSizes.add(model.id, id('14')));

    expect(labelsOf(value(await useCases.modelSizes.list(other.id)))).toEqual([...LABELS]);
  });

  it('adds sizes from a set to a model that has none, taking the default base size (stage 1 models)', async () => {
    const { useCases, uow, girls, details, clock } = await seed();
    // A model created in stage 1: no sizes, no base size.
    const now = clock.now();
    const legacyId = 'legacy-model';
    await uow.run(async (repos) =>
      repos.models.insert({
        id: legacyId as Uuid,
        clientId: details.clientId,
        seasonId: details.seasonId,
        name: 'ישן',
        modelNumber: null,
        status: 'draft',
        modelTypeId: details.modelTypeId,
        categoryId: null,
        sourceType: 'scratch',
        sourceMasterModelId: null,
        sourceModelId: null,
        initialSizeSetId: null,
        baseSizeId: null,
        notes: null,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      }),
    );

    const added = value(await useCases.modelSizes.addFromSet(legacyId, girls.id));

    expect(labelsOf(added)).toEqual([...LABELS]);
    expect(value(await useCases.models.get(legacyId))).toMatchObject({ baseSizeLabel: '6', initialSizeSetId: null });
  });
});
