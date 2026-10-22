import { describe, expect, it } from 'vitest';
import { failure, setupUseCases, value } from './testing/setupUseCases';

// Stage 3 use cases against in-memory repositories: parameter library, parameters, base values,
// grading rules and the integrity check (BR-08, BR-08d, BR-19, D-15, D-16).

const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'] as const;

const seed = async () => {
  const ctx = setupUseCases();
  const { useCases } = ctx;
  const sarafan = value(await useCases.modelTypes.create('סרפן'));
  const client = value(await useCases.clients.create({ name: 'לקוחה א' }));
  const winter = value(await useCases.seasons.create(client.id, { name: 'חורף 2027' }));
  const size: Record<string, string> = {};
  for (const label of ['2', ...LABELS, '14', '18']) size[label] = value(await useCases.sizes.create({ label, sizeType: 'numeric' })).id;
  const id = (label: string) => size[label] ?? '';
  const model = value(
    await useCases.models.create({
      clientId: client.id,
      seasonId: winter.id,
      name: 'סרפן בנות',
      modelTypeId: sarafan.id,
      sizeIds: LABELS.map(id),
      baseSizeId: id('6'),
    }),
  );
  return { ...ctx, id, model };
};

const withParameter = async () => {
  const ctx = await seed();
  const a = value(await ctx.useCases.parameters.create(ctx.model.id, { letter: 'A', name: 'רוחב חזה' }));
  return { ...ctx, a };
};

describe('parameter library (Settings)', () => {
  it('creates entries in cm, rejects a duplicate name ignoring case, lists active ones by default', async () => {
    const { useCases } = setupUseCases();
    const chest = value(await useCases.parameterDictionary.create({ name: 'Chest', category: 'רוחב' }));
    const length = value(await useCases.parameterDictionary.create({ name: 'אורך', description: 'מהכתף' }));
    value(await useCases.parameterDictionary.setActive(length.id, false));

    expect(chest).toMatchObject({ unit: 'cm', category: 'רוחב', isActive: true });
    expect(failure(await useCases.parameterDictionary.create({ name: ' chest ' })).details).toEqual({ name: 'duplicate' });
    expect(value(await useCases.parameterDictionary.list()).map((e) => e.name)).toEqual(['Chest']);
    expect(value(await useCases.parameterDictionary.list({ includeInactive: true }))).toHaveLength(2);
  });

  it('deletes an unused entry; an entry used by a parameter is deactivated (BR-18)', async () => {
    const { useCases, model } = await seed();
    const used = value(await useCases.parameterDictionary.create({ name: 'רוחב חזה' }));
    const unused = value(await useCases.parameterDictionary.create({ name: 'אורך שרוול' }));
    value(await useCases.parameters.create(model.id, { letter: 'A', name: 'רוחב חזה', dictionaryId: used.id }));

    expect(value(await useCases.parameterDictionary.delete(unused.id))).toBe('deleted');
    expect(value(await useCases.parameterDictionary.delete(used.id))).toBe('deactivated');
  });

  it('renaming an entry does not rename parameters – the name was copied', async () => {
    const { useCases, model } = await seed();
    const entry = value(await useCases.parameterDictionary.create({ name: 'רוחב חזה' }));
    value(await useCases.parameters.create(model.id, { letter: 'A', name: 'רוחב חזה', dictionaryId: entry.id }));

    value(await useCases.parameterDictionary.update(entry.id, { name: 'רוחב בית חזה' }));

    expect(value(await useCases.parameters.list(model.id))).toMatchObject([{ name: 'רוחב חזה', dictionaryId: entry.id }]);
  });
});

