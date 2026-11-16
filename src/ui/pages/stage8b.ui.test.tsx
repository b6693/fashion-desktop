import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { DashboardSummary, TimeEntryList } from '../../application/UseCases';
import type { TimeEntry } from '../../domain/timeEntries/TimeEntry';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { ActiveTimeEntry } from '../../ports/repositories/TimeEntryRepository';
import { appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { err, ok } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { formatDuration, formatTime, fromLocalInput, toLocalInput } from '../lib/format';
import { mockUseCases, renderApp, type UseCaseOverrides } from '../testing/renderApp';

// Stage 8ב screens with mocked use cases: timer button, time entries tab, dashboard
// (docs/02 §1, §8, §8.12; BR-22, D-21, D-25).

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;
const iso = (value: string) => new Date(value).toISOString() as IsoDateTime;
const START = iso('2026-11-15T08:00');
const model = { id: uuid(3), name: 'נייסי', clientId: uuid(1), seasonId: uuid(2), clientName: 'ארנסטר', seasonName: 'קיץ 27', status: 'draft', modelNumber: null, archivedAt: null } as unknown as ModelSummary;

const entry = (n: number, extra: Partial<TimeEntry> = {}): TimeEntry => ({
  id: uuid(100 + n),
  modelId: model.id,
  startedAt: START,
  endedAt: iso('2026-11-15T09:25'),
  durationMinutes: 85,
  workType: 'drafting',
  note: null,
  createdAt: START,
  updatedAt: START,
  ...extra,
});
const active = (modelId: string, modelName: string): ActiveTimeEntry => ({ ...entry(9, { endedAt: null, durationMinutes: null }), modelId: modelId as Uuid, modelName, clientName: 'ארנסטר' });

const open = (tab: string, timeEntries: UseCaseOverrides['timeEntries']) =>
  renderApp(`/models/${model.id}?tab=${tab}`, mockUseCases({ models: { get: vi.fn(async () => ok(model)) }, files: { coverImage: vi.fn(async () => ok(null)) }, ...(timeEntries ? { timeEntries } : {}) }));

describe('local time helpers', () => {
  it('durations as h:mm; datetime-local values round-trip through UTC', () => {
    expect(formatDuration(85)).toBe('1:25');
    expect(formatDuration(5)).toBe('0:05');
    expect(toLocalInput(START)).toBe('2026-11-15T08:00');
    expect(fromLocalInput('2026-11-15T08:00')).toBe(START);
    expect(fromLocalInput('')).toBeNull();
  });
});

describe('timer in the model header (D-21, AT-19)', () => {
  it('start, then "running since" with stop; stop reports the added time', async () => {
    const activeFn = vi.fn().mockResolvedValueOnce(ok(null)).mockResolvedValue(ok(active(model.id, model.name)));
    const start = vi.fn(async () => ok(entry(9, { endedAt: null, durationMinutes: null })));
    const stop = vi.fn(async () => ok(entry(9)));
    open('general', { active: activeFn, start, stop });

    await userEvent.click(await screen.findByRole('button', { name: he.timer.start }));
    expect(start).toHaveBeenCalledWith(model.id, { stopOther: false });
    expect(await screen.findByText(fill(he.timer.runningSince, { time: formatTime(START) }))).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: he.timer.stop }));
    expect(stop).toHaveBeenCalled();
    expect(await screen.findByText(fill(he.timer.stopped, { duration: '1:25' }))).toBeInTheDocument();
  });

  it('a timer on another model: a dialog with its name; "stop there and start here" starts with stopOther', async () => {
    const start = vi
      .fn()
      .mockResolvedValueOnce(err(appError('VALIDATION_FAILED', 'x', { reason: 'timer_running_elsewhere', text: 'גולף', modelId: uuid(4) })))
      .mockResolvedValueOnce(ok(entry(9, { endedAt: null, durationMinutes: null })));
    open('general', { active: vi.fn(async () => ok(active(uuid(4), 'גולף'))), start });

    await userEvent.click(await screen.findByRole('button', { name: he.timer.start }));
    const dialog = screen.getByRole('dialog', { name: he.timer.elsewhereTitle });
    expect(within(dialog).getByText(fill(he.timer.elsewhere, { name: 'גולף' }))).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: he.timer.openOther })).toHaveAttribute('href', `/models/${uuid(4)}`);
    await userEvent.click(within(dialog).getByRole('button', { name: he.timer.stopAndStart }));
    expect(start).toHaveBeenLastCalledWith(model.id, { stopOther: true });
    expect(await screen.findByText(he.timer.started)).toBeInTheDocument();
  });
});

