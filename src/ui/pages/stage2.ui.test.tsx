import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { UseCases } from '../../application/UseCases';
import type { ClientSummary } from '../../ports/repositories/ClientRepository';
import type { LookupItemWithUsage } from '../../ports/repositories/LookupRepository';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { SeasonSummary } from '../../ports/repositories/SeasonRepository';
import type { ModelSizeView, SizeSetDetail, SizeWithUsage } from '../../ports/repositories/SizeRepository';
import { appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { err, ok } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { mockUseCases, renderApp } from '../testing/renderApp';

// Stage 2 screens with mocked use cases: settings (sizes, sets), new model wizard, model sizes tab.

const T = '2026-10-20T08:00:00.000Z' as IsoDateTime;
/** Element at index, failing the test when missing (no non-null assertions). */
const at = <T,>(items: readonly T[], index: number): T => {
  const item = items[index];
  if (item === undefined) throw new Error(`no item at ${index}`);
  return item;
};
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;
const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'];

const sizes: SizeWithUsage[] = LABELS.map((label, i) => ({
  id: uuid(100 + i),
  label,
  sortOrder: i + 1,
  sizeType: 'numeric',
  isActive: true,
  createdAt: T,
  updatedAt: T,
  usageCount: i === 0 ? 2 : 0,
}));
const sizeId = (label: string) => sizes.find((s) => s.label === label)?.id ?? uuid(999);

const girlsSet: SizeSetDetail = {
  id: uuid(200),
  name: 'בנות 3-12',
  defaultBaseSizeId: sizeId('6'),
  notes: null,
  isActive: true,
  createdAt: T,
  updatedAt: T,
  items: sizes.map((s, i) => ({
    id: uuid(300 + i),
    sizeSetId: uuid(200),
    sizeId: s.id,
    sortOrder: i + 1,
    isActive: true,
    createdAt: T,
    updatedAt: T,
    label: s.label,
    sizeType: s.sizeType,
    sizeIsActive: true,
  })),
  defaultBaseSizeLabel: '6',
  usageCount: 0,
};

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
  modelCount: 0,
  openModelCount: 0,
};

const season: SeasonSummary = {
  id: uuid(2),
  clientId: client.id,
  name: 'חורף 2027',
  code: null,
  year: null,
  status: 'active',
  startDate: null,
  endDate: null,
  createdAt: T,
  updatedAt: T,
  clientName: client.name,
  modelCount: 0,
};

const sarafan: LookupItemWithUsage = { id: uuid(4), name: 'סרפן', sortOrder: 1, isActive: true, createdAt: T, updatedAt: T, usageCount: 0 };

const model: ModelSummary = {
  id: uuid(3),
  clientId: client.id,
  seasonId: season.id,
  name: 'סרפן בנות',
  modelNumber: null,
  status: 'draft',
  modelTypeId: sarafan.id,
  categoryId: null,
  sourceType: 'scratch',
  sourceMasterModelId: null,
  sourceModelId: null,
  initialSizeSetId: girlsSet.id,
  baseSizeId: sizeId('6'),
  notes: null,
  archivedAt: null,
  createdAt: T,
  updatedAt: T,
  clientName: client.name,
  seasonName: season.name,
  modelTypeName: sarafan.name,
  categoryName: null,
  initialSizeSetName: girlsSet.name,
  baseSizeLabel: '6',
  firstSizeLabel: '3',
  lastSizeLabel: '12',
  activeSizeCount: 8,
  sourceMasterName: null,
  sourceMasterVersion: null,
  sourceModelName: null,
};

const modelSizes: ModelSizeView[] = sizes.map((s, i) => ({
  id: uuid(400 + i),
  modelId: model.id,
  sizeId: s.id,
  sortOrder: i + 1,
  isActive: true,
  source: 'size_set',
  createdAt: T,
  updatedAt: T,
  label: s.label,
  sizeType: s.sizeType,
  generalOrder: s.sortOrder,
}));
const modelSizeOf = (label: string) => at(modelSizes.filter((s) => s.label === label), 0);

