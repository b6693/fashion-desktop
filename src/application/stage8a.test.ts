import { describe, expect, it } from 'vitest';
import { fromMinor, isOverdue, toMinor, totalsByCurrency, validatePaymentInput } from '../domain/payments/Payment';
import type { IsoDate } from '../shared/time';
import { createUseCases } from './createUseCases';
import { FakeWorkspace } from './testing/fakeWorkspace';
import { FakeClock, InMemoryUnitOfWork, SequentialIds, fakeDiagnostics, silentLogger } from './testing/fakes';
import { failure, value } from './testing/setupUseCases';

// Stage 8א – charges (BR-21, D-12, D-22; docs/02-ui-spec.md §10, §8.11).

const today = '2026-11-15' as IsoDate;

describe('payment rules (domain)', () => {
  it('amounts are whole agorot / cents; more than two decimals, zero or negative are refused', () => {
    expect(toMinor(1250.5)).toBe(125050);
    expect(toMinor(0.1 + 0.2)).toBe(30);
    expect(toMinor(19.999)).toBeNull();
    expect(toMinor(0)).toBeNull();
    expect(toMinor(-5)).toBeNull();
    expect(fromMinor(125050)).toBe(1250.5);
  });

  it('validation: required fields, paid needs a paid date, due date not before charge date, web links only', () => {
    expect(validatePaymentInput({ clientId: '', billingStage: '', amount: null }).errors).toEqual({ clientId: 'required', billingStage: 'required', amount: 'required' });
    const base = { clientId: 'c', billingStage: 'model_sample', amount: 100 };
    expect(validatePaymentInput({ ...base, status: 'paid' }).errors).toEqual({ paidDate: 'required' });
    expect(validatePaymentInput({ ...base, chargeDate: '2026-11-10', dueDate: '2026-11-01' }).errors).toEqual({ dueDate: 'end_before_start' });
    expect(validatePaymentInput({ ...base, accountingDocUrl: 'C:\\invoices\\1.pdf' }).errors).toEqual({ accountingDocUrl: 'invalid_value' });
    expect(validatePaymentInput({ ...base, currency: 'EUR' }).errors).toEqual({ currency: 'invalid_value' });
    expect(validatePaymentInput(base).fields).toMatchObject({ currency: 'ILS', status: 'open', amountMinor: 10000 });
  });

  it('D-22: overdue by due date unless paid or cancelled, or chosen by hand', () => {
    expect(isOverdue({ status: 'open', dueDate: '2026-11-14' as IsoDate }, today)).toBe(true);
    expect(isOverdue({ status: 'ready_to_bill', dueDate: '2026-11-15' as IsoDate }, today)).toBe(false);
    expect(isOverdue({ status: 'paid', dueDate: '2026-01-01' as IsoDate }, today)).toBe(false);
    expect(isOverdue({ status: 'cancelled', dueDate: '2026-01-01' as IsoDate }, today)).toBe(false);
    expect(isOverdue({ status: 'overdue', dueDate: null }, today)).toBe(true);
    expect(isOverdue({ status: 'open', dueDate: null }, today)).toBe(false);
  });

  it('totals per currency, shekels first', () => {
    expect(
      totalsByCurrency([
        { currency: 'USD', amountMinor: 100 },
        { currency: 'ILS', amountMinor: 250 },
        { currency: 'ILS', amountMinor: 50 },
      ]),
    ).toEqual([
      { currency: 'ILS', amountMinor: 300, count: 2 },
      { currency: 'USD', amountMinor: 100, count: 1 },
    ]);
  });
});

const seed = async () => {
  const uow = new InMemoryUnitOfWork();
  const workspace = new FakeWorkspace();
  const clock = new FakeClock('2026-11-15T10:00:00.000Z');
  const useCases = createUseCases({
    uow,
    clock,
    diagnostics: fakeDiagnostics(),
    ids: new SequentialIds(),
    logger: silentLogger,
    appInfo: { name: 'MiddaTova', version: '0.1.0' },
    fileService: workspace,
    dialogService: workspace,
    externalApps: workspace,
    appSettings: workspace,
  });
  const type = value(await useCases.modelTypes.create('סרפן'));
  const client = value(await useCases.clients.create({ name: 'ארנסטר' }));
  const other = value(await useCases.clients.create({ name: 'אורדמן' }));
  const summer = value(await useCases.seasons.create(client.id, { name: 'קיץ 27 רוזס' }));
  const winter = value(await useCases.seasons.create(client.id, { name: 'חורף 27 רוזס' }));
  const otherSeason = value(await useCases.seasons.create(other.id, { name: 'קיץ 27' }));
  const size = value(await useCases.sizes.create({ label: '6', sizeType: 'numeric' }));
  const model = value(
    await useCases.models.create({ clientId: client.id, seasonId: summer.id, name: 'נייסי', modelTypeId: type.id, sizeIds: [size.id], baseSizeId: size.id }),
  );
  return { uow, workspace, clock, useCases, client, other, summer, winter, otherSeason, model };
};