describe('parameters (BR-19, docs/02 §8.4)', () => {
  it('adds parameters in order with source "manual" and no base value or method yet', async () => {
    const { useCases, model } = await seed();
    value(await useCases.parameters.create(model.id, { letter: 'A', name: 'רוחב חזה' }));
    value(await useCases.parameters.create(model.id, { letter: 'B', name: 'אורך', notes: 'מהכתף' }));

    expect(value(await useCases.parameters.list(model.id)).map((p) => [p.letter, p.sortOrder, p.source, p.baseValue, p.gradingMethod])).toEqual([
      ['A', 1, 'manual', null, null],
      ['B', 2, 'manual', null, null],
    ]);
  });

  it('requires letter (up to 5 characters) and name', async () => {
    const { useCases, model } = await seed();
    expect(failure(await useCases.parameters.create(model.id, { letter: '', name: '' })).details).toEqual({ letter: 'required', name: 'required' });
    expect(failure(await useCases.parameters.create(model.id, { letter: 'ABCDEF', name: 'x' })).details).toEqual({ letter: 'too_long' });
  });

  it('a duplicate letter (ignoring case) needs explicit confirmation [BP §38.10]', async () => {
    const { useCases, model, a } = await withParameter();
    // Saving a parameter under its own letter is not a duplicate.
    expect(value(await useCases.parameters.update(a.id, { letter: 'A', name: 'רוחב' })).name).toBe('רוחב');

    expect(failure(await useCases.parameters.create(model.id, { letter: 'a', name: 'אורך' }))).toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { reason: 'duplicate_letter', letter: 'A', parameterName: 'רוחב' },
    });
    const b = value(await useCases.parameters.create(model.id, { letter: 'a', name: 'אורך' }, { confirmDuplicateLetter: true }));
    expect(b.letter).toBe('a');
    // Now A has a twin: editing A again asks for confirmation too.
    expect(failure(await useCases.parameters.update(a.id, { letter: 'A', name: 'רוחב' })).details).toMatchObject({ reason: 'duplicate_letter' });
  });

  it('keeps the library link only while the name is the library name', async () => {
    const { useCases, model } = await seed();
    const entry = value(await useCases.parameterDictionary.create({ name: 'רוחב חזה' }));

    const linked = value(await useCases.parameters.create(model.id, { letter: 'A', name: 'רוחב חזה', dictionaryId: entry.id }));
    const edited = value(await useCases.parameters.update(linked.id, { letter: 'A', name: 'רוחב חזה עליון', dictionaryId: entry.id }));

    expect(linked.dictionaryId).toBe(entry.id);
    expect(edited.dictionaryId).toBeNull();
  });

  it('moves and deletes, keeping the order 1..n; deleting removes its rules', async () => {
    const { useCases, id, model, a, uow } = await withParameter();
    value(await useCases.parameters.create(model.id, { letter: 'B', name: 'אורך' }));
    const c = value(await useCases.parameters.create(model.id, { letter: 'C', name: 'שרוול' }));
    value(await useCases.gradingRules.save(a.id, { method: 'range', ranges: [{ fromSizeId: id('3'), toSizeId: id('8'), increment: 3 }] }));

    value(await useCases.parameters.move(c.id, 'up'));
    expect(value(await useCases.parameters.delete(a.id))).toBe('deleted');

    expect(value(await useCases.parameters.list(model.id)).map((p) => [p.letter, p.sortOrder])).toEqual([
      ['C', 1],
      ['B', 2],
    ]);
    expect(uow.tables.rangeRules.size).toBe(0);
  });
});

describe('base values (docs/02 §8.5, D-16)', () => {
  it('saves several values together at full precision; empty clears; negative is rejected', async () => {
    const { useCases, model, a } = await withParameter();
    const b = value(await useCases.parameters.create(model.id, { letter: 'B', name: 'אורך' }));

    value(await useCases.parameters.saveBaseValues(model.id, [
      { parameterId: a.id, baseValue: 68.99 },
      { parameterId: b.id, baseValue: 40 },
    ]));
    expect(value(await useCases.parameters.list(model.id)).map((p) => p.baseValue)).toEqual([68.99, 40]);

    value(await useCases.parameters.saveBaseValues(model.id, [{ parameterId: b.id, baseValue: null }]));
    expect(failure(await useCases.parameters.saveBaseValues(model.id, [{ parameterId: a.id, baseValue: -1 }])).details).toEqual({
      [`baseValues.${a.id}`]: 'negative',
    });
    expect(value(await useCases.parameters.list(model.id)).map((p) => p.baseValue)).toEqual([68.99, null]);
  });
});