describe('time entries tab (docs/02 §8.12)', () => {
  const list = (entries: TimeEntry[], totalMinutes: number): TimeEntryList => ({ entries, totalMinutes, active: null });

  it('shows the total, the entries with duration and work type; the running one is marked active', async () => {
    open('timeEntries', {
      active: vi.fn(async () => ok(null)),
      list: vi.fn(async () => ok(list([entry(2, { endedAt: null, durationMinutes: null, workType: 'sample' }), entry(1)], 85))),
    });
    expect(await screen.findByText(fill(he.timeEntries.total, { duration: '1:25' }))).toBeInTheDocument();
    expect(screen.getByText(he.timeEntries.active)).toBeInTheDocument();
    expect(screen.getByText(he.workType.sample)).toBeInTheDocument();
    expect(screen.getByText(he.workType.drafting)).toBeInTheDocument();
  });

  it('adds a manual entry in local time with a work type; a server error appears next to the end time', async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce(err(appError('VALIDATION_FAILED', 'x', { endedAt: 'end_before_start' })))
      .mockResolvedValueOnce(ok(entry(1)));
    open('timeEntries', { active: vi.fn(async () => ok(null)), list: vi.fn(async () => ok(list([], 0))), create });

    await userEvent.click(await screen.findByRole('button', { name: he.timeEntries.add }));
    const dialog = screen.getByRole('dialog', { name: he.timeEntries.addTitle });
    await userEvent.type(within(dialog).getByLabelText(new RegExp(`^${he.timeEntries.fields.startedAt}`)), '2026-11-15T08:00');
    await userEvent.type(within(dialog).getByLabelText(new RegExp(`^${he.timeEntries.fields.endedAt}`)), '2026-11-15T09:25');
    await userEvent.selectOptions(within(dialog).getByLabelText(he.timeEntries.fields.workType), he.workType.grading);
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));

    expect(create).toHaveBeenCalledWith(model.id, { startedAt: START, endedAt: iso('2026-11-15T09:25'), workType: 'grading', note: '' });
    expect(await within(dialog).findByText(he.timeEntries.endBeforeStart)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));
    expect(await screen.findByText(he.timeEntries.added)).toBeInTheDocument();
  });

  it('editing the running entry has no end field; delete asks first', async () => {
    const running = entry(2, { endedAt: null, durationMinutes: null });
    const del = vi.fn(async () => ok(null));
    open('timeEntries', { active: vi.fn(async () => ok(null)), list: vi.fn(async () => ok(list([running], 0))), delete: del });

    const row = (await screen.findByText(he.timeEntries.active)).closest('tr') as HTMLElement;
    await userEvent.click(within(row).getByRole('button', { name: new RegExp(`^${he.timeEntries.edit}`) }));
    const dialog = screen.getByRole('dialog', { name: he.timeEntries.editTitle });
    expect(within(dialog).queryByLabelText(new RegExp(`^${he.timeEntries.fields.endedAt}`))).not.toBeInTheDocument();
    expect(within(dialog).getByText(he.timeEntries.runningHint)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.cancel }));

    await userEvent.click(within(row).getByRole('button', { name: new RegExp(`^${he.timeEntries.delete}`) }));
    await userEvent.click(within(screen.getByRole('dialog', { name: he.timeEntries.deleteTitle })).getByRole('button', { name: he.timeEntries.delete }));
    expect(del).toHaveBeenCalledWith(running.id);
  });
});

describe('dashboard – work (docs/02 §1)', () => {
  it('shows the running timer with a link and stop, and the waiting models', async () => {
    const summary: DashboardSummary = {
      activeClientCount: 1,
      openModelCount: 2,
      outstandingPayments: [],
      overduePayments: [],
      activeTimer: active(model.id, model.name),
      awaitingSample: { count: 6, models: [{ id: uuid(5), name: 'חצאית', clientName: 'אורדמן' }] },
      awaitingCorrections: { count: 0, models: [] },
    };
    const stop = vi.fn(async () => ok(entry(9)));
    renderApp('/', mockUseCases({ dashboard: { getSummary: vi.fn(async () => ok(summary)) }, timeEntries: { stop } }));

    const timer = await screen.findByRole('region', { name: he.dashboard.activeTimer });
    expect(within(timer).getByRole('link', { name: 'נייסי' })).toHaveAttribute('href', `/models/${model.id}`);
    const waiting = screen.getByRole('region', { name: he.dashboard.awaitingSample });
    expect(within(waiting).getByRole('link', { name: 'חצאית' })).toBeInTheDocument();
    expect(within(waiting).getByText(fill(he.dashboard.more, { count: 5 }))).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: he.dashboard.awaitingCorrections })).not.toBeInTheDocument();
    await userEvent.click(within(timer).getByRole('button', { name: he.dashboard.stopTimer }));
    expect(stop).toHaveBeenCalled();
  });
});
