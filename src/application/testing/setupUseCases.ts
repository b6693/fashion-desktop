import type { AppError } from '../../shared/AppError';
import type { Result } from '../../shared/Result';
import { createUseCases } from '../createUseCases';
import { FakeClock, InMemoryUnitOfWork, SequentialIds, fakeDiagnostics, silentLogger } from './fakes';

export const setupUseCases = (uow: InMemoryUnitOfWork = new InMemoryUnitOfWork()) => {
  const clock = new FakeClock();
  const useCases = createUseCases({
    uow,
    clock,
    diagnostics: fakeDiagnostics(),
    ids: new SequentialIds(),
    logger: silentLogger,
    appInfo: { name: 'MiddaTova', version: '0.1.0' },
  });
  return { uow, clock, useCases };
};

/** Unwraps a successful Result or fails the test with the error. */
export const value = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result.error)}`);
  return result.value;
};

/** Unwraps a failed Result or fails the test. */
export const failure = <T>(result: Result<T>): AppError => {
  if (result.ok) throw new Error(`expected an error, got ${JSON.stringify(result.value)}`);
  return result.error;
};