describe('settings – sizes and size sets (docs/02 §11)', () => {
  const settingsUseCases = (overrides: Parameters<typeof mockUseCases>[0] = {}) =>
    mockUseCases({
      sizes: { list: vi.fn(async () => ok(sizes)) },
      sizeSets: { list: vi.fn(async () => ok([girlsSet])) },
      modelTypes: { list: vi.fn(async () => ok([])) },
      modelCategories: { list: vi.fn(async () => ok([])) },
      ...overrides,
    });

  it('lists sizes and sets; adds a size at the chosen place in the general order', async () => {
    const create = vi.fn(async () => ok({ ...at(sizes, 0), id: uuid(150), label: '9' }));
    renderApp('/settings', settingsUseCases({ sizes: { list: vi.fn(async () => ok(sizes)), create } }));

    const sizesPanel = await screen.findByRole('region', { name: he.sizes.title });
    expect(await within(sizesPanel).findByText(fill(he.sizes.inUse, { count: 2 }))).toBeInTheDocument();
    const setsPanel = screen.getByRole('region', { name: he.sizeSets.title });
    expect(await within(setsPanel).findByText('בנות 3-12')).toBeInTheDocument();

    await userEvent.click(within(sizesPanel).getByRole('button', { name: he.sizes.newSize }));
    const dialog = screen.getByRole('dialog', { name: he.sizes.newSize });
    await userEvent.type(within(dialog).getByLabelText(new RegExp(`^${he.sizes.fields.label}`)), '9');
    await userEvent.selectOptions(within(dialog).getByLabelText(he.sizes.fields.position), fill(he.sizes.positionAfter, { label: '8' }));
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));

    expect(create).toHaveBeenCalledWith({ label: '9', sizeType: 'numeric', insertAt: 6 });
  });

  it('marks an inactive size inside a set – it stays in the set but is skipped for new models', async () => {
    const withInactive = { ...girlsSet, items: girlsSet.items.map((i) => (i.label === '3' ? { ...i, sizeIsActive: false } : i)) };
    renderApp('/settings', settingsUseCases({ sizeSets: { list: vi.fn(async () => ok([withInactive])) } }));

    const setsPanel = await screen.findByRole('region', { name: he.sizeSets.title });
    const chip = await within(setsPanel).findByTitle(he.sizeSets.inactiveSizeHint);
    expect(chip).toHaveTextContent(`3 (${he.sizes.inactive})`);
    expect(within(setsPanel).getAllByTitle(he.sizeSets.inactiveSizeHint)).toHaveLength(1);
  });

  it('a used size is deactivated instead of deleted, with the screen message (BR-18)', async () => {
    const remove = vi.fn(async () => ok('deactivated' as const));
    renderApp('/settings', settingsUseCases({ sizes: { list: vi.fn(async () => ok(sizes)), delete: remove } }));

    const sizesPanel = await screen.findByRole('region', { name: he.sizes.title });
    const row = (await within(sizesPanel).findByText('3', { selector: 'bdi' })).closest('tr') as HTMLElement;
    await userEvent.click(within(row).getByRole('button', { name: he.app.delete }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: he.app.delete }));

    expect(remove).toHaveBeenCalledWith(sizeId('3'));
    expect(await screen.findByText(he.sizes.deactivatedInUse)).toBeInTheDocument();
  });

  it('creates a set from chosen sizes with a default base size', async () => {
    const create = vi.fn(async () => ok(girlsSet));
    renderApp('/settings', settingsUseCases({ sizeSets: { list: vi.fn(async () => ok([])), create } }));

    const setsPanel = await screen.findByRole('region', { name: he.sizeSets.title });
    await userEvent.click(await within(setsPanel).findByRole('button', { name: he.sizeSets.newSet }));
    const dialog = screen.getByRole('dialog', { name: he.sizeSets.newSet });
    await userEvent.type(within(dialog).getByLabelText(new RegExp(`^${he.sizeSets.fields.name}`)), 'קטן');
    for (const label of ['6', '4']) await userEvent.click(within(dialog).getByRole('checkbox', { name: label }));
    await userEvent.selectOptions(within(dialog).getByLabelText(he.sizeSets.fields.defaultBaseSizeId), '6');
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));

    // "4" was added after "6" but goes before it by the general order (BR-06).
    expect(create).toHaveBeenCalledWith({ name: 'קטן', notes: '', sizeIds: [sizeId('4'), sizeId('6')], defaultBaseSizeId: sizeId('6') });
  });

  it('every active size is a checkbox by type: "select all" takes the whole type in order, "clear" empties it, a tick removes one (2026-11-30)', async () => {
    const create = vi.fn(async () => ok(girlsSet));
    const withLetters = [...sizes, { ...at(sizes, 0), id: uuid(160), label: 'S', sizeType: 'letter' as const, sortOrder: 20 }, { ...at(sizes, 0), id: uuid(161), label: 'XL', sizeType: 'letter' as const, sortOrder: 21, isActive: false }];
    renderApp('/settings', settingsUseCases({ sizes: { list: vi.fn(async () => ok(withLetters)) }, sizeSets: { list: vi.fn(async () => ok([])), create } }));

    const setsPanel = await screen.findByRole('region', { name: he.sizeSets.title });
    await userEvent.click(await within(setsPanel).findByRole('button', { name: he.sizeSets.newSet }));
    const dialog = screen.getByRole('dialog', { name: he.sizeSets.newSet });
    await userEvent.type(within(dialog).getByLabelText(new RegExp(`^${he.sizeSets.fields.name}`)), 'בנות');

    const numeric = within(dialog).getByRole('group', { name: he.sizeType.numeric });
    const letters = within(dialog).getByRole('group', { name: he.sizeType.letter });
    expect(within(letters).getAllByRole('checkbox').map((c) => c.closest('label')?.textContent)).toEqual(['S']); // inactive XL is not offered
    await userEvent.click(within(numeric).getByRole('button', { name: `${he.sizeList.selectAll}: ${he.sizeType.numeric}` }));
    expect(within(numeric).getAllByRole('checkbox').every((c) => (c as HTMLInputElement).checked)).toBe(true);
    expect(within(numeric).getByRole('button', { name: `${he.sizeList.selectAll}: ${he.sizeType.numeric}` })).toBeDisabled();
    await userEvent.click(within(numeric).getByRole('checkbox', { name: '5' }));
    await userEvent.click(within(letters).getByRole('button', { name: `${he.sizeList.selectAll}: ${he.sizeType.letter}` }));
    await userEvent.click(within(letters).getByRole('button', { name: `${he.sizeList.clear}: ${he.sizeType.letter}` }));
    await userEvent.selectOptions(within(dialog).getByLabelText(he.sizeSets.fields.defaultBaseSizeId), '6');
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));

    expect(create).toHaveBeenCalledWith(expect.objectContaining({ sizeIds: LABELS.filter((l) => l !== '5').map(sizeId) }));
  });
});

