import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ModelProductFile, ProductFileDetail } from '../../application/UseCases';
import type { ClientSummary } from '../../ports/repositories/ClientRepository';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { ProductFileModelView, ProductFileSummary } from '../../ports/repositories/ProductFileRepository';
import type { RuntimeCapabilities } from '../../ports/RuntimeCapabilities';
import type { SeasonSummary } from '../../ports/repositories/SeasonRepository';
import { appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { err, ok } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { mockUseCases, renderApp } from '../testing/renderApp';

// Stage 8ג screens with mocked use cases: product files list and card, the model tab (docs/02 §14, §8.10; D-06, D-09).

const T = '2026-11-16T08:00:00.000Z' as IsoDateTime;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;
const t = he.productFiles;
const LOCAL: Partial<RuntimeCapabilities> = { canOpenLocalFile: true, canOpenLocalFolder: true, canPickLocalFile: true, canPickLocalFolder: true };

const client = { id: uuid(1), name: 'ארנסטר' } as ClientSummary;
const season = { id: uuid(2), name: 'קיץ 27 רוזס', clientId: client.id } as SeasonSummary;
const model = (n: number, name: string) =>
  ({ id: uuid(n), name, clientId: client.id, seasonId: season.id, clientName: client.name, seasonName: season.name, status: 'draft', modelNumber: null, archivedAt: null }) as unknown as ModelSummary;
const nicey = model(3, 'נייסי');
const golf = model(4, 'גולף');

const pf: ProductFileSummary = {
  id: uuid(10),
  clientId: client.id,
  seasonId: season.id,
  name: 'תיק קיץ',
  status: 'active',
  notes: null,
  folderFileReferenceId: null,
  createdAt: T,
  updatedAt: T,
  clientName: client.name,
  seasonName: season.name,
  modelCount: 1,
  folder: null,
};
const link = (m: ModelSummary, sortOrder: number): ProductFileModelView => ({
  id: uuid(100 + sortOrder),
  productFileId: pf.id,
  modelId: m.id,
  sortOrder,
  createdAt: T,
  updatedAt: T,
  modelName: m.name,
  modelNumber: null,
  modelStatus: 'draft',
});
const detail = (extra: Partial<ProductFileDetail> = {}): ProductFileDetail => ({ productFile: pf, models: [link(nicey, 1)], files: [], folderMissing: false, workspaceSet: true, ...extra });

describe('product files list (docs/02 §14)', () => {
  it('lists product files with season and model count; a new one opens its card', async () => {
    const create = vi.fn(async () => ok({ ...pf, id: uuid(11), name: 'תיק חדש', modelCount: 0 }));
    const { router } = renderApp(
      '/product-files',
      mockUseCases({
        productFiles: { list: vi.fn(async () => ok([pf])), create },
        clients: { list: vi.fn(async () => ok([client])) },
        seasons: { listByClient: vi.fn(async () => ok([season])) },
      }),
    );
    const row = (await screen.findByRole('link', { name: 'תיק קיץ' })).closest('tr') as HTMLElement;
    expect(within(row).getByText(season.name)).toBeInTheDocument();
    expect(within(row).getByText('1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: he.nav.productFiles })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: t.newProductFile }));
    const dialog = screen.getByRole('dialog', { name: t.newProductFile });
    await userEvent.selectOptions(within(dialog).getByLabelText(new RegExp(`^${t.fields.clientId}`)), client.name);
    await userEvent.selectOptions(await within(dialog).findByLabelText(new RegExp(`^${t.fields.seasonId}`)), season.name);
    await userEvent.type(within(dialog).getByLabelText(new RegExp(`^${t.fields.name}`)), 'תיק חדש');
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));
    expect(create).toHaveBeenCalledWith({ clientId: client.id, seasonId: season.id, name: 'תיק חדש', status: 'draft', notes: '' });
    expect(router.state.location.pathname).toBe(`/product-files/${uuid(11)}`);
  });
});

describe('product file card (docs/02 §14)', () => {
  it('shows the models in order; adds a model of the season; a model in another file shows its name', async () => {
    const addModel = vi.fn().mockResolvedValueOnce(err(appError('VALIDATION_FAILED', 'x', { reason: 'model_in_other_product_file', text: 'תיק אחר' })));
    renderApp(
      `/product-files/${pf.id}`,
      mockUseCases({ productFiles: { get: vi.fn(async () => ok(detail())), addModel }, models: { list: vi.fn(async () => ok([nicey, golf])) } }),
      LOCAL,
    );
    const models = await screen.findByRole('region', { name: t.modelsTitle });
    expect(within(models).getByRole('link', { name: 'נייסי' })).toBeInTheDocument();
    const select = await within(models).findByLabelText(t.addModel);
    expect(within(select).queryByRole('option', { name: 'נייסי' })).not.toBeInTheDocument();
    await userEvent.selectOptions(select, 'גולף');
    await userEvent.click(within(models).getByRole('button', { name: t.addModel }));
    expect(addModel).toHaveBeenCalledWith(pf.id, golf.id);
    expect(await within(models).findByText(fill(he.rules.model_in_other_product_file, { text: 'תיק אחר' }))).toBeInTheDocument();
  });

  it('links a folder and files; a missing file is marked; nothing to change without a workspace', async () => {
    const withFiles = detail({
      productFile: { ...pf, folder: { id: uuid(20), storageProvider: 'local', storageKey: 'ארנסטר/מוכן', displayName: 'מוכן', fileType: 'folder', mimeType: null, sizeBytes: null, createdAt: T, updatedAt: T } },
      files: [
        {
          id: uuid(30),
          productFileId: pf.id,
          fileReferenceId: uuid(31),
          createdAt: T,
          updatedAt: T,
          reference: { id: uuid(31), storageProvider: 'local', storageKey: 'ארנסטר/מוכן/נייסי.pdf', displayName: 'נייסי.pdf', fileType: 'pdf', mimeType: null, sizeBytes: 10, createdAt: T, updatedAt: T },
          missing: true,
        },
      ],
    });
    const openFolder = vi.fn(async () => ok(null));
    const { unmount } = renderApp(`/product-files/${pf.id}`, mockUseCases({ productFiles: { get: vi.fn(async () => ok(withFiles)), openFolder }, models: { list: vi.fn(async () => ok([])) } }), LOCAL);
    const files = await screen.findByRole('region', { name: t.filesTitle });
    expect(within(files).getByText('ארנסטר/מוכן')).toBeInTheDocument();
    expect(within(files).getByText(he.files.missing)).toBeInTheDocument();
    expect(within(files).queryByRole('button', { name: `${t.open}: נייסי.pdf` })).not.toBeInTheDocument();
    await userEvent.click(within(files).getByRole('button', { name: t.openFolder }));
    expect(openFolder).toHaveBeenCalledWith(pf.id);
    unmount();

    renderApp(`/product-files/${pf.id}`, mockUseCases({ productFiles: { get: vi.fn(async () => ok(detail({ workspaceSet: false }))) }, models: { list: vi.fn(async () => ok([])) } }), LOCAL);
    expect(await screen.findByText(t.noWorkspace, { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.attach })).not.toBeInTheDocument();
  });
});

describe('model tab – product file (docs/02 §8.10, D-06)', () => {
  const openTab = (forModel: ModelProductFile, extra: Parameters<typeof mockUseCases>[0] = {}) =>
    renderApp(
      `/models/${nicey.id}?tab=productFile`,
      mockUseCases({
        models: { get: vi.fn(async () => ok(nicey)) },
        files: { coverImage: vi.fn(async () => ok(null)) },
        timeEntries: { active: vi.fn(async () => ok(null)) },
        ...extra,
        productFiles: { forModel: vi.fn(async () => ok(forModel)), ...extra.productFiles },
      }),
    );

  it('a linked model shows its product file and the other models; remove', async () => {
    const removeModel = vi.fn(async () => ok([]));
    openTab({ productFile: pf, models: [link(nicey, 1), link(golf, 2)], candidates: [] }, { productFiles: { removeModel } });
    expect(await screen.findByRole('link', { name: 'תיק קיץ' })).toHaveAttribute('href', `/product-files/${pf.id}`);
    expect(screen.getByRole('link', { name: 'גולף' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.remove }));
    expect(removeModel).toHaveBeenCalledWith(pf.id, nicey.id);
  });

  it('an unlinked model chooses a product file of its season, or creates one with client and season fixed', async () => {
    const addModel = vi.fn(async () => ok([link(nicey, 1)]));
    openTab({ productFile: null, models: [], candidates: [pf] }, { productFiles: { addModel }, clients: { list: vi.fn(async () => ok([client])) }, seasons: { listByClient: vi.fn(async () => ok([season])) } });
    expect(await screen.findByText(t.tabEmpty)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText(t.tabChoose), 'תיק קיץ');
    await userEvent.click(screen.getByRole('button', { name: t.tabLink }));
    expect(addModel).toHaveBeenCalledWith(pf.id, nicey.id);

    await userEvent.click(screen.getByRole('button', { name: t.newForModel }));
    const dialog = screen.getByRole('dialog', { name: t.newProductFile });
    expect(within(dialog).getByLabelText(new RegExp(`^${t.fields.clientId}`))).toBeDisabled();
    expect(within(dialog).getByLabelText(new RegExp(`^${t.fields.seasonId}`))).toBeDisabled();
  });
});
