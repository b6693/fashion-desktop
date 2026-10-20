import { ok, type Result } from '../../shared/Result';

type Values<T extends Record<string, Promise<Result<unknown>>>> = { [K in keyof T]: T[K] extends Promise<Result<infer V>> ? V : never };

/** Runs several use cases in parallel; the first failure wins (one loading / error state per screen). */
export const loadAll = async <T extends Record<string, Promise<Result<unknown>>>>(calls: T): Promise<Result<Values<T>>> => {
  const entries = await Promise.all(Object.entries(calls).map(async ([key, call]) => [key, await call] as const));
  const values: Record<string, unknown> = {};
  for (const [key, result] of entries) {
    if (!result.ok) return result;
    values[key] = result.value;
  }
  return ok(values as Values<T>);
};