describe('new model wizard – sizes step (docs/02 §7, D-20)', () => {
  const wizardUseCases = (create = vi.fn<UseCases['models']['create']>(async () => ok(model))) => ({
    create,
    useCases: mockUseCases({
      clients: { list: vi.fn(async () => ok([client])), get: vi.fn(async () => ok(client)) },
      seasons: { listByClient: vi.fn(async () => ok([season])), get: vi.fn(async () => ok(season)) },
      modelTypes: { list: vi.fn(async () => ok([sarafan])) },
      modelCategories: { list: vi.fn(async () => ok([])) },
      sizes: { list: vi.fn(async () => ok(sizes)) },
      sizeSets: { list: vi.fn(async () => ok([girlsSet])) },
      models: { create, get: vi.fn(async () => ok(model)) },
    }),
  });

  const fillDetails = async () => {
    await screen.findByRole('option', { name: season.name });
    await userEvent.type(screen.getByLabelText(new RegExp(`^${he.models.fields.name}`)), 'סרפן בנות');
    await screen.findByRole('option', { name: sarafan.name });
    await userEvent.selectOptions(screen.getByLabelText(new RegExp(`^${he.models.fields.modelTypeId}`)), sarafan.name);
    await userEvent.click(screen.getByRole('button', { name: he.wizard.next }));
    // Source step (stage 6): "from scratch" is the default.
    expect(screen.getByRole('radio', { name: he.wizard.sourceOptions.scratch })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: he.wizard.next }));
  };

  it('a set fills the sizes in set order with its default base size; the model is created with them', async () => {
    const { create, useCases } = wizardUseCases();
    const { router } = renderApp(`/models/new?clientId=${client.id}&seasonId=${season.id}`, useCases);
    await fillDetails();

    await userEvent.selectOptions(await screen.findByLabelText(he.wizard.sizeSet), girlsSet.name);
    const list = screen.getByRole('list', { name: he.sizeList.label });
    expect(within(list).getAllByRole('listitem').map((li) => li.querySelector('bdi')?.textContent)).toEqual(LABELS);
    expect(within(list).getAllByRole('radio', { checked: true })).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: he.wizard.next }));
    expect(await screen.findByText(fill(he.wizard.sizeCount, { count: 8 }), { exact: false })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: he.models.create }));

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: client.id,
        seasonId: season.id,
        name: 'סרפן בנות',
        modelTypeId: sarafan.id,
        sizeSetId: girlsSet.id,
        sizeIds: LABELS.map(sizeId),
        baseSizeId: sizeId('6'),
      }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe(`/models/${model.id}`));
  });

  it('requires sizes and a base size before moving on (D-20)', async () => {
    const { create, useCases } = wizardUseCases();
    renderApp(`/models/new?clientId=${client.id}&seasonId=${season.id}`, useCases);
    await fillDetails();

    await screen.findByLabelText(he.wizard.sizeSet);
    await userEvent.click(screen.getByRole('button', { name: he.wizard.next }));
    expect(await screen.findByText(he.fieldErrors.required)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: '6' }));
    await userEvent.click(screen.getByRole('button', { name: he.wizard.next }));
    expect(await screen.findByText(he.wizard.chooseBase)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: he.wizard.steps.sizes })).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('a server error on a details field returns to the details step', async () => {
    const create = vi.fn<UseCases['models']['create']>(async () => err(appError('VALIDATION_FAILED', 'x', { modelNumber: 'duplicate' })));
    const { useCases } = wizardUseCases(create);
    renderApp(`/models/new?clientId=${client.id}&seasonId=${season.id}`, useCases);
    await fillDetails();
    await userEvent.selectOptions(await screen.findByLabelText(he.wizard.sizeSet), girlsSet.name);
    await userEvent.click(screen.getByRole('button', { name: he.wizard.next }));
    await userEvent.click(await screen.findByRole('button', { name: he.models.create }));

    expect(await screen.findByText(he.duplicateMessages.modelNumber)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: he.wizard.steps.details })).toBeInTheDocument();
  });
});

