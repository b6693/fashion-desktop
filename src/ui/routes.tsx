import type { RouteObject } from 'react-router-dom';
import { he } from './i18n/he';
import { AppLayout } from './layout/AppLayout';
import { AboutPage } from './pages/About';
import { ComingSoonPage } from './pages/ComingSoon';
import { HealthCheckPage } from './pages/HealthCheck';

// All routes in one place (.claude/rules/frontend.md). Navigate with `routes.x()`, never with literal paths.

export const routes = {
  dashboard: () => '/',
  clients: () => '/clients',
  models: () => '/models',
  masterModels: () => '/master-models',
  payments: () => '/payments',
  settings: () => '/settings',
  backup: () => '/backup',
  healthCheck: () => '/system/health',
  about: () => '/system/about',
} as const;

export interface NavItem {
  readonly path: string;
  readonly label: string;
}

/** Main menu per docs/02-ui-spec.md §0. Business screens are placeholders until their stage. */
export const mainNav: readonly NavItem[] = [
  { path: routes.dashboard(), label: he.nav.dashboard },
  { path: routes.clients(), label: he.nav.clients },
  { path: routes.models(), label: he.nav.models },
  { path: routes.masterModels(), label: he.nav.masterModels },
  { path: routes.payments(), label: he.nav.payments },
  { path: routes.settings(), label: he.nav.settings },
  { path: routes.backup(), label: he.nav.backup },
];

export const systemNav: readonly NavItem[] = [
  { path: routes.healthCheck(), label: he.nav.healthCheck },
  { path: routes.about(), label: he.nav.about },
];

const comingSoon = (path: string, title: string): RouteObject => ({ path, element: <ComingSoonPage title={title} /> });

export const appRoutes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <ComingSoonPage title={he.nav.dashboard} /> },
      ...mainNav.slice(1).map((item) => comingSoon(item.path, item.label)),
      { path: routes.healthCheck(), element: <HealthCheckPage /> },
      { path: routes.about(), element: <AboutPage /> },
      { path: '*', element: <ComingSoonPage title={he.nav.dashboard} /> },
    ],
  },
];
