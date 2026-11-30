import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Client } from '../../domain/clients/Client';
import type { ClientSummary } from '../../ports/repositories/ClientRepository';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { SeasonSummary } from '../../ports/repositories/SeasonRepository';
import type { LookupItemWithUsage } from '../../ports/repositories/LookupRepository';
import { appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { err, ok, type Result } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import { he } from '../i18n/he';
import { mockUseCases, renderApp } from '../testing/renderApp';

const T = '2026-10-20T08:00:00.000Z' as IsoDateTime;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;

const client: ClientSummary = {
  id: uuid(1),
  name: 'לקוחה א',
  contactName: null,
  phone: null,
  email: null,
  notes: null,
  status: 'active',
  billingType: 'per_model',
  createdAt: T,
  updatedAt: T,
  seasonCount: 1,
  modelCount: 1,
  openModelCount: 1,
};

const season: SeasonSummary = {
  id: uuid(2),
  clientId: client.id,
  name: 'חורף 2027',
  code: 'FW-27',
  year: 2027,
  status: 'active',
  startDate: null,
  endDate: null,
  createdAt: T,
  updatedAt: T,
  clientName: client.name,
  modelCount: 1,
};

const model: ModelSummary = {
  id: uuid(3),
  clientId: client.id,
  seasonId: season.id,
  name: 'סרפן בנות',
  modelNumber: '1001',
  status: 'draft',
  modelTypeId: uuid(4),
  categoryId: null,
  sourceType: 'scratch',
  sourceMasterModelId: null,
  sourceModelId: null,
  initialSizeSetId: null,
  baseSizeId: null,
  notes: null,
  archivedAt: null,
  createdAt: T,
  updatedAt: T,
  clientName: client.name,
  seasonName: season.name,
  modelTypeName: 'סרפן',
  categoryName: null,
  initialSizeSetName: null,
  baseSizeLabel: null,
  firstSizeLabel: null,
  lastSizeLabel: null,
  activeSizeCount: 0,
  sourceMasterName: null,
  sourceMasterVersion: null,
  sourceModelName: null,
};

const sarafan: LookupItemWithUsage = { id: uuid(4), name: 'סרפן', sortOrder: 1, isActive: true, createdAt: T, updatedAt: T, usageCount: 1 };

/** A promise the test resolves later – to observe the "submitting" state. */
const deferred = <T,>() => {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

describe('clients screen (docs/02 §2)', () => {
  it('shows the empty state with a "new client" action', async () => {
    renderApp('/clients', mockUseCases({ clients: { list: vi.fn(async () => ok([])) } }));

    expect(await screen.findByText(he.clients.empty)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: he.clients.newClient }).length).toBeGreaterThan(0);
  });

  it('shows a load error with retry', async () => {
    const list = vi.fn().mockResolvedValueOnce(err(appError('DB_ERROR', 'x'))).mockResolvedValueOnce(ok([client]));
    renderApp('/clients', mockUseCases({ clients: { list }, timeEntries: { totals: vi.fn(async () => ok({ byModel: {}, byClient: {} })) } }));

    expect(await screen.findByRole('alert')).toHaveTextContent(he.errors.DB_ERROR);
    await userEvent.click(screen.getByRole('button', { name: he.app.retry }));

    expect(await screen.findByRole('link', { name: client.name })).toBeInTheDocument();
  });

  it('new client form: required name shown next to the field, save disabled while submitting', async () => {
    const pending = deferred<Result<Client>>();
    const create = vi.fn().mockReturnValueOnce(pending.promise);
    renderApp('/clients?new=1', mockUseCases({ clients: { list: vi.fn(async () => ok([])), create } }));

    const dialog = await screen.findByRole('dialog', { name: he.clients.newClient });
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));

    expect(within(dialog).getByRole('button', { name: he.app.saving })).toBeDisabled();
    pending.resolve(err(appError('VALIDATION_FAILED', 'x', { name: 'required' })));

    const nameInput = await within(dialog).findByLabelText(new RegExp(he.clients.fields.name));
    await waitFor(() => expect(nameInput).toHaveAttribute('aria-invalid', 'true'));
    expect(nameInput).toHaveAccessibleDescription(he.fieldErrors.required);
    expect(within(dialog).getByRole('button', { name: he.app.save })).toBeEnabled();
  });

  it('shows the duplicate-name message from the spec (D-28)', async () => {
    const create = vi.fn(async () => err(appError('VALIDATION_FAILED', 'x', { name: 'duplicate' })));
    renderApp('/clients?new=1', mockUseCases({ clients: { list: vi.fn(async () => ok([])), create } }));

    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(new RegExp(he.clients.fields.name)), 'לקוחה א');
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));

    expect(await within(dialog).findByText(he.duplicateMessages.client)).toBeInTheDocument();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: 'לקוחה א', status: 'active' }));
  });
});

