import { describe, expect, it } from 'vitest';
import { AppErrorException, appError, isAppError, toAppError } from './AppError';
import { err, ok } from './Result';
import { isIsoDateTime, toIsoDateTime } from './time';
import { isUuid } from './ids';

describe('AppError', () => {
  it('survives a JSON round trip unchanged', () => {
    const error = appError('CONFLICT_UNIQUE', 'duplicate', { table: 'application_settings', attempt: 2 });
    const copy: unknown = JSON.parse(JSON.stringify(error));
    expect(copy).toEqual(error);
    expect(isAppError(copy)).toBe(true);
  });

  it('omits details when not provided', () => {
    expect(JSON.stringify(appError('NOT_FOUND', 'missing'))).toBe('{"code":"NOT_FOUND","message":"missing"}');
  });

  it('unwraps AppErrorException and wraps unknown errors as INTERNAL', () => {
    const inner = appError('DB_ERROR', 'boom');
    expect(toAppError(new AppErrorException(inner))).toEqual(inner);
    expect(toAppError(new Error('plain'))).toEqual({ code: 'INTERNAL', message: 'plain' });
    expect(toAppError('text')).toEqual({ code: 'INTERNAL', message: 'text' });
  });
});

describe('Result', () => {
  it('distinguishes ok and err', () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
    expect(err('x')).toEqual({ ok: false, error: 'x' });
  });
});

describe('time and ids', () => {
  it('formats UTC timestamps with Z', () => {
    const value = toIsoDateTime(new Date(Date.UTC(2026, 9, 19, 9, 30)));
    expect(value).toBe('2026-10-19T09:30:00.000Z');
    expect(isIsoDateTime(value)).toBe(true);
    expect(isIsoDateTime('2026-10-19 09:30')).toBe(false);
  });

  it('validates UUIDs', () => {
    expect(isUuid('6f1d2c1e-8a4b-4c3d-9e2f-0a1b2c3d4e5f')).toBe(true);
    expect(isUuid('42')).toBe(false);
  });
});
