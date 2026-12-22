import { describe, expect, it } from 'vitest';
import type { Repositories } from '../ports/UnitOfWork';
import { InMemoryUnitOfWork } from './testing/fakes';
import { failure, setupUseCases, value } from './testing/setupUseCases';

// The base size table saved as one (docs/02-ui-spec.md §8.5, 2026-12-22): letters, values, parameters added
// with "+" and removed with "✕" – one transaction (BR-19, [BP §38.10]).

const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'] as const;

/** Fails the insert of a new parameter when `failing` is set – nothing of the save may stay behind. */
class FailingInsert extends InMemoryUnitOfWork {
  failing = false;
  override run<T>(work: (repos: Repositories) => Promise<T>): Promise<T> {
    return super.run((repos) => {
      if (!this.failing) return work(repos);
      const parameters = new Proxy(repos.parameters, {
        get: (target, prop, receiver) => (prop === 'insert' ? () => Promise.reject(new Error('disk full')) : (Reflect.get(target, prop, receiver) as unknown)),
      });
      return work({ ...repos, parameters });
    });
  }
}

const seed = async (uow?: InMemoryUnitOfWork) => {
  const ctx = setupUseCases(uow);
  const { useCases } = ctx;
  const type = value(await useCases.modelTypes.create('סרפן'));
  const client = value(await useCases.clients.create({ name: 'לקוחה א' }));
  const season = value(await useCases.seasons.create(client.id, { name: 'חורף 2027' }));
  const size: Record<string, string> = {};
  for (const label of LABELS) size[label] = value(await useCases.sizes.create({ label, sizeType: 'numeric' })).id;
  const id = (label: string) => size[label] ?? '';
  const model = value(
    await useCases.models.create({ clientId: client.id, seasonId: season.id, name: 'סרפן בנות', modelTypeId: type.id, sizeIds: LABELS.map(id), baseSizeId: id('6') }),
  );
  const a = value(await useCases.parameters.create(model.id, { letter: 'A', name: 'רוחב חזה' }));
  const b = value(await useCases.parameters.create(model.id, { letter: 'B', name: 'אורך' }));
  const c = value(await useCases.parameters.create(model.id, { letter: 'C', name: 'שרוול' }));
  return { ...ctx, id, model, a, b, c };
};

const lettersAndValues = async (ctx: Awaited<ReturnType<typeof seed>>) =>
  value(await ctx.useCases.parameters.list(ctx.model.id)).map((p) => [p.letter, p.name, p.baseValue, p.sortOrder]);