describe('client card (docs/02 §3)', () => {
  it('shows seasons and models, and disables delete when the client has seasons (BR-18)', async () => {
    renderApp(
      `/clients/${client.id}`,
      mockUseCases({
        clients: { get: vi.fn(async () => ok(client)) },
        seasons: { listByClient: vi.fn(async () => ok([season])) },
        models: { list: vi.fn(async () => ok([model])) },
      }),
    );

    expect(await screen.findByRole('heading', { level: 1, name: client.name })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: season.name })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: model.name })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: he.app.delete })).toBeDisabled();
    expect(screen.getByText(he.clients.deleteBlocked)).toBeInTheDocument();
  });
});

describe('new model (docs/02 §7, AT-02)', () => {
  it('shows field errors next to name and type when they are missing (wizard step 1)', async () => {
    const create = vi.fn();
    renderApp(
      `/models/new?clientId=${client.id}&seasonId=${season.id}`,
      mockUseCases({
        clients: { list: vi.fn(async () => ok([client])) },
        seasons: { listByClient: vi.fn(async () => ok([season])) },
        modelTypes: { list: vi.fn(async () => ok([sarafan])) },
        modelCategories: { list: vi.fn(async () => ok([])) },
        models: { create },
      }),
    );

    await screen.findByRole('option', { name: season.name });
    await userEvent.click(screen.getByRole('button', { name: he.wizard.next }));

    expect(await screen.findByLabelText(new RegExp(`^${he.models.fields.name}`))).toHaveAccessibleDescription(he.fieldErrors.required);
    expect(screen.getByLabelText(new RegExp(`^${he.models.fields.modelTypeId}`))).toHaveAccessibleDescription(he.fieldErrors.required);
    expect(screen.getByLabelText(new RegExp(`^${he.models.fields.seasonId}`))).not.toHaveAccessibleDescription(he.fieldErrors.required);
    expect(create).not.toHaveBeenCalled();
  });
});

describe('model card (docs/02 §8, D-23)', () => {
  it('shows the general tab, every tab enabled (stage 8ג), and archives the model', async () => {
    const archive = vi.fn(async () => ok({ ...model, archivedAt: T }));
    const get = vi.fn().mockResolvedValueOnce(ok(model)).mockResolvedValue(ok({ ...model, archivedAt: T }));
    renderApp(`/models/${model.id}`, mockUseCases({ models: { get, archive } }));

    expect(await screen.findByRole('heading', { level: 1, name: /סרפן בנות/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: he.models.tabs.general })).toHaveAttribute('aria-selected', 'true');
    for (const tab of screen.getAllByRole('tab')) expect(tab).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: he.models.archive }));

    expect(archive).toHaveBeenCalledWith(model.id);
    expect(await screen.findByText(he.models.archivedNotice)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: he.models.unarchive })).toBeInTheDocument();
  });
});

describe('settings → value lists (D-25)', () => {
  it('lists values with usage and explains why a used value cannot be deleted', async () => {
    const remove = vi.fn(async () => err(appError('CONFLICT_FOREIGN_KEY', 'x', { reason: 'lookup_in_use', count: 1 })));
    renderApp(
      '/settings',
      mockUseCases({
        modelTypes: { list: vi.fn(async () => ok([sarafan])), delete: remove },
        modelCategories: { list: vi.fn(async () => ok([])) },
      }),
    );

    const types = await screen.findByRole('region', { name: he.lookups.modelTypes });
    expect(await within(types).findByText(sarafan.name)).toBeInTheDocument();
    await userEvent.click(within(types).getByRole('button', { name: he.app.delete }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: he.app.delete }));

    expect(await screen.findByText(he.lookups.deleteBlocked)).toBeInTheDocument();
  });
});

describe('dashboard (stage 1)', () => {
  it('shows active clients and open models', async () => {
    renderApp('/', mockUseCases({ dashboard: { getSummary: vi.fn(async () => ok({ activeClientCount: 2, openModelCount: 5, outstandingPayments: [], overduePayments: [], activeTimer: null, awaitingSample: { count: 0, models: [] }, awaitingCorrections: { count: 0, models: [] } })) } }));

    expect(await screen.findByText(he.dashboard.activeClients)).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
  });
});
