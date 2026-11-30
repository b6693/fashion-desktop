import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import indexHtml from '../../index.html?raw';
import { he } from './i18n/he';
import { ok } from '../shared/Result';
import { mockUseCases, renderApp } from './testing/renderApp';

const withDashboard = () =>
  mockUseCases({ dashboard: { getSummary: async () => ok({ activeClientCount: 0, openModelCount: 0, outstandingPayments: [], overduePayments: [], activeTimer: null, awaitingSample: { count: 0, models: [] }, awaitingCorrections: { count: 0, models: [] } }) } });

describe('application shell', () => {
  it('declares RTL Hebrew on the document root', () => {
    expect(indexHtml).toMatch(/<html dir="rtl" lang="he">/);
  });

  it('shows the main menu in Hebrew per docs/02-ui-spec.md §0', () => {
    renderApp('/', withDashboard());
    const nav = screen.getByRole('navigation', { name: he.nav.label });

    for (const label of [
      he.nav.dashboard,
      he.nav.clients,
      he.nav.models,
      he.nav.masterModels,
      he.nav.payments,
      he.nav.settings,
      he.nav.backup,
      he.nav.about,
    ]) {
      expect(nav).toHaveTextContent(label);
    }
    // "System" holds about only; the temporary health check is not in the menu (2026-11-25).
    expect(nav).not.toHaveTextContent(he.nav.healthCheck);
  });

  it('every screen in the menu is built – the backup screen opens (stage 9)', async () => {
    renderApp('/', withDashboard());

    await userEvent.click(screen.getByRole('link', { name: he.nav.backup }));

    expect(screen.getByRole('heading', { level: 1, name: he.nav.backup })).toBeInTheDocument();
    expect(screen.queryByText(he.comingSoon.message)).not.toBeInTheDocument();
  });
});
