import { describe, expect, it } from 'vitest';
import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import type { FieldErrors } from '../common/validation';
import { validateCorrection } from '../corrections/Correction';
import type { WorkingTableCell } from '../workingTable/WorkingTableCell';
import { buildSnapshot, type SnapshotParameter, type SnapshotSize } from './buildSnapshot';
import { nextVersionNumber, validateVersionInput } from './Version';

// BR-13 snapshot, D-14 numbering, D-27 completeness, D-04/D-05 marks – pure, no database.

const T = '2026-11-02T08:00:00.000Z' as IsoDateTime;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;

const parameters: SnapshotParameter[] = [
  { id: id(1), letter: 'A', name: 'אורך', sortOrder: 1 },
  { id: id(2), letter: 'B', name: 'רוחב', sortOrder: 2 },
];
const sizes: SnapshotSize[] = [
  { sizeId: id(11), modelSizeId: id(21), label: '6', sortOrder: 1 },
  { sizeId: id(12), modelSizeId: id(22), label: '8', sortOrder: 2 },
];

const cell = (parameter: number, modelSize: number, finalValue: number, extra: Partial<WorkingTableCell> = {}): WorkingTableCell => ({
  id: id(100 + parameter * 10 + modelSize),
  modelId: id(99),
  modelParameterId: id(parameter),
  modelSizeId: id(modelSize),
  computedValue: finalValue,
  finalValue,
  isManuallyEdited: false,
  correctionType: null,
  correctionNote: null,
  calculatedAt: T,
  createdAt: T,
  updatedAt: T,
  ...extra,
});

const full = () => [cell(1, 21, 68), cell(1, 22, 71), cell(2, 21, 40), cell(2, 22, 41.25, { isManuallyEdited: true })];

describe('buildSnapshot (BR-13)', () => {
  it('copies every parameter × active size with letter, name, order, size label, final value and mark', () => {
    const cells = full().map((c) => (c.modelParameterId === id(2) && c.modelSizeId === id(22) ? { ...c, correctionType: 'professional_change' as const, correctionNote: 'להרחיב' } : c));

    const result = buildSnapshot({ parameters, sizes, cells });

    if (!result.ok) throw new Error('expected a snapshot');
    expect(result.values).toHaveLength(4);
    expect(result.values[3]).toEqual({
      sourceModelParameterId: id(2),
      letter: 'B',
      parameterName: 'רוחב',
      parameterSortOrder: 2,
      sizeId: id(12),
      sizeLabel: '8',
      sizeSortOrder: 2,
      value: 41.25,
      correctionType: 'professional_change',
      correctionNote: 'להרחיב',
    });
    expect(result.values.map((v) => v.value)).toEqual([68, 71, 40, 41.25]);
  });

  it('D-27: a missing cell blocks the version and reports how many are missing', () => {
    expect(buildSnapshot({ parameters, sizes, cells: full().slice(0, 3) })).toEqual({ ok: false, reason: 'incomplete', missing: 1 });
  });

  it('a table never calculated, or without parameters or sizes, is "empty"', () => {
    expect(buildSnapshot({ parameters, sizes, cells: [] })).toMatchObject({ ok: false, reason: 'empty' });
    expect(buildSnapshot({ parameters: [], sizes, cells: full() })).toMatchObject({ ok: false, reason: 'empty' });
    expect(buildSnapshot({ parameters, sizes: [], cells: full() })).toMatchObject({ ok: false, reason: 'empty' });
  });

  it('D-19: hidden cells of a size that is not active are left out', () => {
    const hidden = cell(1, 23, 99);
    const result = buildSnapshot({ parameters, sizes, cells: [...full(), hidden] });
    expect(result.ok && result.values.some((v) => v.value === 99)).toBe(false);
  });
});

describe('version numbering and fields (D-14)', () => {
  it('first version is 1; then the highest + 1', () => {
    expect(nextVersionNumber(null)).toBe(1);
    expect(nextVersionNumber(1)).toBe(2);
    expect(nextVersionNumber(7)).toBe(8);
  });

  it('status is required and must be known; notes are trimmed', () => {
    const errors: FieldErrors = {};
    expect(validateVersionInput({ status: 'sent_for_sample', notes: '  סבב ראשון ' }, errors)).toEqual({ status: 'sent_for_sample', notes: 'סבב ראשון' });
    expect(errors).toEqual({});

    const missing: FieldErrors = {};
    validateVersionInput({ status: '' }, missing);
    expect(missing).toEqual({ status: 'required' });

    const unknown: FieldErrors = {};
    validateVersionInput({ status: 'shipped' }, unknown);
    expect(unknown).toEqual({ status: 'invalid_value' });
  });
});

describe('correction marks (D-04, BR-14, BR-15)', () => {
  it('type required; note optional and trimmed', () => {
    const errors: FieldErrors = {};
    expect(validateCorrection({ correctionType: 'factory_deviation', correctionNote: ' המפעל ייצר 70 ' }, errors)).toEqual({
      correctionType: 'factory_deviation',
      correctionNote: 'המפעל ייצר 70',
    });
    expect(errors).toEqual({});

    const missing: FieldErrors = {};
    validateCorrection({ correctionType: '' }, missing);
    expect(missing).toEqual({ correctionType: 'required' });

    const tooLong: FieldErrors = {};
    validateCorrection({ correctionType: 'professional_change', correctionNote: 'x'.repeat(1001) }, tooLong);
    expect(tooLong).toEqual({ correctionNote: 'too_long' });
  });
});
