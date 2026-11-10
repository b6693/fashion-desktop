import { describe, expect, it } from 'vitest';
import { copyStructure, countRules, type StructureParameter } from '../models/copyStructure';
import { isUsableMaster, nextMasterVersion, parametersWithoutMethod, validateMasterDetails, validateSaveAsMaster } from './MasterModel';

// Pure rules of stage 6: copying the grading structure (BR-02 – BR-05) and master validation (D-14, D-17, D-30).

const rule = (from: string, to: string, increment: number, sortOrder: number, notes: string | null = null) => ({
  fromSizeId: from,
  toSizeId: to,
  increment,
  sortOrder,
  notes,
});

const source: StructureParameter[] = [
  {
    id: 'p-b',
    letter: 'B',
    name: 'רוחב',
    dictionaryId: 'd-1',
    sortOrder: 5,
    baseValue: 31,
    gradingMethod: 'range',
    fixedIncrement: null,
    notes: 'הערה',
    ranges: [rule('s8', 's12', 2, 2), rule('s3', 's8', 1, 1, 'קטנות')],
    manual: [],
  },
  {
    id: 'p-a',
    letter: 'A',
    name: 'אורך',
    dictionaryId: null,
    sortOrder: 2,
    baseValue: 68,
    gradingMethod: 'fixed',
    fixedIncrement: 3,
    notes: null,
    ranges: [],
    manual: [rule('s3', 's4', 0.5, 1)],
  },
];

describe('copyStructure', () => {
  it('copies every value with new ids, keeps the source id and renumbers the order 1..n', () => {
    let n = 0;
    const copied = copyStructure(source, () => `new-${(n += 1)}`);

    expect(copied.map((p) => [p.id, p.sourceId, p.letter, p.sortOrder])).toEqual([
      ['new-1', 'p-a', 'A', 1],
      ['new-3', 'p-b', 'B', 2],
    ]);
    expect(copied[0]).toMatchObject({ name: 'אורך', baseValue: 68, gradingMethod: 'fixed', fixedIncrement: 3, dictionaryId: null });
    expect(copied[0]?.manual).toEqual([{ ...rule('s3', 's4', 0.5, 1), id: 'new-2' }]);
    expect(copied[1]).toMatchObject({ name: 'רוחב', baseValue: 31, gradingMethod: 'range', dictionaryId: 'd-1', notes: 'הערה' });
    expect(copied[1]?.ranges.map((r) => [r.id, r.fromSizeId, r.toSizeId, r.increment, r.notes])).toEqual([
      ['new-4', 's3', 's8', 1, 'קטנות'],
      ['new-5', 's8', 's12', 2, null],
    ]);
  });

  it('does not touch the source and counts rules', () => {
    const before = structuredClone(source);
    copyStructure(source, () => 'x');
    expect(source).toEqual(before);
    expect(countRules(source)).toBe(3);
    expect(copyStructure([], () => 'x')).toEqual([]);
  });
});

describe('master validation', () => {
  it('details: name required, status defaults to active, notes limited', () => {
    expect(validateMasterDetails({ name: ' סרפן ' })).toEqual({ fields: { name: 'סרפן', status: 'active', notes: null }, errors: {} });
    expect(validateMasterDetails({ name: '', status: 'other' as never, notes: 'x'.repeat(5001) }).errors).toEqual({
      name: 'required',
      status: 'invalid_value',
      notes: 'too_long',
    });
  });

  it('save as master: type required; without a set, a new set name is required', () => {
    expect(validateSaveAsMaster({ modelId: 'm', name: 'א', modelTypeId: '', sizeSetId: null }).errors).toEqual({
      modelTypeId: 'required',
      newSizeSetName: 'required',
    });
    expect(validateSaveAsMaster({ modelId: 'm', name: 'א', modelTypeId: 't', sizeSetId: 'set', newSizeSetName: 'ignored' }).fields).toMatchObject({
      sizeSetId: 'set',
      newSizeSetName: null,
      familyId: null,
    });
  });

  it('D-14 numbering, D-30 usable status and [BP §11] missing methods', () => {
    expect(nextMasterVersion(null)).toBe(1);
    expect(nextMasterVersion(2)).toBe(3);
    expect(isUsableMaster({ status: 'active' })).toBe(true);
    expect(isUsableMaster({ status: 'draft' })).toBe(false);
    expect(isUsableMaster({ status: 'archived' })).toBe(false);
    expect(parametersWithoutMethod([{ letter: 'A', gradingMethod: 'fixed' }, { letter: 'B', gradingMethod: null }])).toEqual(['B']);
  });
});