describe('model card – sizes tab (docs/02 §8.3, BR-06, BR-07, D-20)', () => {
  const tabUseCases = (overrides: Parameters<typeof mockUseCases>[0] = {}) =>
    mockUseCases({
      models: { get: vi.fn(async () => ok(model)) },
      sizes: { list: vi.fn(async () => ok([...sizes, { ...at(sizes, 0), id: uuid(120), label: '14', sortOrder: 9 }])) },
      sizeSets: { list: vi.fn(async () => ok([girlsSet])) },
      ...overrides,
    });

  it('shows the model sizes in order with the base size marked; the general tab shows base and range', async () => {
    renderApp(`/models/${model.id}?tab=sizes`, tabUseCases({ modelSizes: { list: vi.fn(async () => ok(modelSizes)) } }));

    const panel = await screen.findByRole('region', { name: he.modelSizes.title });
    const rows = within(panel).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.querySelector('.size-label')?.textContent)).toEqual(LABELS);
    expect(within(at(rows, 3)).getByText(he.modelSizes.baseMark)).toBeInTheDocument();
    expect(within(at(rows, 3)).queryByRole('button', { name: he.modelSizes.setBase })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: he.models.tabs.general }));
    expect(await screen.findByText(model.initialSizeSetName ?? '')).toBeInTheDocument();
    expect(screen.getByText(he.models.fields.sizeRange).nextElementSibling).toHaveTextContent('3–12');
  });

  it('adds a size and tells the user to recalculate (AT-05)', async () => {
    const add = vi.fn(async () => ok({ ...at(modelSizes, 7), id: uuid(450), label: '14', sortOrder: 9, source: 'manual' as const }));
    renderApp(`/models/${model.id}?tab=sizes`, tabUseCases({ modelSizes: { list: vi.fn(async () => ok(modelSizes)), add } }));

    await screen.findByRole('region', { name: he.modelSizes.title });
    await userEvent.selectOptions(screen.getByLabelText(he.modelSizes.chooseSize), '14');
    await userEvent.click(screen.getByRole('button', { name: he.modelSizes.addSize }));

    expect(add).toHaveBeenCalledWith(model.id, uuid(120));
    expect(await screen.findByText(he.modelSizes.added)).toBeInTheDocument();
  });

  it('deactivating the base size shows the blocking message (D-20, AT-05)', async () => {
    const setActive = vi.fn(async () => err(appError('VALIDATION_FAILED', 'base_size_locked', { reason: 'base_size_locked' })));
    renderApp(`/models/${model.id}?tab=sizes`, tabUseCases({ modelSizes: { list: vi.fn(async () => ok(modelSizes)), setActive } }));

    const panel = await screen.findByRole('region', { name: he.modelSizes.title });
    const baseRow = at(within(panel).getAllByRole('row'), 4);
    await userEvent.click(within(baseRow).getByRole('button', { name: he.modelSizes.deactivate }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(he.modelSizes.deactivateConfirm)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: he.modelSizes.deactivate }));

    expect(setActive).toHaveBeenCalledWith(modelSizeOf('6').id, false);
    expect(await within(dialog).findByText(he.rules.base_size_locked)).toBeInTheDocument();
  });

  it('changes the base size to another active size', async () => {
    const setBase = vi.fn(async () => ok({ ...model, baseSizeId: sizeId('8') }));
    renderApp(`/models/${model.id}?tab=sizes`, tabUseCases({ modelSizes: { list: vi.fn(async () => ok(modelSizes)), setBase } }));

    const panel = await screen.findByRole('region', { name: he.modelSizes.title });
    await userEvent.click(within(at(within(panel).getAllByRole('row'), 6)).getByRole('button', { name: he.modelSizes.setBase }));

    expect(setBase).toHaveBeenCalledWith(modelSizeOf('8').id);
    expect(await screen.findByText(he.modelSizes.baseChanged)).toBeInTheDocument();
  });

  it('a model without sizes (created in stage 1) shows the empty state and can add sizes from a set', async () => {
    const addFromSet = vi.fn(async () => ok(modelSizes));
    const empty = { ...model, baseSizeId: null, baseSizeLabel: null, activeSizeCount: 0 };
    renderApp(
      `/models/${model.id}?tab=sizes`,
      tabUseCases({ models: { get: vi.fn(async () => ok(empty)) }, modelSizes: { list: vi.fn(async () => ok([])), addFromSet } }),
    );

    expect(await screen.findByText(he.modelSizes.empty)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText(he.modelSizes.chooseSet), girlsSet.name);
    await userEvent.click(screen.getByRole('button', { name: he.modelSizes.addFromSet }));

    expect(addFromSet).toHaveBeenCalledWith(model.id, girlsSet.id);
    expect(await screen.findByText(he.modelSizes.addedFromSet)).toBeInTheDocument();
  });
});
