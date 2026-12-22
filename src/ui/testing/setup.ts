import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// The first render of a test file loads the whole route tree; under a full parallel run that can take
// more than the default 1 s of findBy* – a slow start is not a failure.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
  // Screen preferences (useStoredFlag) must not leak from one test to the next.
  window.localStorage.clear();
});