describe('charges (BR-21)', () => {
  it('creates a charge for a model; shekels by default; the list shows names and is newest first', async () => {
    const { useCases, client, summer, model } = await seed();
    const first = value(await useCases.payments.create({ clientId: client.id, seasonId: summer.id, modelId: model.id, billingStage: 'model_sample', amount: 1250.5, chargeDate: '2026-11-01' }));
    value(await useCases.payments.create({ clientId: client.id, billingStage: 'other', amount: 80, currency: 'USD', chargeDate: '2026-11-10' }));

    expect(first).toMatchObject({ amountMinor: 125050, currency: 'ILS', status: 'open', clientName: 'ארנסטר', seasonName: 'קיץ 27 רוזס', modelName: 'נייסי', overdue: false });
    const list = value(await useCases.payments.list({ clientId: client.id }));
    expect(list.payments.map((p) => p.billingStage)).toEqual(['other', 'model_sample']);
    expect(value(await useCases.payments.list({ modelId: model.id })).payments).toHaveLength(1);
  });

  it('the season and the model must belong to the client, and the model to the season', async () => {
    const { useCases, client, other, winter, otherSeason, model } = await seed();
    const base = { billingStage: 'model_sample', amount: 100 };
    expect(failure(await useCases.payments.create({ ...base, clientId: client.id, seasonId: otherSeason.id })).details).toEqual({ seasonId: 'season_not_in_client' });
    expect(failure(await useCases.payments.create({ ...base, clientId: other.id, modelId: model.id })).details).toEqual({ modelId: 'invalid_value' });
    expect(failure(await useCases.payments.create({ ...base, clientId: client.id, seasonId: winter.id, modelId: model.id })).details).toEqual({ modelId: 'invalid_value' });
  });

  it('mark paid fills today; cancel; overdue by due date (D-22) and by hand; totals and quick views', async () => {
    const { useCases, client } = await seed();
    const base = { clientId: client.id, billingStage: 'model_sample' };
    const late = value(await useCases.payments.create({ ...base, amount: 100, dueDate: '2026-11-01' }));
    const byHand = value(await useCases.payments.create({ ...base, amount: 50, status: 'overdue' }));
    const usd = value(await useCases.payments.create({ ...base, amount: 30, currency: 'USD' }));
    const toPay = value(await useCases.payments.create({ ...base, amount: 200, dueDate: '2026-12-01' }));
    const toCancel = value(await useCases.payments.create({ ...base, amount: 999, dueDate: '2026-01-01' }));

    expect(late.overdue).toBe(true);
    expect(byHand.overdue).toBe(true);
    expect(value(await useCases.payments.markPaid(toPay.id))).toMatchObject({ status: 'paid', paidDate: '2026-11-15', overdue: false });
    expect(value(await useCases.payments.cancel(toCancel.id))).toMatchObject({ status: 'cancelled', overdue: false });

    const list = value(await useCases.payments.list({}));
    expect(list.totals).toEqual({
      outstanding: [
        { currency: 'ILS', amountMinor: 15000, count: 2 },
        { currency: 'USD', amountMinor: 3000, count: 1 },
      ],
      overdue: [{ currency: 'ILS', amountMinor: 15000, count: 2 }],
      paid: [{ currency: 'ILS', amountMinor: 20000, count: 1 }],
    });
    expect(value(await useCases.payments.list({ view: 'overdue' })).payments.map((p) => p.id).sort()).toEqual([late.id, byHand.id].sort());
    expect(value(await useCases.payments.list({ view: 'outstanding' })).payments.map((p) => p.id)).toContain(usd.id);
    expect(value(await useCases.payments.list({ view: 'paid' })).payments.map((p) => p.id)).toEqual([toPay.id]);

    const dashboard = value(await useCases.dashboard.getSummary());
    expect(dashboard.overduePayments).toEqual([{ currency: 'ILS', amountMinor: 15000, count: 2 }]);
    expect(dashboard.outstandingPayments).toHaveLength(2);
  });

  it('update keeps the document; delete removes the charge', async () => {
    const { useCases, client } = await seed();
    const payment = value(await useCases.payments.create({ clientId: client.id, billingStage: 'model_sample', amount: 100 }));
    const updated = value(await useCases.payments.update(payment.id, { clientId: client.id, billingStage: 'final_delivery', amount: 120, accountingDocNumber: '1001' }));
    expect(updated).toMatchObject({ billingStage: 'final_delivery', amountMinor: 12000, accountingDocNumber: '1001', createdAt: payment.createdAt });
    value(await useCases.payments.delete(payment.id));
    expect(failure(await useCases.payments.get(payment.id)).code).toBe('NOT_FOUND');
  });

  it('a client, season or model with charges is not deleted (BR-18)', async () => {
    const { useCases, client, summer, model } = await seed();
    value(await useCases.payments.create({ clientId: client.id, seasonId: summer.id, modelId: model.id, billingStage: 'model_sample', amount: 100 }));
    expect(failure(await useCases.models.delete(model.id)).details).toMatchObject({ reason: 'model_has_payments' });
    const emptySeason = value(await useCases.seasons.create(client.id, { name: 'ריקה' }));
    value(await useCases.payments.create({ clientId: client.id, seasonId: emptySeason.id, billingStage: 'other', amount: 10 }));
    expect(failure(await useCases.seasons.delete(emptySeason.id)).details).toMatchObject({ reason: 'season_has_payments' });
    const lonely = value(await useCases.clients.create({ name: 'בודדה' }));
    value(await useCases.payments.create({ clientId: lonely.id, billingStage: 'other', amount: 10 }));
    expect(failure(await useCases.clients.delete(lonely.id)).details).toMatchObject({ reason: 'client_has_payments' });
  });
});

