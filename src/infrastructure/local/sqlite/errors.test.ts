import { describe, expect, it } from 'vitest';
import { AppErrorException } from '../../../shared/AppError';
import { mapSqliteError, withErrorMapping } from './errors';
import type { SqlExecutor } from './SqlExecutor';

describe('mapSqliteError', () => {
  it('maps UNIQUE and FOREIGN KEY violations to CONFLICT codes', () => {
    expect(mapSqliteError(new Error('UNIQUE constraint failed: seasons.client_id, seasons.name')).code).toBe('CONFLICT_UNIQUE');
    expect(mapSqliteError('FOREIGN KEY constraint failed').code).toBe('CONFLICT_FOREIGN_KEY');
    expect(mapSqliteError({ message: 'disk I/O error' }).code).toBe('DB_ERROR');
  });

  it('wraps every executor method so callers only see AppErrorException', async () => {
    const failing: SqlExecutor = {
      execute: () => Promise.reject(new Error('UNIQUE constraint failed: x.y')),
      select: () => Promise.reject(new Error('no such table: z')),
      executeBatch: () => Promise.reject(new Error('syntax error')),
    };
    const mapped = withErrorMapping(failing);

    await expect(mapped.execute('x')).rejects.toBeInstanceOf(AppErrorException);
    await expect(mapped.select('x')).rejects.toMatchObject({ appError: { code: 'DB_ERROR' } });
    await expect(mapped.executeBatch('x')).rejects.toMatchObject({ appError: { code: 'DB_ERROR' } });
  });
});
