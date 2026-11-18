import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { TimeEntry } from '../../domain/timeEntries/TimeEntry';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { SizeWithUsage } from '../../ports/repositories/SizeRepository';
import type { ActiveTimeEntry } from '../../ports/repositories/TimeEntryRepository';
import type { Uuid } from '../../shared/ids';
import { ok } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { formatTime } from '../lib/format';
import { mockUseCases, renderApp } from '../testing/renderApp';

// Fixes after stage 9: the timer in the top bar and ▶ in the model list (D-21, AT-19), the folding menu,
// the compact sizes table in settings (docs/02-ui-spec.md §1, §5, §11).

const t = he.timer;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;
const T = '2026-11-17T08:00:00.000Z' as IsoDateTime;
const summary = (n: number, name: string) =>
  ({ id: uuid(n), name, clientId: uuid(1), seasonId: uuid(2), clientName: 'ארנסטר', seasonName: 'קיץ 27', modelTypeName: 'שמלה', status: 'draft', modelNumber: null, archivedAt: null, updatedAt: T }) as unknown as ModelSummary;
const nicy = summary(3, 'נייסי');
const golf = summary(4, 'גולף');
const entry = { id: uuid(9), modelId: nicy.id, startedAt: T, endedAt: null, durationMinutes: null, workType: null, note: null, createdAt: T, updatedAt: T } as TimeEntry;
const running: ActiveTimeEntry = { ...entry, modelName: nicy.name, clientName: 'ארנסטר' };
const dashboard = { getSummary: vi.fn(async () => ok({ activeClientCount: 1, openModelCount: 2, outstandingPayments: [], overduePayments: [], activeTimer: null, awaitingSample: { count: 0, models: [] }, awaitingCorrections: { count: 0, models: [] } })) };
const backup = { firstRun: vi.fn(async () => ok({ needed: false })), status: vi.fn(async () => ok({ backupDir: null, available: false, autoOnExit: true, lastBackupAt: null, warning: null, history: [] })) };

describe('timer in the top bar (D-21)', () => {
  it('"start work…" from any screen: choose an open model (search) and a work type, then start', async () => {
    const list = vi.fn(async () => ok([nicy, golf]));
    const start = vi.fn(async () => ok(entry));
    renderApp('/', mockUseCases({ dashboard, backup, models: { list }, timeEntries: { start } }));

    const bar = await screen.findByRole('region', { name: t.bar });
    await userEvent.click(within(bar).getByRole('button', { name: t.startAny }));
    const dialog = screen.getByRole('dialog', { name: t.startTitle });
    await userEvent.click(within(dialog).getByRole('button', { name: t.startHere }));
    expect(within(dialog).getByText(t.chooseModel)).toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();

    await userEvent.type(within(dialog).getByLabelText(t.search), 'גו');
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ status: 'open', search: 'גו' }));
    await userEvent.click(await within(dialog).findByRole('radio', { name: /גולף/ }));
    await userEvent.selectOptions(within(dialog).getByLabelText(t.workType), he.workType.grading);
    await userEvent.click(within(dialog).getByRole('button', { name: t.startHere }));
    expect(start).toHaveBeenCalledWith(golf.id, { stopOther: false, workType: 'grading' });
    expect(await screen.findByText(t.started)).toBeInTheDocument();
  });

  it('a running timer shows the model and its start time, links to it and stops (no live clock)', async () => {
    const stop = vi.fn(async () => ok({ ...entry, endedAt: T, durationMinutes: 85 }));
    renderApp('/', mockUseCases({ dashboard, backup, timeEntries: { active: vi.fn(async () => ok(running)), stop } }));

    const bar = await screen.findByRole('region', { name: t.bar });
    const link = await within(bar).findByRole('link', { name: fill(t.runningBar, { name: nicy.name, time: formatTime(T) }) });
    expect(link).toHaveAttribute('href', `/models/${nicy.id}`);
    await userEvent.click(within(bar).getByRole('button', { name: fill(t.stopFor, { name: nicy.name }) }));
    expect(stop).toHaveBeenCalled();
    expect(await screen.findByText(fill(t.stopped, { duration: '1:25' }))).toBeInTheDocument();
  });
});

