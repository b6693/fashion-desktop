import type { RouteObject } from 'react-router-dom';
import { he } from './i18n/he';
import { AppLayout } from './layout/AppLayout';
import { AboutPage } from './pages/About';
import { ClientCardPage } from './pages/ClientCard';
import { ClientsPage } from './pages/Clients';
import { DashboardPage } from './pages/Dashboard';
import { HealthCheckPage } from './pages/HealthCheck';
import { ImportBaseTablePage } from './pages/ImportBaseTable';
import { ModelCardPage } from './pages/ModelCard';
import { MasterModelCardPage } from './pages/MasterModelCard';
import { MasterModelsPage } from './pages/MasterModels';
import { ModelGalleryPage } from './pages/ModelGallery';
import { ModelsPage } from './pages/Models';
import { PaymentsPage } from './pages/Payments';
import { BackupPage } from './pages/Backup';
import { WelcomePage } from './pages/Welcome';
import { ProductFileCardPage } from './pages/ProductFileCard';
import { ProductFilesPage } from './pages/ProductFiles';
import { NewModelPage } from './pages/NewModel';
import { SeasonPage } from './pages/Season';
import { SettingsPage } from './pages/Settings';

// All routes in one place (.claude/rules/frontend.md). Navigate with `routes.x()`, never with literal paths.
// Routes carry ids only – never file paths or local data.

const withQuery = (path: string, query: Readonly<Record<string, string | undefined>> = {}): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
  const text = params.toString();
  return text ? `${path}?${text}` : path;
};

const id = (value: string) => encodeURIComponent(value);

export const routes = {
  dashboard: () => '/',
  clients: (query: { new?: '1' } = {}) => withQuery('/clients', query),
  clientCard: (clientId: string) => `/clients/${id(clientId)}`,
  season: (seasonId: string) => `/seasons/${id(seasonId)}`,
  models: (query: { clientId?: string; seasonId?: string } = {}) => withQuery('/models', query),
  newModel: (query: { clientId?: string; seasonId?: string; masterId?: string; duplicateOf?: string } = {}) => withQuery('/models/new', query),
  gallery: () => '/models/gallery',
  importBaseTable: (query: { kind?: 'model' | 'master' } = {}) => withQuery('/import', query),
  modelCard: (modelId: string) => `/models/${id(modelId)}`,
  productFiles: (query: { clientId?: string; seasonId?: string } = {}) => withQuery('/product-files', query),
  productFileCard: (productFileId: string) => `/product-files/${id(productFileId)}`,
  masterModels: () => '/master-models',
  masterModelCard: (masterModelId: string) => `/master-models/${id(masterModelId)}`,
  payments: (query: { clientId?: string; seasonId?: string; modelId?: string } = {}) => withQuery('/payments', query),
  settings: () => '/settings',
  backup: () => '/backup',
  welcome: () => '/welcome',
  healthCheck: () => '/system/health',
  about: () => '/system/about',
} as const;

export interface NavItem {
  readonly path: string;
  readonly label: string;
}

/** Main menu per docs/02-ui-spec.md §0. */
export const mainNav: readonly NavItem[] = [
  { path: routes.dashboard(), label: he.nav.dashboard },
  { path: routes.clients(), label: he.nav.clients },
  { path: routes.models(), label: he.nav.models },
  { path: routes.productFiles(), label: he.nav.productFiles },
  { path: routes.masterModels(), label: he.nav.masterModels },
  { path: routes.payments(), label: he.nav.payments },
  { path: routes.settings(), label: he.nav.settings },
  { path: routes.backup(), label: he.nav.backup },
];

/** "System" in the menu: about only. The health check (stage 0, temporary) is not in the menu (2026-11-25). */
export const systemNav: readonly NavItem[] = [{ path: routes.about(), label: he.nav.about }];

export const appRoutes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: '/clients', element: <ClientsPage /> },
      { path: '/clients/:clientId', element: <ClientCardPage /> },
      { path: '/seasons/:seasonId', element: <SeasonPage /> },
      { path: '/models', element: <ModelsPage /> },
      { path: '/models/new', element: <NewModelPage /> },
      { path: '/models/gallery', element: <ModelGalleryPage /> },
      { path: '/import', element: <ImportBaseTablePage /> },
      { path: '/models/:modelId', element: <ModelCardPage /> },
      { path: routes.settings(), element: <SettingsPage /> },
      { path: routes.masterModels(), element: <MasterModelsPage /> },
      { path: routes.payments(), element: <PaymentsPage /> },
      { path: '/product-files', element: <ProductFilesPage /> },
      { path: '/product-files/:productFileId', element: <ProductFileCardPage /> },
      { path: '/master-models/:masterModelId', element: <MasterModelCardPage /> },
      // Not built yet – later stages.
      { path: routes.backup(), element: <BackupPage /> },
      { path: routes.welcome(), element: <WelcomePage /> },
      { path: routes.healthCheck(), element: <HealthCheckPage /> },
      { path: routes.about(), element: <AboutPage /> },
      { path: '*', element: <DashboardPage /> },
    ],
  },
];