describe('base size table – letters, values, add and remove together', () => {
  it('changes letters and values, adds new parameters at the end and removes others with their rules', async () => {
    const ctx = await seed();
    const { useCases, model, a, b, c, id, uow } = ctx;
    value(await useCases.gradingRules.save(b.id, { method: 'range', ranges: [{ fromSizeId: id('3'), toSizeId: id('8'), increment: 3 }] }));

    const result = value(
      await useCases.parameters.saveBaseTable(model.id, {
        rows: [
          { parameterId: a.id, letter: ' A1 ', baseValue: 68.25 },
          { parameterId: c.id, letter: 'C', baseValue: null },
        ],
        added: [{ letter: 'D', name: 'רוחב מותן', baseValue: 30 }],
        removed: [b.id],
      }),
    );

    expect(result.deactivated).toBe(0);
    expect(result.parameters.map((p) => p.letter)).toEqual(['A1', 'C', 'D']);
    expect(await lettersAndValues(ctx)).toEqual([
      ['A1', 'רוחב חזה', 68.25, 1],
      ['C', 'שרוול', null, 2],
      ['D', 'רוחב מותן', 30, 3],
    ]);
    expect(result.parameters[2]).toMatchObject({ source: 'manual', gradingMethod: null, dictionaryId: null });
    expect(uow.tables.rangeRules.size).toBe(0);
  });

  it('links a new name to the library only while it is the library name (BR-19)', async () => {
    const ctx = await seed();
    const entry = value(await ctx.useCases.parameterDictionary.create({ name: 'אורך שרוול' }));

    const result = value(
      await ctx.useCases.parameters.saveBaseTable(ctx.model.id, {
        rows: [],
        added: [
          { letter: 'D', name: 'אורך שרוול', dictionaryId: entry.id, baseValue: null },
          { letter: 'E', name: 'אורך שרוול קצר', dictionaryId: entry.id, baseValue: null },
        ],
        removed: [],
      }),
    );

    expect(result.parameters.slice(3).map((p) => p.dictionaryId)).toEqual([entry.id, null]);
  });

  it('reports field errors per row and saves nothing', async () => {
    const ctx = await seed();
    const { useCases, model, a, b } = ctx;
    const before = await lettersAndValues(ctx);

    const error = failure(
      await useCases.parameters.saveBaseTable(model.id, {
        rows: [
          { parameterId: a.id, letter: '', baseValue: 10 },
          { parameterId: b.id, letter: 'B', baseValue: -1 },
        ],
        added: [{ letter: 'ABCDEF', name: ' ', baseValue: -2 }],
        removed: ['00000000-0000-4000-8000-000000000999'],
      }),
    );

    expect(error.details).toEqual({
      [`letters.${a.id}`]: 'required',
      [`baseValues.${b.id}`]: 'negative',
      'added.0.letter': 'too_long',
      'added.0.name': 'required',
      'added.0.baseValue': 'negative',
      'removed.00000000-0000-4000-8000-000000000999': 'not_found',
    });
    expect(await lettersAndValues(ctx)).toEqual(before);
  });

  it('a new or changed letter that already exists needs confirmation [BP §38.10]; twins confirmed before do not ask again', async () => {
    const ctx = await seed();
    const { useCases, model, a, b } = ctx;

    const changed = failure(await useCases.parameters.saveBaseTable(model.id, { rows: [{ parameterId: b.id, letter: 'a', baseValue: null }], added: [], removed: [] }));
    expect(changed.details).toEqual({ reason: 'duplicate_letter', letter: 'A', parameterName: 'רוחב חזה' });
    const added = failure(await useCases.parameters.saveBaseTable(model.id, { rows: [], added: [{ letter: 'C', name: 'חדש', baseValue: null }], removed: [] }));
    expect(added.details).toMatchObject({ reason: 'duplicate_letter', letter: 'C' });

    value(await useCases.parameters.saveBaseTable(model.id, { rows: [{ parameterId: b.id, letter: 'a', baseValue: null }], added: [], removed: [] }, { confirmDuplicateLetter: true }));
    // A and a are twins now: saving values with the same letters does not ask again.
    value(
      await useCases.parameters.saveBaseTable(model.id, {
        rows: [
          { parameterId: a.id, letter: 'A', baseValue: 60 },
          { parameterId: b.id, letter: 'a', baseValue: 40 },
        ],
        added: [],
        removed: [],
      }),
    );
    expect((await lettersAndValues(ctx)).map(([letter, , baseValue]) => [letter, baseValue])).toEqual([
      ['A', 60],
      ['a', 40],
      ['C', null],
    ]);
  });

  it('swapping two letters inside the table is not a duplicate', async () => {
    const ctx = await seed();
    value(
      await ctx.useCases.parameters.saveBaseTable(ctx.model.id, {
        rows: [
          { parameterId: ctx.a.id, letter: 'C', baseValue: null },
          { parameterId: ctx.c.id, letter: 'A', baseValue: null },
        ],
        added: [],
        removed: [],
      }),
    );
    expect((await lettersAndValues(ctx)).map(([letter, name]) => [letter, name])).toEqual([
      ['C', 'רוחב חזה'],
      ['B', 'אורך'],
      ['A', 'שרוול'],
    ]);
  });

  it('a removed parameter frees its letter for a new one', async () => {
    const ctx = await seed();
    const result = value(
      await ctx.useCases.parameters.saveBaseTable(ctx.model.id, { rows: [], added: [{ letter: 'B', name: 'אורך חדש', baseValue: null }], removed: [ctx.b.id] }),
    );
    expect(result.parameters.map((p) => [p.letter, p.name])).toEqual([
      ['A', 'רוחב חזה'],
      ['C', 'שרוול'],
      ['B', 'אורך חדש'],
    ]);
  });

  it('a removed parameter that a version uses is removed softly and the version keeps it (BR-19)', async () => {
    const ctx = await seed();
    const { useCases, model, a, b, c } = ctx;
    value(await useCases.parameters.saveBaseValues(model.id, [a, b, c].map((p) => ({ parameterId: p.id, baseValue: 50 }))));
    for (const p of [a, b, c]) value(await useCases.gradingRules.save(p.id, { method: 'fixed', fixedIncrement: 1 }));
    value(await useCases.workingTable.calculate(model.id, 'calculate'));
    const version = value(await useCases.versions.create(model.id, { status: 'draft' }));

    const result = value(await useCases.parameters.saveBaseTable(model.id, { rows: [], added: [], removed: [b.id] }));

    expect(result.deactivated).toBe(1);
    expect(result.parameters.map((p) => p.letter)).toEqual(['A', 'C']);
    expect(value(await useCases.versions.get(version.id)).parameters.map((p) => p.letter)).toEqual(['A', 'B', 'C']);
  });

  it('a failure in the middle leaves nothing behind – no removal, no letter or value change (one transaction)', async () => {
    const uow = new FailingInsert();
    const ctx = await seed(uow);
    const before = await lettersAndValues(ctx);

    uow.failing = true;
    const error = failure(
      await ctx.useCases.parameters.saveBaseTable(ctx.model.id, {
        rows: [{ parameterId: ctx.a.id, letter: 'Z', baseValue: 70 }],
        added: [{ letter: 'D', name: 'חדש', baseValue: 1 }],
        removed: [ctx.b.id],
      }),
    );
    uow.failing = false;

    expect(error.code).toBe('INTERNAL');
    expect(await lettersAndValues(ctx)).toEqual(before);
  });
});