describe('dashboard follows the shared timer', () => {
  it('"stop" in the top bar removes the running timer from the dashboard', async () => {
    const withTimer = { activeClientCount: 1, openModelCount: 2, outstandingPayments: [], overduePayments: [], activeTimer: running, awaitingSample: { count: 0, models: [] }, awaitingCorrections: { count: 0, models: [] } };
    const getSummary = vi.fn().mockResolvedValueOnce(ok(withTimer)).mockResolvedValue(ok({ ...withTimer, activeTimer: null }));
    const active = vi.fn().mockResolvedValueOnce(ok(running)).mockResolvedValue(ok(null));
    const stop = vi.fn(async () => ok({ ...entry, endedAt: T, durationMinutes: 85 }));
    renderApp('/', mockUseCases({ dashboard: { getSummary }, backup, timeEntries: { active, stop } }));

    expect(await screen.findByRole('region', { name: he.dashboard.activeTimer })).toBeInTheDocument();
    const bar = screen.getByRole('region', { name: t.bar });
    await userEvent.click(await within(bar).findByRole('button', { name: fill(t.stopFor, { name: nicy.name }) }));
    await waitFor(() => expect(screen.queryByRole('region', { name: he.dashboard.activeTimer })).not.toBeInTheDocument());
    expect(within(bar).getByRole('button', { name: t.startAny })).toBeInTheDocument();
  });
});

describe('▶ in the model list (D-21)', () => {
  it('starts the timer on that model; the running model shows a mark instead', async () => {
    const start = vi.fn(async () => ok(entry));
    const active = vi.fn().mockResolvedValueOnce(ok(null)).mockResolvedValue(ok(running));
    renderApp('/models', mockUseCases({ models: { list: vi.fn(async () => ok([nicy, golf])) }, clients: { list: vi.fn(async () => ok([])) }, timeEntries: { active, start } }));

    await userEvent.click(await screen.findByRole('button', { name: fill(t.quickStart, { name: nicy.name }) }));
    expect(start).toHaveBeenCalledWith(nicy.id, { stopOther: false });
    expect(await screen.findByRole('img', { name: t.runningRow })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: fill(t.quickStart, { name: nicy.name }) })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: fill(t.quickStart, { name: golf.name }) })).toBeInTheDocument();
  });
});

describe('layout', () => {
  it('the menu button opens and closes the navigation on a narrow window', async () => {
    renderApp('/', mockUseCases({ dashboard, backup }));
    const menu = await screen.findByRole('button', { name: new RegExp(he.nav.menu) });
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(menu);
    expect(menu).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(screen.getByRole('link', { name: he.nav.clients }));
    expect(menu).toHaveAttribute('aria-expanded', 'false');
  });

  it('settings: sizes and size sets side by side; an inactive size is a badge next to its label', async () => {
    const sizes: SizeWithUsage[] = [
      { id: uuid(100), label: '8', sortOrder: 1, sizeType: 'numeric', isActive: true, createdAt: T, updatedAt: T, usageCount: 3 },
      { id: uuid(101), label: '10', sortOrder: 2, sizeType: 'numeric', isActive: false, createdAt: T, updatedAt: T, usageCount: 0 },
    ];
    const { container } = renderApp(
      '/settings',
      mockUseCases({ sizes: { list: vi.fn(async () => ok(sizes)) }, sizeSets: { list: vi.fn(async () => ok([])) }, modelTypes: { list: vi.fn(async () => ok([])) }, modelCategories: { list: vi.fn(async () => ok([])) } }),
    );
    const panel = await screen.findByRole('region', { name: he.sizes.title });
    expect(panel.parentElement).toHaveClass('settings-grid');
    expect(container.querySelector('.settings-grid')?.querySelector(`[aria-label="${he.sizeSets.title}"]`)).not.toBeNull();
    const row = (await within(panel).findByText('10')).closest('tr') as HTMLElement;
    expect(within(row).getByText(he.sizes.inactive)).toBeInTheDocument();
    expect(within(panel).getByText(fill(he.sizes.inUse, { count: 3 }))).toBeInTheDocument();
    expect(within(panel).queryByRole('columnheader', { name: he.sizes.columns.status })).not.toBeInTheDocument();
  });
});
