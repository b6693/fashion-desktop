import { useCallback, useEffect, useState } from 'react';
import type { AppError } from '../../shared/AppError';
import type { Result } from '../../shared/Result';

export type AsyncState<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly error: AppError }
  | { readonly status: 'success'; readonly value: T };

/** Runs a use case on mount and on `reload`; exposes loading / error / success. */
export const useAsyncResult = <T>(load: () => Promise<Result<T>>) => {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading' });

  const run = useCallback(async () => {
    setState({ status: 'loading' });
    const result = await load();
    setState(result.ok ? { status: 'success', value: result.value } : { status: 'error', error: result.error });
  }, [load]);

  useEffect(() => {
    let active = true;
    load().then((result) => {
      if (active) setState(result.ok ? { status: 'success', value: result.value } : { status: 'error', error: result.error });
    });
    return () => {
      active = false;
    };
  }, [load]);

  return { state, reload: run };
};
