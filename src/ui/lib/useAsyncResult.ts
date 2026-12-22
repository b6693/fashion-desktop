import { useCallback, useEffect, useState } from 'react';
import { toAppError, type AppError } from '../../shared/AppError';
import { err, type Result } from '../../shared/Result';

export type AsyncState<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly error: AppError }
  | { readonly status: 'success'; readonly value: T };

const toState = <T>(result: Result<T>): AsyncState<T> =>
  result.ok ? { status: 'success', value: result.value } : { status: 'error', error: result.error };

/** Use cases return Results; an unexpected rejection still ends in the error state, never unhandled. */
const settle = <T>(load: () => Promise<Result<T>>): Promise<Result<T>> => load().catch((cause: unknown) => err(toAppError(cause)));

/**
 * Runs a use case on mount, when `load` changes and on `reload`; exposes loading / error / success.
 * `refresh` re-reads without the loading state, so what is on screen (an open dialog, focus) stays in place.
 */
export const useAsyncResult = <T>(load: () => Promise<Result<T>>) => {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading' });

  const reload = useCallback(async () => {
    setState({ status: 'loading' });
    setState(toState(await settle(load)));
  }, [load]);

  const refresh = useCallback(async () => {
    setState(toState(await settle(load)));
  }, [load]);

  useEffect(() => {
    let active = true;
    void settle(load).then((result) => {
      if (active) setState(toState(result));
    });
    return () => {
      active = false;
    };
  }, [load]);

  return { state, reload, refresh };
};