describe('monthly charges (D-42)', () => {
  it('a monthly client is charged without a model, at stage "other", with the month it covers; the month can be cleared', async () => {
    const { useCases, client } = await seed();
    expect(value(await useCases.clients.update(client.id, { name: client.name, billingType: 'monthly' })).billingType).toBe('monthly');
    expect(value(await useCases.clients.get(client.id)).billingType).toBe('monthly');

    const charge = value(await useCases.payments.create({ clientId: client.id, billingStage: 'other', billingMonth: '2026-11', amount: 3000 }));

    expect(charge).toMatchObject({ seasonId: null, modelId: null, billingStage: 'other', billingMonth: '2026-11', clientName: 'ארנסטר', modelName: null });
    expect(value(await useCases.payments.list({ clientId: client.id })).payments.map((p) => p.billingMonth)).toEqual(['2026-11']);
    expect(value(await useCases.payments.update(charge.id, { clientId: client.id, billingStage: 'other', billingMonth: '', amount: 3000 })).billingMonth).toBeNull();
  });

  it('a new client is billed per model; status changes keep the billing type; a month is YYYY-MM with a month 01–12', async () => {
    const { useCases, client, other } = await seed();
    expect(other.billingType).toBe('per_model');
    value(await useCases.clients.update(client.id, { name: client.name, billingType: 'monthly' }));
    expect(value(await useCases.clients.setStatus(client.id, 'inactive')).billingType).toBe('monthly');
    for (const billingMonth of ['2026-13', '2026-00', '11/2026', '2026-1']) {
      expect(failure(await useCases.payments.create({ clientId: client.id, billingStage: 'other', billingMonth, amount: 10 })).details).toEqual({ billingMonth: 'invalid_date' });
    }
  });
});

describe('invoice documents (D-12, D-09)', () => {
  it('a file inside the workspace is linked in place; opening checks it exists; remove keeps the file', async () => {
    const { useCases, workspace, client, uow } = await seed();
    workspace.entries.set('ארנסטר/חשבוניות/1001.pdf', new Uint8Array([1]));
    const payment = value(await useCases.payments.create({ clientId: client.id, billingStage: 'model_sample', amount: 100 }));
    workspace.picks.push('ws:ארנסטר/חשבוניות/1001.pdf');

    expect(value(await useCases.payments.attachDocument(payment.id))).toMatchObject({ accountingDocFile: { storageKey: 'ארנסטר/חשבוניות/1001.pdf', displayName: '1001.pdf' } });
    value(await useCases.payments.openDocument(payment.id));
    expect(workspace.opened).toEqual(['ארנסטר/חשבוניות/1001.pdf']);

    workspace.entries.delete('ארנסטר/חשבוניות/1001.pdf');
    expect(failure(await useCases.payments.openDocument(payment.id))).toMatchObject({ code: 'FILE_NOT_FOUND', details: { name: '1001.pdf' } });
    expect(value(await useCases.payments.removeDocument(payment.id)).accountingDocFile).toBeNull();
    expect(uow.tables.fileReferences.size).toBe(0);
  });

  it('a file from outside is copied into a folder the user picks; cancel changes nothing', async () => {
    const { useCases, workspace, client } = await seed();
    workspace.entries.set('ארנסטר/חשבוניות', null);
    workspace.outside.set('C:/Downloads/inv.pdf', new Uint8Array([1]));
    const payment = value(await useCases.payments.create({ clientId: client.id, billingStage: 'model_sample', amount: 100 }));
    workspace.picks.push('C:/Downloads/inv.pdf', null, 'C:/Downloads/inv.pdf', 'ws:ארנסטר/חשבוניות');

    expect(value(await useCases.payments.attachDocument(payment.id))).toBeNull();
    expect(value(await useCases.payments.attachDocument(payment.id))?.accountingDocFile?.storageKey).toBe('ארנסטר/חשבוניות/inv.pdf');
    expect(workspace.outside.has('C:/Downloads/inv.pdf')).toBe(true);
  });

  it('without a file the link opens in the browser; with neither – a clear message', async () => {
    const { useCases, workspace, client } = await seed();
    const withLink = value(await useCases.payments.create({ clientId: client.id, billingStage: 'model_sample', amount: 100, accountingDocUrl: 'https://example.com/inv/12' }));
    const without = value(await useCases.payments.create({ clientId: client.id, billingStage: 'model_sample', amount: 100 }));
    value(await useCases.payments.openDocument(withLink.id));
    expect(workspace.opened).toEqual(['https://example.com/inv/12']);
    expect(failure(await useCases.payments.openDocument(without.id)).details).toEqual({ reason: 'payment_without_document' });
  });
});
