import { useCallback, useRef, useState } from 'react';
import type { AppError } from '../../shared/AppError';
import type { Result } from '../../shared/Result';

/**
 * Runs a write use case. While it runs `submitting` is true (the save button is disabled to
 * prevent double submission); a failed Result is kept in `error` until the next attempt.
 */
export const useSubmit = () => {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const busy = useRef(false);

  const submit = useCallback(async <T>(action: () => Promise<Result<T>>): Promise<Result<T> | null> => {
    if (busy.current) return null;
    busy.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const result = await action();
      if (!result.ok) setError(result.error);
      return result;
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return { submitting, error, submit, clearError };
};
