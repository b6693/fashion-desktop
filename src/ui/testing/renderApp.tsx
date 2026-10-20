// Renders the real routes with mocked services – no Tauri, no SQLite (.claude/rules/testing.md).
import { render } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import type { UseCases } from '../../application/UseCases';
import { NO_CAPABILITIES } from '../../ports/RuntimeCapabilities';
import { ServicesProvider } from '../ServicesProvider';
import { appRoutes } from '../routes';

const unexpected = (name: string) => () => Promise.reject(new Error(`${name} was not mocked`));

export const mockUseCases = (overrides: Partial<UseCases> = {}): UseCases => ({
  getSystemInfo: vi.fn(unexpected('getSystemInfo')),
  recordAppLaunch: vi.fn(unexpected('recordAppLaunch')),
  runHealthCheck: vi.fn(unexpected('runHealthCheck')),
  ...overrides,
});

export const renderApp = (path: string, useCases: UseCases = mockUseCases()) => {
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  return render(
    <ServicesProvider services={{ useCases, capabilities: NO_CAPABILITIES }}>
      <RouterProvider router={router} />
    </ServicesProvider>,
  );
};
