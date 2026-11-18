// Renders the real routes with mocked services – no Tauri, no SQLite (.claude/rules/testing.md).
import { render } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import type { UseCases } from '../../application/UseCases';
import { NO_CAPABILITIES, type RuntimeCapabilities } from '../../ports/RuntimeCapabilities';
import { ok } from '../../shared/Result';
import { ServicesProvider } from '../ServicesProvider';
import { appRoutes } from '../routes';

export type UseCaseOverrides = { [K in keyof UseCases]?: Partial<UseCases[K]> };

/** A use case group where every method that is not overridden fails loudly when called. */
const group = <T extends object>(name: string, overrides: Partial<T> = {}): T =>
  new Proxy(overrides, {
    get: (target, prop) =>
      prop in target
        ? (target as Record<string | symbol, unknown>)[prop]
        : vi.fn(() => Promise.reject(new Error(`${name}.${String(prop)} was not mocked`))),
  }) as T;

export const mockUseCases = (overrides: UseCaseOverrides = {}): UseCases => ({
  system: group('system', overrides.system),
  clients: group('clients', overrides.clients),
  seasons: group('seasons', overrides.seasons),
  models: group('models', overrides.models),
  modelTypes: group('modelTypes', overrides.modelTypes),
  modelCategories: group('modelCategories', overrides.modelCategories),
  sizes: group('sizes', overrides.sizes),
  sizeSets: group('sizeSets', overrides.sizeSets),
  modelSizes: group('modelSizes', overrides.modelSizes),
  parameterDictionary: group('parameterDictionary', overrides.parameterDictionary),
  parameters: group('parameters', overrides.parameters),
  gradingRules: group('gradingRules', overrides.gradingRules),
  workingTable: group('workingTable', overrides.workingTable),
  versions: group('versions', overrides.versions),
  masterModels: group('masterModels', overrides.masterModels),
  baseTableImport: group('baseTableImport', overrides.baseTableImport),
  files: group('files', overrides.files),
  settings: group('settings', overrides.settings),
  payments: group('payments', overrides.payments),
  // The top bar reads the timer on every screen: no timer unless a test says otherwise.
  timeEntries: group('timeEntries', { active: vi.fn(async () => ok(null)), ...overrides.timeEntries }),
  productFiles: group('productFiles', overrides.productFiles),
  backup: group('backup', overrides.backup),
  dashboard: group('dashboard', overrides.dashboard),
});

export const renderApp = (path: string, useCases: UseCases = mockUseCases(), capabilities: Partial<RuntimeCapabilities> = {}) => {
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  const view = render(
    <ServicesProvider services={{ useCases, capabilities: { ...NO_CAPABILITIES, ...capabilities } }}>
      <RouterProvider router={router} />
    </ServicesProvider>,
  );
  return { ...view, router };
};
