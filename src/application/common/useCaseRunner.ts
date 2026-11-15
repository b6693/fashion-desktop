import { AppErrorException, appError, toAppError } from '../../shared/AppError';
import { err, ok, type Result } from '../../shared/Result';
import type { FieldErrors } from '../../domain/common/validation';
import type { Logger } from '../../ports/services/Logger';

// Every use case returns Result<T, AppError>. Failures inside a UnitOfWork are thrown (so the
// transaction rolls back) and converted to a Result here.

export type Runner = <T>(name: string, work: () => Promise<T>) => Promise<Result<T>>;

const EXPECTED = new Set(['VALIDATION_FAILED', 'NOT_FOUND', 'CONFLICT_UNIQUE', 'CONFLICT_FOREIGN_KEY', 'FILE_NOT_FOUND']);

export const createRunner =
  (logger: Logger): Runner =>
  async (name, work) => {
    try {
      return ok(await work());
    } catch (cause) {
      const error = toAppError(cause);
      if (EXPECTED.has(error.code)) logger.warn(`${name} rejected`, { code: error.code });
      // Unexpected failures keep their technical message so the log explains them (docs/00-architecture.md §13).
      else logger.error(`${name} failed`, { code: error.code, message: error.message });
      return err(error);
    }
  };

export const validationFailed = (errors: FieldErrors): AppErrorException =>
  new AppErrorException(appError('VALIDATION_FAILED', 'validation failed', errors));

export const notFound = (entity: string, id: string): AppErrorException =>
  new AppErrorException(appError('NOT_FOUND', `${entity} not found`, { entity, id }));

/** Blocked by related records (BR-18); `reason` selects the Hebrew message in the UI. */
export const hasDependents = (reason: string, count: number): AppErrorException =>
  new AppErrorException(appError('CONFLICT_FOREIGN_KEY', reason, { reason, count }));

/**
 * A business rule blocked the action (e.g. deactivating the base size – D-20). Sent as
 * VALIDATION_FAILED with `reason`, which selects the Hebrew message in the UI.
 */
export const ruleViolation = (reason: string): AppErrorException =>
  new AppErrorException(appError('VALIDATION_FAILED', reason, { reason }));
