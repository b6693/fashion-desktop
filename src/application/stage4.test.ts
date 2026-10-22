import { describe, expect, it } from 'vitest';
import { failure, setupUseCases, value } from './testing/setupUseCases';

// Stage 4 use cases against in-memory repositories: calculation, override rules, manual edits
// (BR-09–BR-12, D-19, D-26; AT-06 – AT-13).

const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'] as const;

const seed = async (labels: readonly string[] = LABELS, base = '6') => {
  const ctx = setupUseCases();
  const { useCases } = ctx;
  const sarafan = value(await useCases.modelTypes.create('סרפן'));
  const client = value(await useCases.clients.create({ name: 'לקוחה א' }));
  const winter = value(await useCases.seasons.create(client.id, { name: 'חורף 2027' }));
  const size: Record<string, string> = {};
  for (const label of [...LABELS, '14']) size[label] = value(await useCases.sizes.create({ label, sizeType: 'numeric' })).id;
  const id = (label: string) => size[label] ?? '';
  const model = value(
    await useCases.models.create({ clientId: client.id, seasonId: winter.id, name: 'סרפן', modelTypeId: sarafan.id, sizeIds: labels.map(id), baseSizeId: id(base) }),
  );
  const addParameter = async (letter: string, baseValue: number | null, fixedIncrement: number | null) => {
    const p = value(await useCases.parameters.create(model.id, { letter, name: `פרמטר ${letter}` }));
    value(await useCases.parameters.saveBaseValues(model.id, [{ parameterId: p.id, baseValue }]));
    value(await useCases.gradingRules.save(p.id, fixedIncrement === null ? { method: null } : { method: 'fixed', fixedIncrement }));
    return p;
  };
  return { ...ctx, id, model, addParameter };
};

/** Final values of one parameter row, in column order; '' for a missing cell. */
const row = async (useCases: ReturnType<typeof setupUseCases>['useCases'], modelId: string, parameterId: string, field: 'finalValue' | 'computedValue' = 'finalValue') => {
  const view = value(await useCases.workingTable.get(modelId));
  return view.sizes.map((s) => view.cells.find((c) => c.modelParameterId === parameterId && c.modelSizeId === s.modelSizeId)?.[field] ?? '');
};

const cellOf = async (useCases: ReturnType<typeof setupUseCases>['useCases'], modelId: string, parameterId: string, label: string) => {
  const view = value(await useCases.workingTable.get(modelId));
  const size = view.sizes.find((s) => s.label === label);
  const cell = view.cells.find((c) => c.modelParameterId === parameterId && c.modelSizeId === size?.modelSizeId);
  if (!cell) throw new Error(`no cell ${label}`);
  return cell;
};

