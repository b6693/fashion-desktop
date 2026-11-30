import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { DashboardSummary, TimeEntryList } from '../../application/UseCases';
import type { TimeEntry } from '../../domain/timeEntries/TimeEntry';
import type { ClientSummary } from '../../ports/repositories/ClientRepository';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { ActiveTimeEntry } from '../../ports/repositories/TimeEntryRepository';
import { appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { err, ok } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { formatDuration, formatTime, fromLocalInput, toLocalInput } from '../lib/format';
import { workPeriodRange } from '../lib/workPeriod';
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

describe('hours columns in the client and model lists (D-44)', () => {
  const client = { id: uuid(1), name: 'ארנסטר', contactName: null, phone: null, email: null, notes: null, status: 'active', billingType: 'per_model', seasonCount: 1, modelCount: 2, openModelCount: 2 } as unknown as ClientSummary;
  const quiet = { ...client, id: uuid(5), name: 'אורדמן' } as ClientSummary;
  const thisMonth = workPeriodRange({ period: 'month', from: '', to: '' });

  it('clients: hours of this month by default; "–" without time; another period reloads', async () => {
    const totals = vi.fn(async () => ok({ byModel: {}, byClient: { [client.id]: 135 } }));
    renderApp('/clients', mockUseCases({ clients: { list: vi.fn(async () => ok([client, quiet])) }, timeEntries: { totals } }));

    const row = (await screen.findByRole('link', { name: client.name })).closest('tr') as HTMLElement;
    expect(screen.getByRole('columnheader', { name: he.workTime.column })).toHaveAttribute('title', he.workTime.hint);
    expect(await within(row).findByText('2:15')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: quiet.name }).closest('tr') as HTMLElement).getByText(he.workTime.none)).toBeInTheDocument();
    expect(totals).toHaveBeenCalledWith(thisMonth);

    await userEvent.selectOptions(screen.getByLabelText(he.workTime.period), he.workTime.periods.all);
    expect(totals).toHaveBeenLastCalledWith({ from: null, to: null });
  });

  it('a date range: both dates, the last one included; a reversed range says why and loads nothing', async () => {
    const totals = vi.fn(async () => ok({ byModel: {}, byClient: {} }));
    renderApp('/clients', mockUseCases({ clients: { list: vi.fn(async () => ok([client])) }, timeEntries: { totals } }));

    await userEvent.selectOptions(await screen.findByLabelText(he.workTime.period), he.workTime.periods.range);
    fireEvent.change(screen.getByLabelText(he.workTime.from), { target: { value: '2026-11-15' } });
    fireEvent.change(screen.getByLabelText(he.workTime.to), { target: { value: '2026-11-01' } });
    expect(await screen.findByText(he.workTime.rangeInvalid)).toBeInTheDocument();
    const calls = totals.mock.calls.length;
    fireEvent.change(screen.getByLabelText(he.workTime.to), { target: { value: '2026-11-20' } });
    await waitFor(() => expect(totals).toHaveBeenLastCalledWith(workPeriodRange({ period: 'range', from: '2026-11-15', to: '2026-11-20' })));
    expect(totals.mock.calls.length).toBe(calls + 1);
  });

  it('models: hours per model in the chosen period', async () => {
    const totals = vi.fn(async () => ok({ byModel: { [model.id]: 85 }, byClient: {} }));
    renderApp('/models', mockUseCases({ models: { list: vi.fn(async () => ok([model])) }, clients: { list: vi.fn(async () => ok([])) }, timeEntries: { totals, active: vi.fn(async () => ok(null)) } }));

    const row = (await screen.findByRole('link', { name: model.name })).closest('tr') as HTMLElement;
    expect(await within(row).findByText('1:25')).toBeInTheDocument();
    expect(totals).toHaveBeenCalledWith(thisMonth);
  });
});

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

