import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PaymentItem, PaymentList } from '../../application/UseCases';
import type { ClientSummary } from '../../ports/repositories/ClientRepository';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { RuntimeCapabilities } from '../../ports/RuntimeCapabilities';
import { appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { err, ok } from '../../shared/Result';
import type { IsoDate, IsoDateTime } from '../../shared/time';
import { formatMoney } from '../features/labels';
import { he } from '../i18n/he';
import { mockUseCases, renderApp, type UseCaseOverrides } from '../testing/renderApp';

// Stage 8א screens with mocked use cases: payments screen, model payments tab, dashboard
// (docs/02 §1, §10, §8.11; BR-21, D-12, D-22; AT-19).

const T = '2026-11-15T10:00:00.000Z' as IsoDateTime;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;
const t = he.payments;

const client = { id: uuid(1), name: 'ארנסטר' } as ClientSummary;
const model = { id: uuid(3), name: 'נייסי', clientId: client.id, seasonId: uuid(2), clientName: 'ארנסטר', seasonName: 'קיץ 27 רוזס', status: 'draft', modelNumber: null, archivedAt: null } as unknown as ModelSummary;

const payment = (n: number, extra: Partial<PaymentItem> = {}): PaymentItem => ({
  id: uuid(100 + n),
  clientId: client.id,
  seasonId: model.seasonId,
  modelId: model.id,
  billingStage: 'model_sample',
  amountMinor: 125050,
  currency: 'ILS',
  chargeDate: '2026-11-01' as IsoDate,
  dueDate: '2026-11-10' as IsoDate,
  paidDate: null,
  status: 'open',
  accountingDocNumber: null,
  accountingDocUrl: null,
  accountingDocFileId: null,
  notes: null,
  createdAt: T,
  updatedAt: T,
  clientName: 'ארנסטר',
  seasonName: 'קיץ 27 רוזס',
  modelName: 'נייסי',
  modelNumber: null,
  accountingDocFile: null,
  overdue: false,
  ...extra,
});

const listOf = (payments: PaymentItem[]): PaymentList => ({
  payments,
  totals: {
    outstanding: [{ currency: 'ILS', amountMinor: 125050, count: 1 }],
    overdue: [{ currency: 'ILS', amountMinor: 125050, count: 1 }],
    paid: [],
  },
});

const base = (payments: NonNullable<UseCaseOverrides['payments']>) =>
  mockUseCases({
    payments,
    clients: { list: vi.fn(async () => ok([client])) },
    seasons: { listByClient: vi.fn(async () => ok([])) },
    models: { list: vi.fn(async () => ok([model])), get: vi.fn(async () => ok(model)) },
  });

describe('payments screen (docs/02 §10)', () => {
  it('shows charges with amount, dates, status and the overdue mark in text; totals per currency', async () => {
    const list = vi.fn(async () => ok(listOf([payment(1, { overdue: true })])));
    renderApp('/payments', base({ list }));

    const row = (await screen.findByText('נייסי')).closest('tr') as HTMLElement;
    expect(within(row).getByText(formatMoney(125050, 'ILS'))).toBeInTheDocument();
    expect(within(row).getByText('10/11/2026')).toBeInTheDocument();
    expect(within(row).getByText(t.overdueBadge)).toBeInTheDocument();
    const totals = screen.getByRole('group', { name: t.totalsLabel });
    expect(within(totals).getAllByText(formatMoney(125050, 'ILS'))).toHaveLength(2);

    await userEvent.click(screen.getByRole('button', { name: t.views.overdue }));
    expect(list).toHaveBeenLastCalledWith({ view: 'overdue' });
  });

  it('a new charge: amount with a comma, shekels by default; server field errors appear next to the field', async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce(err(appError('VALIDATION_FAILED', 'x', { dueDate: 'end_before_start' })))
      .mockResolvedValueOnce(ok(payment(2)));
    renderApp('/payments', base({ list: vi.fn(async () => ok(listOf([]))), create }));

    await userEvent.click(await screen.findByRole('button', { name: t.newPayment }));
    const dialog = screen.getByRole('dialog', { name: t.newPayment });
    await userEvent.selectOptions(within(dialog).getByLabelText(new RegExp(`^${t.fields.clientId}`)), client.name);
    await userEvent.selectOptions(within(dialog).getByLabelText(new RegExp(`^${t.fields.billingStage}`)), he.billingStage.final_delivery);
    await userEvent.type(within(dialog).getByLabelText(new RegExp(`^${t.fields.amount}`)), '1250,5');
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));

    expect(create).toHaveBeenCalledWith(expect.objectContaining({ clientId: client.id, billingStage: 'final_delivery', amount: 1250.5, currency: 'ILS', status: 'open' }));
    expect(await within(dialog).findByText(t.dueBeforeCharge)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));
    expect(await screen.findByText(t.created)).toBeInTheDocument();
  });

  it('mark paid; delete asks first and suggests cancelling', async () => {
    const markPaid = vi.fn(async () => ok(payment(1, { status: 'paid', paidDate: '2026-11-15' as IsoDate })));
    const del = vi.fn(async () => ok(null));
    renderApp('/payments', base({ list: vi.fn(async () => ok(listOf([payment(1)]))), markPaid, delete: del }));

    const name = `נייסי – ${he.billingStage.model_sample}`;
    await userEvent.click(await screen.findByRole('button', { name: `${t.markPaid}: ${name}` }));
    expect(markPaid).toHaveBeenCalledWith(uuid(101));
    expect(await screen.findByText(t.paidDone)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: `${t.delete}: ${name}` }));
    const dialog = screen.getByRole('dialog', { name: t.deleteTitle });
    expect(within(dialog).getByText(t.deleteConfirm)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: t.delete }));
    expect(del).toHaveBeenCalledWith(uuid(101));
    expect(await screen.findByText(t.deleted)).toBeInTheDocument();
  });

  it('document buttons follow the capabilities; opening a link calls the use case', async () => {
    const withLink = payment(1, { accountingDocUrl: 'https://x.co/1', accountingDocNumber: '1001' });
    const openDocument = vi.fn(async () => ok(null));
    const name = `נייסי – ${he.billingStage.model_sample}`;
    const { unmount } = renderApp('/payments', base({ list: vi.fn(async () => ok(listOf([withLink]))), openDocument }), {});
    expect(await screen.findByText('1001')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `${t.openDocument}: ${name}` })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `${t.attachDocument}: ${name}` })).not.toBeInTheDocument();
    unmount();

    const local: Partial<RuntimeCapabilities> = { canOpenLocalFile: true, canPickLocalFile: true };
    renderApp('/payments', base({ list: vi.fn(async () => ok(listOf([withLink]))), openDocument }), local);
    await userEvent.click(await screen.findByRole('button', { name: `${t.openDocument}: ${name}` }));
    expect(openDocument).toHaveBeenCalledWith(uuid(101));
    expect(screen.getByRole('button', { name: `${t.attachDocument}: ${name}` })).toBeInTheDocument();
  });
});