describe('calculate the working table (BR-09, BR-10)', () => {
  it('fixed +3 from 6 = 68 → 59 … 80; computed = final, not manual (AT-06)', async () => {
    const { useCases, model, addParameter } = await seed();
    const a = await addParameter('A', 68, 3);

    const summary = value(await useCases.workingTable.calculate(model.id, 'calculate'));

    expect(summary).toMatchObject({ blocking: [], updated: 8, manualKept: 0, failed: [], warnings: [] });
    expect(await row(useCases, model.id, a.id)).toEqual([59, 62, 65, 68, 71, 74, 77, 80]);
    const view = value(await useCases.workingTable.get(model.id));
    expect(view.cells.every((c) => c.computedValue === c.finalValue && !c.isManuallyEdited)).toBe(true);
    expect(view).toMatchObject({ missingCells: 0, manualCount: 0, lastCalculatedAt: '2026-10-19T08:00:00.000Z' });
  });

  it('a parameter that cannot be calculated is reported; the others are saved (AT-06, AT-08)', async () => {
    const { useCases, model, addParameter } = await seed();
    const a = await addParameter('A', 68, null);
    const b = await addParameter('B', 40, 1);

    const summary = value(await useCases.workingTable.calculate(model.id, 'calculate'));

    expect(summary.failed).toEqual([{ id: a.id, letter: 'A', name: 'פרמטר A', items: [{ code: 'missing_method' }] }]);
    expect(await row(useCases, model.id, a.id)).toEqual(['', '', '', '', '', '', '', '']);
    expect(await row(useCases, model.id, b.id)).toEqual([37, 38, 39, 40, 41, 42, 43, 44]);
    expect(value(await useCases.workingTable.get(model.id)).missingCells).toBe(8);
  });

  it('range rules with a gap: calculated by the nearest range, warning in the summary (D-15, AT-07)', async () => {
    const { useCases, id, model, addParameter } = await seed();
    const a = await addParameter('A', 68, null);
    value(await useCases.gradingRules.save(a.id, { method: 'range', ranges: [{ fromSizeId: id('3'), toSizeId: id('8'), increment: 3 }] }));

    const summary = value(await useCases.workingTable.calculate(model.id, 'calculate'));

    expect(await row(useCases, model.id, a.id)).toEqual([59, 62, 65, 68, 71, 74, 77, 80]);
    expect(summary.warnings.map((w) => [w.letter, w.items.map((i) => i.code)])).toEqual([['A', ['range_gap']]]);
  });

  it('base size last: everything backward (AT-10)', async () => {
    const { useCases, model, addParameter } = await seed(LABELS, '12');
    const a = await addParameter('A', 80, 3);
    value(await useCases.workingTable.calculate(model.id, 'calculate'));
    expect(await row(useCases, model.id, a.id)).toEqual([59, 62, 65, 68, 71, 74, 77, 80]);
  });

  it('a failed parameter keeps its previous cells (BR-10)', async () => {
    const { useCases, model, addParameter } = await seed();
    const a = await addParameter('A', 68, 3);
    value(await useCases.workingTable.calculate(model.id, 'calculate'));
    value(await useCases.parameters.saveBaseValues(model.id, [{ parameterId: a.id, baseValue: null }]));

    const summary = value(await useCases.workingTable.calculate(model.id, 'calculate'));

    expect(summary.failed.map((f) => f.items)).toEqual([[{ code: 'missing_base_value' }]]);
    expect(await row(useCases, model.id, a.id)).toEqual([59, 62, 65, 68, 71, 74, 77, 80]);
  });

  it('without a base size nothing is calculated (BR-08d)', async () => {
    const { useCases, model, addParameter, uow } = await seed();
    await addParameter('A', 68, 3);
    uow.tables.models.set(model.id, { ...model, baseSizeId: null });

    const summary = value(await useCases.workingTable.calculate(model.id, 'calculate'));

    expect(summary.blocking).toEqual([{ code: 'no_base_size' }]);
    expect(uow.tables.workingTable.size).toBe(0);
  });
});