describe('home page – hours this month (docs/02 §1, D-44)', () => {
  const summary: DashboardSummary = {
    activeClientCount: 1,
    openModelCount: 0,
    outstandingPayments: [],
    overduePayments: [],
    activeTimer: null,
    awaitingSample: { count: 0, models: [] },
    awaitingCorrections: { count: 0, models: [] },
  };
  const names = ['ארנסטר', 'אורדמן', 'רוזס', 'ליה', 'מאיה', 'נועה', 'שירה'];
  const clients = names.map((name, i) => ({ id: uuid(50 + i), name }) as unknown as ClientSummary);
  const month = workPeriodRange({ period: 'month', from: '', to: '' });
  const lastMonth = workPeriodRange({ period: 'lastMonth', from: '', to: '' });
  const home = (byClientThisMonth: Record<string, number>) => {
    const totals = vi.fn(async (range: { from: string | null }) =>
      ok({ byModel: {}, byClient: range.from === month?.from ? byClientThisMonth : { [uuid(50)]: 600 } }),
    );
    renderApp('/', mockUseCases({ dashboard: { getSummary: vi.fn(async () => ok(summary)) }, clients: { list: vi.fn(async () => ok(clients)) }, timeEntries: { totals } }));
    return totals;
  };

  it('is called "home page" in the menu and the heading', async () => {
    home({});
    expect(await screen.findByRole('heading', { level: 1, name: he.nav.dashboard })).toHaveTextContent('דף הבית');
    expect(screen.getByRole('link', { name: 'דף הבית' })).toBeInTheDocument();
  });

  it('the total of this month, last month beside it, and a client pie: five slices largest first and grey "others", with a legend', async () => {
    const byClient = Object.fromEntries(clients.map((c, i) => [c.id, (i + 1) * 30])); // 30 … 210 minutes
    const totals = home(byClient);

    const widget = await screen.findByRole('region', { name: he.dashboard.workHours.title });
    expect(await within(widget).findByText('14:00')).toBeInTheDocument(); // 840 minutes
    expect(within(widget).getByText(fill(he.dashboard.workHours.lastMonth, { duration: '10:00' }))).toBeInTheDocument();
    expect(totals).toHaveBeenCalledWith(month);
    expect(totals).toHaveBeenCalledWith(lastMonth);

    // The pie: one slice per legend row, its name, time and share in the slice tooltip and the image name.
    const pie = within(widget).getByRole('img', { name: new RegExp(`^${he.dashboard.workHours.byClient}`) });
    const slices = pie.querySelectorAll('path');
    expect(slices).toHaveLength(6);
    expect(slices[0]?.querySelector('title')?.textContent).toBe('שירה: 3:30 (25%)');
    expect(slices[0]).toHaveAttribute('fill', 'var(--chart-series-1)');
    expect(slices[5]).toHaveAttribute('fill', 'var(--chart-other)');

    const rows = within(within(widget).getByRole('list', { name: he.dashboard.workHours.byClient })).getAllByRole('listitem');
    expect(rows.slice(0, 5).map((r) => within(r).getByRole('link').textContent)).toEqual(['שירה', 'נועה', 'מאיה', 'ליה', 'רוזס']);
    expect(within(rows[0] as HTMLElement).getByText('3:30')).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText('25%')).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByRole('link')).toHaveAttribute('href', `/clients/${uuid(56)}`);
    expect(within(rows[5] as HTMLElement).getByText(fill(he.dashboard.workHours.othersCount, { count: 2 }))).toBeInTheDocument();
    expect(within(rows[5] as HTMLElement).getByText('1:30')).toBeInTheDocument(); // 30 + 60 minutes
    expect(within(widget).getByRole('link', { name: he.dashboard.workHours.toClients })).toHaveAttribute('href', '/clients');
  });

  it('one client: a whole circle', async () => {
    home({ [uuid(50)]: 45 });
    const pie = await screen.findByRole('img', { name: new RegExp(`^${he.dashboard.workHours.byClient}`) });
    expect(pie.querySelectorAll('path')).toHaveLength(0);
    expect(pie.querySelector('circle title')?.textContent).toBe('ארנסטר: 0:45 (100%)');
  });

  it('no hours this month: 0:00 and a short note instead of the pie', async () => {
    home({});
    const widget = await screen.findByRole('region', { name: he.dashboard.workHours.title });
    expect(await within(widget).findByText('0:00')).toBeInTheDocument();
    expect(within(widget).getByText(he.dashboard.workHours.none)).toBeInTheDocument();
    expect(within(widget).queryByRole('img')).not.toBeInTheDocument();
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
