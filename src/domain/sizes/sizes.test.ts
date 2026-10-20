import { describe, expect, it } from 'vitest';
import { insertionIndex, moveItem, validateModelSizes } from './ModelSize';
import { sameSize, validateSizeInput } from './Size';
import { validateSizeSetInput } from './SizeSet';

// Pure size rules – no database (D-20, BR-06).

describe('validateSizeInput', () => {
  it('trims the label, defaults the type to "other" and rejects unknown types', () => {
    expect(validateSizeInput({ label: ' 10 ' })).toEqual({ fields: { label: '10', sizeType: 'other' }, errors: {} });
    expect(validateSizeInput({ label: '', sizeType: 'weird' as never }).errors).toEqual({ label: 'required', sizeType: 'invalid_value' });
    expect(validateSizeInput({ label: 'x'.repeat(21) }).errors).toEqual({ label: 'too_long' });
  });

  it('compares like the database: same type, label ignoring case and spaces', () => {
    expect(sameSize({ label: 'XS', sizeType: 'letter' }, { label: ' xs', sizeType: 'letter' })).toBe(true);
    expect(sameSize({ label: 'XS', sizeType: 'letter' }, { label: 'XS', sizeType: 'other' })).toBe(false);
  });
});

describe('validateSizeSetInput', () => {
  it('requires a name and at least one size, without repeats', () => {
    expect(validateSizeSetInput({ name: ' ', sizeIds: [] }).errors).toEqual({ name: 'required', sizeIds: 'required' });
    expect(validateSizeSetInput({ name: 'x', sizeIds: ['a', 'a'] }).errors).toEqual({ sizeIds: 'duplicate' });
  });

  it('accepts no default base size, but a given one must be in the set', () => {
    expect(validateSizeSetInput({ name: 'x', sizeIds: ['a', 'b'], defaultBaseSizeId: '' }).fields.defaultBaseSizeId).toBeNull();
    expect(validateSizeSetInput({ name: 'x', sizeIds: ['a', 'b'], defaultBaseSizeId: 'b' }).errors).toEqual({});
    expect(validateSizeSetInput({ name: 'x', sizeIds: ['a'], defaultBaseSizeId: 'c' }).errors).toEqual({ defaultBaseSizeId: 'base_not_in_sizes' });
  });
});

describe('validateModelSizes (D-20)', () => {
  it('requires sizes and a base size that is one of them', () => {
    expect(validateModelSizes({ sizeIds: [], baseSizeId: '' }).errors).toEqual({ sizeIds: 'required', baseSizeId: 'required' });
    expect(validateModelSizes({ sizeIds: ['a'], baseSizeId: 'b' }).errors).toEqual({ baseSizeId: 'base_not_in_sizes' });
    expect(validateModelSizes({ sizeIds: ['a', 'b'], baseSizeId: 'b', sizeSetId: ' ' })).toEqual({
      fields: { sizeIds: ['a', 'b'], baseSizeId: 'b', sizeSetId: null },
      errors: {},
    });
  });
});

describe('insertionIndex (BR-06)', () => {
  const model = [3, 4, 5, 6, 7, 8, 10, 12].map((generalOrder) => ({ generalOrder }));

  it('puts a larger size last and a smaller size first', () => {
    expect(insertionIndex(model, 14)).toBe(8);
    expect(insertionIndex(model, 2)).toBe(0);
  });

  it('puts a size between its neighbours, including across a gap (8 → 9 → 10)', () => {
    expect(insertionIndex(model, 9)).toBe(6);
    expect(insertionIndex([], 5)).toBe(0);
  });
});

describe('moveItem', () => {
  it('swaps with the neighbour and ignores moves past the ends', () => {
    expect(moveItem(['a', 'b', 'c'], 2, 'up')).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b', 'c'], 0, 'down')).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b'], 0, 'up')).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], 1, 'down')).toEqual(['a', 'b']);
  });
});
