import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { appError } from '../../shared/AppError';
import { err, ok } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import type { HealthCheckReport, SystemInfo } from '../../application/UseCases';
import { he } from '../i18n/he';
import { errorMessage } from '../lib/errorMessages';
import { mockUseCases, renderApp } from '../testing/renderApp';

const database = {
  sqliteVersion: '3.50.4',
  schemaVersion: 1,
  latestKnownSchemaVersion: 1,
  foreignKeysEnabled: true,
  journalMode: 'wal',
  databaseLocation: 'C:\\Users\\x\\AppData\\Roaming\\com.middatova.app\\data\\app.db',
};

const report = (overrides: Partial<HealthCheckReport> = {}): HealthCheckReport => ({
  checkedAt: '2026-10-19T08:00:00.000Z' as IsoDateTime,
  allPassed: true,
  checks: [
    { id: 'foreign_keys', passed: true, detail: 'true' },
    { id: 'transaction_rollback', passed: true, detail: '0/2' },
  ],
  database,
  launchStats: {
    launchCount: 3,
    firstLaunchAt: '2026-10-18T08:00:00.000Z' as IsoDateTime,
    lastLaunchAt: '2026-10-19T08:00:00.000Z' as IsoDateTime,
  },
  ...overrides,
});

describe('HealthCheck page (temporary)', () => {
  it('shows a loading state, then the passed checks and the launch counter', async () => {
    renderApp('/system/health', mockUseCases({ system: { runHealthCheck: vi.fn(async () => ok(report())) } }));

    expect(screen.getByRole('button', { name: he.healthCheck.running })).toBeDisabled();
    expect(await screen.findByText(he.healthCheck.allPassed)).toBeInTheDocument();
    expect(screen.getByText(he.healthCheck.checks.transaction_rollback)).toBeInTheDocument();
    expect(screen.getByTestId('launch-count')).toHaveTextContent('3');
    expect(screen.getByText(database.databaseLocation)).toHaveAttribute('dir', 'ltr');
  });

  it('reports failed checks in text, not only by colour', async () => {
    const failing = report({ allPassed: false, checks: [{ id: 'transaction_rollback', passed: false, detail: '2/2' }] });
    renderApp('/system/health', mockUseCases({ system: { runHealthCheck: vi.fn(async () => ok(failing)) } }));

    expect(await screen.findByText(he.healthCheck.someFailed)).toBeInTheDocument();
    const row = screen.getByText(he.healthCheck.checks.transaction_rollback).closest('li');
    expect(row).toHaveTextContent(he.healthCheck.failed);
    expect(row).toHaveTextContent('✗');
  });

  it('shows an error with retry, and runs the check again', async () => {
    const runHealthCheck = vi
      .fn()
      .mockResolvedValueOnce(err(appError('DB_ERROR', 'disk I/O error')))
      .mockResolvedValueOnce(ok(report()));
    renderApp('/system/health', mockUseCases({ system: { runHealthCheck } }));

    expect(await screen.findByRole('alert')).toHaveTextContent(he.errors.DB_ERROR);
    await userEvent.click(screen.getByRole('button', { name: he.app.retry }));

    expect(await screen.findByText(he.healthCheck.allPassed)).toBeInTheDocument();
    expect(runHealthCheck).toHaveBeenCalledTimes(2);
  });
});

describe('About page', () => {
  it('shows the application and schema versions', async () => {
    const info: SystemInfo = { appName: 'MiddaTova', appVersion: '0.1.0', database };
    renderApp('/system/about', mockUseCases({ system: { getSystemInfo: vi.fn(async () => ok(info)) } }));

    await waitFor(() => expect(screen.getByText('0.1.0')).toBeInTheDocument());
    expect(screen.getByText(he.about.schemaVersion)).toBeInTheDocument();
  });
});

describe('errorMessages', () => {
  it('maps known codes to Hebrew and unknown codes to the generic message', () => {
    expect(errorMessage(appError('DB_SCHEMA_TOO_NEW', 'x'))).toBe(he.errors.DB_SCHEMA_TOO_NEW);
    expect(errorMessage({ code: 'SOMETHING_NEW' as never, message: 'x' })).toBe(he.errors.INTERNAL);
  });
});
