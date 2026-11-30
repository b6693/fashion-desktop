import { describe, expect, it } from 'vitest';
import { isIsoDate } from './common/validation';
import { validateClientInput } from './clients/Client';
import { validateSeasonInput } from './seasons/Season';
import { isOpenStatus, validateModelInput } from './models/Model';
import { sameName, validateLookupName } from './lookups/LookupItem';

describe('validateClientInput (docs/02 §2)', () => {
  it('trims, turns empty optional fields into null and defaults status to active', () => {
    const { fields, errors } = validateClientInput({ name: '  לקוחה א  ', contactName: '   ', email: '' });
    expect(errors).toEqual({});
    expect(fields).toEqual({ name: 'לקוחה א', contactName: null, phone: null, email: null, notes: null, status: 'active', billingType: 'per_model' });
  });

  it('billing type: per model by default, monthly when chosen, anything else refused (D-42)', () => {
    expect(validateClientInput({ name: 'א', billingType: 'monthly' }).fields.billingType).toBe('monthly');
    expect(validateClientInput({ name: 'א', billingType: 'weekly' as never }).errors).toEqual({ billingType: 'invalid_value' });
  });

  it('requires a name and limits it to 200 characters', () => {
    expect(validateClientInput({ name: '   ' }).errors).toEqual({ name: 'required' });
    expect(validateClientInput({ name: 'x'.repeat(201) }).errors).toEqual({ name: 'too_long' });
    expect(validateClientInput({ name: 'x'.repeat(200) }).errors).toEqual({});
  });

  it('validates email format and phone characters when given', () => {
    const { errors } = validateClientInput({ name: 'א', email: 'not-an-email', phone: '03-123 abc' });
    expect(errors).toEqual({ email: 'invalid_email', phone: 'invalid_phone' });
    expect(validateClientInput({ name: 'א', email: 'a@b.co', phone: '+972 3-123-4567' }).errors).toEqual({});
  });

  it('rejects an unknown status', () => {
    expect(validateClientInput({ name: 'א', status: 'deleted' as never }).errors).toEqual({ status: 'invalid_value' });
  });
});

describe('validateSeasonInput (docs/02 §4, AT-01)', () => {
  it('accepts a full valid season', () => {
    const { fields, errors } = validateSeasonInput({ name: 'חורף 2027', code: 'FW-27', year: 2027 });
    expect(errors).toEqual({});
    expect(fields).toMatchObject({ name: 'חורף 2027', code: 'FW-27', year: 2027, status: 'active' });
  });

  it('requires a name and a 4-digit year', () => {
    expect(validateSeasonInput({ name: '', year: 27 }).errors).toEqual({ name: 'required', year: 'invalid_year' });
    expect(validateSeasonInput({ name: 'א', year: Number.NaN }).errors).toEqual({ year: 'invalid_year' });
  });

  it('blocks an end date before the start date (AT-01)', () => {
    expect(validateSeasonInput({ name: 'א', startDate: '2027-03-01', endDate: '2027-02-01' }).errors).toEqual({
      endDate: 'end_before_start',
    });
    expect(validateSeasonInput({ name: 'א', startDate: '2027-03-01', endDate: '2027-03-01' }).errors).toEqual({});
  });

  it('rejects impossible calendar dates', () => {
    expect(isIsoDate('2027-02-30')).toBe(false);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(validateSeasonInput({ name: 'א', startDate: '01/03/2027' }).errors).toEqual({ startDate: 'invalid_date' });
  });
});

describe('validateModelInput (docs/02 §7 step 1)', () => {
  it('requires name, season and model type (AT-02)', () => {
    expect(validateModelInput({ seasonId: '', name: ' ', modelTypeId: '' }).errors).toEqual({
      seasonId: 'required',
      name: 'required',
      modelTypeId: 'required',
    });
  });

  it('defaults status to draft and empty category / number to null', () => {
    const { fields, errors } = validateModelInput({ seasonId: 's', name: 'סרפן בנות', modelTypeId: 't', categoryId: '', modelNumber: ' ' });
    expect(errors).toEqual({});
    expect(fields).toMatchObject({ status: 'draft', categoryId: null, modelNumber: null });
  });

  it('treats every status except completed as open', () => {
    expect(isOpenStatus('awaiting_sample')).toBe(true);
    expect(isOpenStatus('completed')).toBe(false);
  });
});

describe('lookups (D-25)', () => {
  it('validates and compares names like the database (trim, case-insensitive)', () => {
    expect(validateLookupName('  סרפן ').name).toBe('סרפן');
    expect(validateLookupName('').errors).toEqual({ name: 'required' });
    expect(sameName('Top ', 'top')).toBe(true);
  });
});