describe('grading rules (BR-08, D-15; docs/02 §8.6)', () => {
  it('fixed: saves the method and increment; zero and negative are allowed', async () => {
    const { useCases, a } = await withParameter();

    const saved = value(await useCases.gradingRules.save(a.id, { method: 'fixed', fixedIncrement: -0.5 }));

    expect(saved.parameter).toMatchObject({ gradingMethod: 'fixed', fixedIncrement: -0.5 });
    expect(saved.issues).toEqual([{ code: 'missing_base_value' }]);
    expect(failure(await useCases.gradingRules.save(a.id, { method: 'fixed' })).details).toEqual({ fixedIncrement: 'required' });
  });

  it('range: bounds outside the model are fine; overlaps and gaps are saved with warnings (D-15)', async () => {
    const { useCases, id, a } = await withParameter();

    const outside = value(await useCases.gradingRules.save(a.id, {
      method: 'range',
      ranges: [
        { fromSizeId: id('2'), toSizeId: id('8'), increment: 3 },
        { fromSizeId: id('8'), toSizeId: id('18'), increment: 2 },
      ],
    }));
    expect(outside.warnings).toEqual([]);

    const overlapping = value(await useCases.gradingRules.save(a.id, {
      method: 'range',
      ranges: [
        { fromSizeId: id('3'), toSizeId: id('8'), increment: 3 },
        { fromSizeId: id('6'), toSizeId: id('12'), increment: 2 },
      ],
    }));
    expect(overlapping.ranges).toHaveLength(2);
    expect(overlapping.warnings.map((w) => w.code)).toEqual(['range_overlap']);

    const gap = value(await useCases.gradingRules.save(a.id, { method: 'range', ranges: [{ fromSizeId: id('3'), toSizeId: id('8'), increment: 3 }] }));
    expect(gap.warnings).toEqual([{ code: 'range_gap', transitions: [{ from: '8', to: '10' }, { from: '10', to: '12' }], range: { from: '3', to: '8' } }]);
  });

  it('range: "from" must come before "to" in the general order', async () => {
    const { useCases, id, a } = await withParameter();
    expect(failure(await useCases.gradingRules.save(a.id, { method: 'range', ranges: [{ fromSizeId: id('8'), toSizeId: id('3'), increment: 3 }] })).details).toEqual({
      'ranges.0.toSizeId': 'range_order',
    });
  });

  it('manual: every transition of the model needs an increment', async () => {
    const { useCases, id, a } = await withParameter();
    const transitions = LABELS.slice(1).map((to, i) => ({ fromSizeId: id(LABELS[i] ?? ''), toSizeId: id(to), increment: 2 }));

    expect(failure(await useCases.gradingRules.save(a.id, { method: 'manual', manual: transitions.slice(1) })).details).toEqual({ manual: 'required' });
    const saved = value(await useCases.gradingRules.save(a.id, { method: 'manual', manual: transitions }));
    expect(saved.manual).toHaveLength(7);
    expect(saved.issues).toEqual([{ code: 'missing_base_value' }]);
  });

  it('switching method keeps only the new method\'s rules', async () => {
    const { useCases, id, a, uow } = await withParameter();
    value(await useCases.gradingRules.save(a.id, { method: 'range', ranges: [{ fromSizeId: id('3'), toSizeId: id('12'), increment: 3 }] }));

    value(await useCases.gradingRules.save(a.id, { method: 'fixed', fixedIncrement: 3 }));

    expect(uow.tables.rangeRules.size).toBe(0);
    expect(value(await useCases.gradingRules.overview(a.modelId)).parameters[0]?.parameter).toMatchObject({ gradingMethod: 'fixed', fixedIncrement: 3 });
  });

  it('after deactivating a size, a manual rule of the old transition is kept but ignored, and the new transition is missing (D-19)', async () => {
    const { useCases, id, a, model } = await withParameter();
    const transitions = LABELS.slice(1).map((to, i) => ({ fromSizeId: id(LABELS[i] ?? ''), toSizeId: id(to), increment: 2 }));
    value(await useCases.gradingRules.save(a.id, { method: 'manual', manual: transitions }));
    const eight = value(await useCases.modelSizes.list(model.id)).find((s) => s.label === '8');
    value(await useCases.modelSizes.setActive(eight?.id ?? '', false));

    const grading = value(await useCases.gradingRules.overview(model.id)).parameters[0];

    expect(grading?.issues).toContainEqual({ code: 'missing_manual_transition', transition: { from: '7', to: '10' } });
    expect(grading?.warnings).toEqual([
      { code: 'manual_unused_rule', transition: { from: '7', to: '8' } },
      { code: 'manual_unused_rule', transition: { from: '8', to: '10' } },
    ]);
  });

  it('the overview lists transitions of the active sizes and every size for range bounds', async () => {
    const { useCases, model } = await withParameter();
    const overview = value(await useCases.gradingRules.overview(model.id));

    expect(overview.transitions.map((t) => `${t.from.label}→${t.to.label}`)).toEqual(['3→4', '4→5', '5→6', '6→7', '7→8', '8→10', '10→12']);
    expect(overview.sizes.map((s) => s.label)).toEqual(['2', ...LABELS, '14', '18']);
  });

  it('a size used as a range bound counts as used and is deactivated instead of deleted', async () => {
    const { useCases, id, a } = await withParameter();
    value(await useCases.gradingRules.save(a.id, { method: 'range', ranges: [{ fromSizeId: id('2'), toSizeId: id('18'), increment: 3 }] }));

    expect(value(await useCases.sizes.delete(id('18')))).toBe('deactivated');
    expect(value(await useCases.sizes.delete(id('14')))).toBe('deleted');
  });
});

describe('integrity check (BR-08d)', () => {
  it('lists what is missing per parameter and becomes ready when complete', async () => {
    const { useCases, model, a } = await withParameter();
    const b = value(await useCases.parameters.create(model.id, { letter: 'B', name: 'אורך' }));

    const before = value(await useCases.parameters.checkIntegrity(model.id));
    expect(before.ready).toBe(false);
    expect(before.parameters.map((p) => [p.letter, p.issues.map((i) => i.code)])).toEqual([
      ['A', ['missing_base_value', 'missing_method']],
      ['B', ['missing_base_value', 'missing_method']],
    ]);

    value(await useCases.parameters.saveBaseValues(model.id, [
      { parameterId: a.id, baseValue: 68 },
      { parameterId: b.id, baseValue: 40 },
    ]));
    value(await useCases.gradingRules.save(a.id, { method: 'fixed', fixedIncrement: 3 }));
    value(await useCases.gradingRules.save(b.id, { method: 'fixed', fixedIncrement: 1 }));

    expect(value(await useCases.parameters.checkIntegrity(model.id))).toMatchObject({ blocking: [], ready: true });
  });

  it('a model without parameters is blocked (check 4)', async () => {
    const { useCases, model } = await seed();
    expect(value(await useCases.parameters.checkIntegrity(model.id)).blocking).toEqual([{ code: 'no_parameters' }]);
  });
});