describe('manual edits and override rules (BR-10, BR-12; AT-11 – AT-13)', () => {
  const calculated = async () => {
    const ctx = await seed();
    const a = await ctx.addParameter('A', 68, 3);
    value(await ctx.useCases.workingTable.calculate(ctx.model.id, 'calculate'));
    return { ...ctx, a };
  };

  it('editing a cell changes the final value and marks it; computed stays (AT-11)', async () => {
    const { useCases, model, a } = await calculated();
    const eight = await cellOf(useCases, model.id, a.id, '8');

    const edited = value(await useCases.workingTable.editCell(eight.id, 75));

    expect(edited).toMatchObject({ computedValue: 74, finalValue: 75, isManuallyEdited: true });
    expect(value(await useCases.workingTable.get(model.id)).manualCount).toBe(1);
  });

  it('"calculate" keeps the manual value and updates the rest (AT-12)', async () => {
    const { useCases, model, a } = await calculated();
    value(await useCases.workingTable.editCell((await cellOf(useCases, model.id, a.id, '8')).id, 75));
    value(await useCases.gradingRules.save(a.id, { method: 'fixed', fixedIncrement: 4 }));

    const summary = value(await useCases.workingTable.calculate(model.id, 'calculate'));

    expect(summary).toMatchObject({ updated: 7, manualKept: 1, manualOverwritten: 0 });
    expect(await row(useCases, model.id, a.id)).toEqual([56, 60, 64, 68, 72, 75, 80, 84]);
    expect(await cellOf(useCases, model.id, a.id, '8')).toMatchObject({ computedValue: 76, finalValue: 75, isManuallyEdited: true });
  });

  it('"reset and calculate" overwrites manual values and clears the marks (AT-13, D-26)', async () => {
    const { useCases, model, a } = await calculated();
    value(await useCases.workingTable.editCell((await cellOf(useCases, model.id, a.id, '8')).id, 75));
    value(await useCases.gradingRules.save(a.id, { method: 'fixed', fixedIncrement: 4 }));

    const summary = value(await useCases.workingTable.calculate(model.id, 'reset'));

    expect(summary).toMatchObject({ updated: 8, manualKept: 0, manualOverwritten: 1 });
    expect(await cellOf(useCases, model.id, a.id, '8')).toMatchObject({ computedValue: 76, finalValue: 76, isManuallyEdited: false });
    expect(value(await useCases.workingTable.get(model.id)).manualCount).toBe(0);
  });

  it('reverting a cell restores the computed value', async () => {
    const { useCases, model, a } = await calculated();
    const eight = await cellOf(useCases, model.id, a.id, '8');
    value(await useCases.workingTable.editCell(eight.id, 75));

    expect(value(await useCases.workingTable.revertCell(eight.id))).toMatchObject({ finalValue: 74, isManuallyEdited: false });
  });

  it('a manual value must be a number and not negative', async () => {
    const { useCases, model, a } = await calculated();
    const eight = await cellOf(useCases, model.id, a.id, '8');
    expect(failure(await useCases.workingTable.editCell(eight.id, -1)).details).toEqual({ finalValue: 'negative' });
  });

  it('"recalculate parameter" uses the same rules for one parameter only', async () => {
    const { useCases, model, a, addParameter } = await calculated();
    const b = await addParameter('B', 40, 1);
    value(await useCases.gradingRules.save(a.id, { method: 'fixed', fixedIncrement: 4 }));

    const summary = value(await useCases.workingTable.calculateParameter(a.id));

    expect(summary.updated).toBe(8);
    expect(await row(useCases, model.id, a.id)).toEqual([56, 60, 64, 68, 72, 76, 80, 84]);
    expect(await row(useCases, model.id, b.id)).toEqual(['', '', '', '', '', '', '', '']);
  });
});

describe('sizes and parameters change after calculation (BR-06, D-19)', () => {
  it('a new size is missing until the next calculation, then gets a cell (AT-05)', async () => {
    const { useCases, id, model, addParameter } = await seed();
    const a = await addParameter('A', 68, 3);
    value(await useCases.workingTable.calculate(model.id, 'calculate'));
    value(await useCases.modelSizes.add(model.id, id('14')));

    expect(value(await useCases.workingTable.get(model.id)).missingCells).toBe(1);
    value(await useCases.workingTable.calculate(model.id, 'calculate'));
    expect(await row(useCases, model.id, a.id)).toEqual([59, 62, 65, 68, 71, 74, 77, 80, 83]);
  });

  it('a deactivated size hides its cells and keeps them, including a manual value (D-19)', async () => {
    const { useCases, model, addParameter } = await seed();
    const a = await addParameter('A', 68, 3);
    value(await useCases.workingTable.calculate(model.id, 'calculate'));
    value(await useCases.workingTable.editCell((await cellOf(useCases, model.id, a.id, '12')).id, 81));
    const twelve = value(await useCases.modelSizes.list(model.id)).find((s) => s.label === '12');

    value(await useCases.modelSizes.setActive(twelve?.id ?? '', false));
    value(await useCases.workingTable.calculate(model.id, 'calculate'));
    expect(value(await useCases.workingTable.get(model.id)).sizes.map((s) => s.label)).not.toContain('12');

    value(await useCases.modelSizes.setActive(twelve?.id ?? '', true));
    expect(await cellOf(useCases, model.id, a.id, '12')).toMatchObject({ finalValue: 81, isManuallyEdited: true });
  });

  it('deleting a parameter deletes its cells', async () => {
    const { useCases, model, addParameter, uow } = await seed();
    const a = await addParameter('A', 68, 3);
    value(await useCases.workingTable.calculate(model.id, 'calculate'));

    value(await useCases.parameters.delete(a.id));

    expect(uow.tables.workingTable.size).toBe(0);
  });
});
