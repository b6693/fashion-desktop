// Serializable error shared by every layer and every future implementation (docs/00-architecture.md §12).

export type AppErrorCode =
  | 'VALIDATION_FAILED'
  | 'NOT_FOUND'
  | 'CONFLICT_UNIQUE'
  | 'CONFLICT_FOREIGN_KEY'
  | 'DB_ERROR'
  | 'DB_SCHEMA_TOO_NEW'
  | 'DB_MIGRATION_FAILED'
  | 'DB_SELF_TEST_FAILED'
  | 'FILE_NOT_FOUND'
  | 'FILE_ERROR'
  | 'CAPABILITY_UNAVAILABLE'
  | 'INTERNAL';

export type AppErrorDetails = Readonly<Record<string, string | number | boolean | null>>;

export interface AppError {
  readonly code: AppErrorCode;
  readonly message: string;
  readonly details?: AppErrorDetails;
}

export const appError = (code: AppErrorCode, message: string, details?: AppErrorDetails): AppError =>
  details === undefined ? { code, message } : { code, message, details };

export const isAppError = (value: unknown): value is AppError =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { code?: unknown }).code === 'string' &&
  typeof (value as { message?: unknown }).message === 'string';

/** Thrown inside infrastructure so a UnitOfWork can roll back; converted back to AppError at the boundary. */
export class AppErrorException extends Error {
  readonly appError: AppError;

  constructor(error: AppError) {
    super(error.message);
    this.name = 'AppErrorException';
    this.appError = error;
  }
}

export const toAppError = (cause: unknown): AppError => {
  if (cause instanceof AppErrorException) return cause.appError;
  if (isAppError(cause)) return appError(cause.code, cause.message, cause.details);
  const message = cause instanceof Error ? cause.message : String(cause);
  return appError('INTERNAL', message);
};