describe('model payments tab (docs/02 §8.11)', () => {
  it('lists the model charges; a new charge has client, season and model fixed', async () => {
    const list = vi.fn(async () => ok(listOf([])));
    renderApp(`/models/${model.id}?tab=payments`, base({ list }));

    expect(await screen.findByText(t.emptyModel)).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith({ modelId: model.id, view: 'all' });
    await userEvent.click(screen.getByRole('button', { name: t.newPayment }));
    const dialog = screen.getByRole('dialog', { name: t.newPayment });
    expect(within(dialog).getByLabelText(new RegExp(`^${t.fields.clientId}`))).toBeDisabled();
    expect(within(dialog).getByLabelText(new RegExp(`^${t.fields.modelId}`))).toBeDisabled();
  });
});

describe('amount format (D-22)', () => {
  it('two decimals, thousands separator and the currency sign, without hidden direction marks', () => {
    expect(formatMoney(125050, 'ILS')).toBe('1,250.50 ₪');
    expect(formatMoney(3000, 'USD')).toBe('30.00 $');
  });
});

describe('dashboard (docs/02 §1)', () => {
  it('shows outstanding and overdue charges with amounts per currency', async () => {
    const getSummary = vi.fn(async () =>
      ok({
        activeClientCount: 2,
        openModelCount: 3,
        outstandingPayments: [
          { currency: 'ILS' as const, amountMinor: 50000, count: 2 },
          { currency: 'USD' as const, amountMinor: 3000, count: 1 },
        ],
        overduePayments: [],
        activeTimer: null,
        awaitingSample: { count: 0, models: [] },
        awaitingCorrections: { count: 0, models: [] },
      }),
    );
    renderApp('/', mockUseCases({ dashboard: { getSummary } }));

    const card = (await screen.findByText(he.dashboard.outstandingPayments)).closest('a') as HTMLElement;
    expect(within(card).getByText('3')).toBeInTheDocument();
    expect(within(card).getByText(formatMoney(50000, 'ILS'))).toBeInTheDocument();
    expect(within(card).getByText(formatMoney(3000, 'USD'))).toBeInTheDocument();
    expect(card).toHaveAttribute('href', '/payments');
    expect((screen.getByText(he.dashboard.overduePayments).closest('a') as HTMLElement).textContent).toContain('0');
  });
});

describe('dashboard (docs/02 §1)', () => {
  it('shows outstanding and overdue charges with amounts per currency', async () => {
    const getSummary = vi.fn(async () =>
      ok({
        activeClientCount: 2,
        openModelCount: 3,
        outstandingPayments: [
          { currency: 'ILS' as const, amountMinor: 50000, count: 2 },
          { currency: 'USD' as const, amountMinor: 3000, count: 1 },
        ],
        overduePayments: [],
        activeTimer: null,
        awaitingSample: { count: 0, models: [] },
        awaitingCorrections: { count: 0, models: [] },
      }),
    );
    renderApp('/', mockUseCases({ dashboard: { getSummary } }));

    const card = (await screen.findByText(he.dashboard.outstandingPayments)).closest('a') as HTMLElement;
    expect(within(card).getByText('3')).toBeInTheDocument();
    expect(within(card).getByText(formatMoney(50000, 'ILS'))).toBeInTheDocument();
    expect(within(card).getByText(formatMoney(3000, 'USD'))).toBeInTheDocument();
    expect(card).toHaveAttribute('href', '/payments');
    expect((screen.getByText(he.dashboard.overduePayments).closest('a') as HTMLElement).textContent).toContain('0');
  });
});
