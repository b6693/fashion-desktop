import { useCallback, useState } from 'react';

// A screen preference that survives closing the program (e.g. "show base values and rules in the working
// table"). Display only – never business data, which lives in SQLite. Storage may be unavailable: then the
// preference just lasts until the screen closes.

const read = (key: string, initial: boolean): boolean => {
  try {
    const stored = window.localStorage.getItem(key);
    return stored === null ? initial : stored === '1';
  } catch {
    return initial;
  }
};

export const useStoredFlag = (key: string, initial: boolean) => {
  const [value, setValue] = useState(() => read(key, initial));
  const set = useCallback(
    (next: boolean) => {
      setValue(next);
      try {
        window.localStorage.setItem(key, next ? '1' : '0');
      } catch {
        // Not remembered – still applied on screen.
      }
    },
    [key],
  );
  return [value, set] as const;
};
