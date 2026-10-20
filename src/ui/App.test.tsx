import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import indexHtml from '../../index.html?raw';
import { he } from './i18n/he';
import { renderApp } from './testing/renderApp';

describe('application shell', () => {
  it('declares RTL Hebrew on the document root', () => {
    expect(indexHtml).toMatch(/<html dir="rtl" lang="he">/);
  });

  it('shows the main menu in Hebrew per docs/02-ui-spec.md §0', () => {
    renderApp('/');
    const nav = screen.getByRole('navigation', { name: he.nav.label });

    for (const label of [
      he.nav.dashboard,
      he.nav.clients,
      he.nav.models,
      he.nav.masterModels,
      he.nav.payments,
      he.nav.settings,
      he.nav.backup,
      he.nav.healthCheck,
      he.nav.about,
    ]) {
      expect(nav).toHaveTextContent(label);
    }
  });

  it('shows a placeholder for business screens that are not built yet', async () => {
    renderApp('/');

    await userEvent.click(screen.getByRole('link', { name: he.nav.clients }));

    expect(screen.getByRole('heading', { level: 1, name: he.nav.clients })).toBeInTheDocument();
    expect(screen.getByText(he.comingSoon.message)).toBeInTheDocument();
  });
});
