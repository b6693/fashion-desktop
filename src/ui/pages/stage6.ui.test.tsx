import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { MasterModelDetail, SourceDefaults, UseCases } from '../../application/UseCases';
import type { MasterModel } from '../../domain/masterModels/MasterModel';
import type { ClientSummary } from '../../ports/repositories/ClientRepository';
import type { LookupItemWithUsage } from '../../ports/repositories/LookupRepository';
import type { MasterModelSummary } from '../../ports/repositories/MasterModelRepository';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { SeasonSummary } from '../../ports/repositories/SeasonRepository';
import type { SizeSetDetail, SizeWithUsage } from '../../ports/repositories/SizeRepository';
import { appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { err, ok } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { mockUseCases, renderApp } from '../testing/renderApp';

// Stage 6 screens with mocked use cases: master library and card, "save as master", the wizard source
// step (master / duplicate) and the gallery – docs/02 §6, §7, §9; BR-02 – BR-05, D-17, D-30; AT-03, AT-04.

const T = '2026-11-09T08:00:00.000Z' as IsoDateTime;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;
const LABELS = ['3', '4', '5', '6'];
const sizeId = (label: string) => uuid(100 + LABELS.indexOf(label));

const client = { id: uuid(1), name: 'לקוחה א' } as unknown as ClientSummary;
const season = { id: uuid(2), name: 'חורף 2027', clientId: client.id } as unknown as SeasonSummary;
const sarafan = { id: uuid(4), name: 'סרפן', isActive: true, sortOrder: 1, usageCount: 1 } as unknown as LookupItemWithUsage;
const sizes = LABELS.map((label, i) => ({ id: sizeId(label), label, sizeType: 'numeric', sortOrder: i + 1, isActive: true, usageCount: 1 })) as unknown as SizeWithUsage[];
const girlsSet = {
  id: uuid(50),
  name: 'בנות 3-6',
  isActive: true,
  defaultBaseSizeId: sizeId('6'),
  items: LABELS.map((label, i) => ({ sizeId: sizeId(label), label, sortOrder: i + 1, isActive: true, sizeIsActive: true })),
} as unknown as SizeSetDetail;

const model = {
  id: uuid(3),
  name: 'סרפן כותנה',
  modelNumber: null,
  clientId: client.id,
  seasonId: season.id,
  clientName: client.name,
  seasonName: season.name,
  modelTypeId: sarafan.id,
  modelTypeName: sarafan.name,
  categoryId: null,
  status: 'draft',
  sourceType: 'scratch',
  initialSizeSetId: girlsSet.id,
  archivedAt: null,
} as unknown as ModelSummary;

const master = (n: number, extra: Partial<MasterModelSummary> = {}): MasterModelSummary =>
  ({
    id: uuid(700 + n),
    familyId: uuid(701),
    previousVersionId: n > 1 ? uuid(700 + n - 1) : null,
    name: 'סרפן בסיס',
    modelTypeId: sarafan.id,
    modelTypeName: sarafan.name,
    categoryId: null,
    categoryName: null,
    versionNumber: n,
    status: 'active',
    sizeSetId: girlsSet.id,
    sizeSetName: girlsSet.name,
    baseSizeId: sizeId('6'),
    baseSizeLabel: '6',
    createdFromModelId: model.id,
    createdFromModelName: model.name,
    notes: null,
    parameterCount: 2,
    usageCount: 0,
    createdAt: T,
    updatedAt: T,
    ...extra,
  }) as MasterModelSummary;

const masterDetail = (m: MasterModelSummary): MasterModelDetail => ({
  master: m,
  sizes: LABELS.map((label) => ({ id: sizeId(label), label })),
  parameters: [
    { id: uuid(801), masterModelId: m.id, letter: 'A', name: 'אורך', dictionaryId: null, sortOrder: 1, baseValue: 68, gradingMethod: 'fixed', fixedIncrement: 3, notes: null, createdAt: T, updatedAt: T, ranges: [], manual: [] },
    {
      id: uuid(802),
      masterModelId: m.id,
      letter: 'B',
      name: 'רוחב',
      dictionaryId: null,
      sortOrder: 2,
      baseValue: 31.5,
      gradingMethod: 'range',
      fixedIncrement: null,
      notes: null,
      createdAt: T,
      updatedAt: T,
      ranges: [{ id: uuid(803), masterParameterId: uuid(802), fromSizeId: sizeId('3'), toSizeId: sizeId('6'), increment: 1, sortOrder: 1, notes: null, createdAt: T, updatedAt: T }],
      manual: [],
    },
  ],
  sizeLabels: Object.fromEntries(LABELS.map((label) => [sizeId(label), label])),
  family: [master(1), master(2)],
});

const defaults: SourceDefaults = {
  name: 'סרפן בסיס',
  versionNumber: 2,
  modelTypeId: sarafan.id,
  categoryId: null,
  sizeSetId: girlsSet.id,
  sizeIds: LABELS.map(sizeId),
  baseSizeId: sizeId('6'),
  parameterCount: 2,
  ruleCount: 1,
};

describe('master library (docs/02 §9)', () => {
  it('shows an empty library with how to add a master', async () => {
    renderApp('/master-models', mockUseCases({ masterModels: { list: vi.fn(async () => ok([])) }, modelTypes: { list: vi.fn(async () => ok([])) }, modelCategories: { list: vi.fn(async () => ok([])) } }));
    expect(await screen.findByText(he.masterModels.empty)).toBeInTheDocument();
  });

  it('groups versions by family and filters by status', async () => {
    const list = vi.fn<UseCases['masterModels']['list']>(async () => ok([master(1, { status: 'archived' }), master(2)]));
    renderApp('/master-models', mockUseCases({ masterModels: { list }, modelTypes: { list: vi.fn(async () => ok([sarafan])) }, modelCategories: { list: vi.fn(async () => ok([])) } }));

    const family = await screen.findByRole('region', { name: fill(he.masterModels.familyLabel, { name: 'סרפן בסיס' }) });
    expect(within(family).getAllByRole('link', { name: /^גרסה/ }).map((a) => a.getAttribute('href'))).toEqual(['/master-models/' + uuid(701), '/master-models/' + uuid(702)]);
    expect(within(family).getByText(he.masterStatus.archived)).toBeInTheDocument();
    expect(within(family).getAllByRole('link', { name: model.name })[0]).toHaveAttribute('href', `/models/${model.id}`);

    await userEvent.selectOptions(screen.getByLabelText(he.masterModels.filters.status), he.masterStatus.active);
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ status: 'active' }));
  });
});

describe('master card (docs/02 §9, D-17)', () => {
  it('shows parameters read only, the family and a link that creates a model from an active master', async () => {
    renderApp(`/master-models/${uuid(702)}`, mockUseCases({ masterModels: { get: vi.fn(async () => ok(masterDetail(master(2)))) } }));

    expect(await screen.findByRole('heading', { name: /סרפן בסיס/ })).toBeInTheDocument();
    expect(screen.getByText(he.masterModels.parametersReadOnly)).toBeInTheDocument();
    const rows = screen.getAllByRole('row').map((r) => r.textContent);
    expect(rows).toEqual(expect.arrayContaining([expect.stringContaining('A'), expect.stringContaining('3–6: +1')]));
    expect(screen.getByText('31.5')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: he.masterModels.createModel })).toHaveAttribute('href', `/models/new?masterId=${uuid(702)}`);
    expect(screen.getByRole('link', { name: fill(he.masterModels.versionLabel, { number: 1 }) })).toHaveAttribute('href', `/master-models/${uuid(701)}`);
    expect(screen.queryByRole('button', { name: he.parameters.newParameter })).not.toBeInTheDocument();
  });

  it('a draft master cannot be used to create a model (D-30)', async () => {
    renderApp(`/master-models/${uuid(701)}`, mockUseCases({ masterModels: { get: vi.fn(async () => ok(masterDetail(master(1, { status: 'draft' })))) } }));
    expect(await screen.findByText(he.masterModels.createModelBlocked)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: he.masterModels.createModel })).not.toBeInTheDocument();
  });

  it('edits only name, status and notes; a rule violation is shown', async () => {
    const update = vi
      .fn<UseCases['masterModels']['update']>()
      .mockResolvedValueOnce(err(appError('VALIDATION_FAILED', 'x', { reason: 'master_parameters_without_method', text: 'C' })))
      .mockResolvedValueOnce(ok(master(1) as MasterModel));
    renderApp(`/master-models/${uuid(701)}`, mockUseCases({ masterModels: { get: vi.fn(async () => ok(masterDetail(master(1, { status: 'draft' })))), update } }));

    await userEvent.click(await screen.findByRole('button', { name: he.app.edit }));
    const form = screen.getByRole('form', { name: he.masterModels.editTitle });
    await userEvent.selectOptions(within(form).getByLabelText(new RegExp(`^${he.masterModels.fields.status}`)), he.masterStatus.active);
    await userEvent.click(within(form).getByRole('button', { name: he.app.save }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(fill(he.rules.master_parameters_without_method, { text: 'C' }));

    await userEvent.click(within(form).getByRole('button', { name: he.app.save }));
    expect(update).toHaveBeenLastCalledWith(uuid(701), { name: 'סרפן בסיס', status: 'active', notes: '' });
    expect(await screen.findByText(he.masterModels.updated)).toBeInTheDocument();
  });
});

describe('save as master from the model card (BR-04, BR-05)', () => {
  const cardUseCases = (saveFromModel = vi.fn<UseCases['masterModels']['saveFromModel']>(async () => ok(master(2) as MasterModel))) => ({
    saveFromModel,
    useCases: mockUseCases({
      models: { get: vi.fn(async () => ok(model)) },
      masterModels: { list: vi.fn(async () => ok([master(1)])), saveFromModel },
      sizeSets: { list: vi.fn(async () => ok([girlsSet])) },
      modelTypes: { list: vi.fn(async () => ok([sarafan])) },
      modelCategories: { list: vi.fn(async () => ok([])) },
    }),
  });

  it('a new version of an existing master: family, name and type come from it; the set of the model is offered', async () => {
    const { saveFromModel, useCases } = cardUseCases();
    renderApp(`/models/${model.id}`, useCases);

    await userEvent.click(await screen.findByRole('button', { name: he.saveAsMaster.open }));
    const dialog = await screen.findByRole('dialog', { name: he.saveAsMaster.title });
    await userEvent.click(within(dialog).getByRole('radio', { name: he.saveAsMaster.modes.version }));
    await userEvent.selectOptions(within(dialog).getByLabelText(new RegExp(`^${he.saveAsMaster.family}`)), fill(he.saveAsMaster.familyOption, { name: 'סרפן בסיס', number: 1 }));
    expect(within(dialog).getByLabelText(new RegExp(`^${he.masterModels.fields.name}`))).toHaveValue('סרפן בסיס');
    await userEvent.click(within(dialog).getByRole('button', { name: he.saveAsMaster.save }));

    expect(saveFromModel).toHaveBeenCalledWith({
      modelId: model.id,
      familyId: uuid(701),
      name: 'סרפן בסיס',
      modelTypeId: sarafan.id,
      categoryId: null,
      status: 'active',
      notes: '',
      sizeSetId: girlsSet.id,
      newSizeSetName: null,
    });
    expect(await screen.findByText(fill(he.saveAsMaster.savedVersion, { number: 2 }))).toBeInTheDocument();
  });

  it('a new set from the model sizes needs a name; errors are shown in the dialog', async () => {
    const saveFromModel = vi
      .fn<UseCases['masterModels']['saveFromModel']>()
      .mockResolvedValueOnce(err(appError('VALIDATION_FAILED', 'x', { newSizeSetName: 'duplicate' })))
      .mockResolvedValueOnce(err(appError('VALIDATION_FAILED', 'x', { reason: 'master_model_without_parameters' })));
    const { useCases } = cardUseCases(saveFromModel);
    renderApp(`/models/${model.id}`, useCases);

    await userEvent.click(await screen.findByRole('button', { name: he.saveAsMaster.open }));
    const dialog = await screen.findByRole('dialog', { name: he.saveAsMaster.title });
    await userEvent.click(within(dialog).getByRole('radio', { name: he.saveAsMaster.newSet }));
    await userEvent.click(within(dialog).getByRole('button', { name: he.saveAsMaster.save }));
    expect(saveFromModel).toHaveBeenLastCalledWith(expect.objectContaining({ familyId: null, sizeSetId: null, newSizeSetName: model.name }));
    expect(await within(dialog).findByText(he.duplicateMessages.sizeSet)).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: he.saveAsMaster.save }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(he.rules.master_model_without_parameters);
  });

  it('the general tab shows the master a model came from (AT-03) and the card offers a duplicate (AT-04)', async () => {
    const fromMaster = { ...model, sourceType: 'master', sourceMasterName: 'סרפן בסיס', sourceMasterVersion: 2 } as ModelSummary;
    renderApp(`/models/${model.id}`, mockUseCases({ models: { get: vi.fn(async () => ok(fromMaster)) } }));
    expect(await screen.findByText(fill(he.modelSourceDetail.master, { name: 'סרפן בסיס', version: 2 }))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: he.models.duplicate })).toHaveAttribute('href', `/models/new?duplicateOf=${model.id}`);
  });
});

describe('wizard source step (docs/02 §7, BR-02, BR-03)', () => {
  const wizardUseCases = (overrides: { describeSource?: UseCases['models']['describeSource'] } = {}) => {
    const create = vi.fn<UseCases['models']['create']>(async () => ok(model));
    const describeSource = vi.fn<UseCases['models']['describeSource']>(overrides.describeSource ?? (async () => ok(defaults)));
    return {
      create,
      describeSource,
      useCases: mockUseCases({
        clients: { list: vi.fn(async () => ok([client])), get: vi.fn(async () => ok(client)) },
        seasons: { listByClient: vi.fn(async () => ok([season])), get: vi.fn(async () => ok(season)) },
        modelTypes: { list: vi.fn(async () => ok([sarafan])) },
        modelCategories: { list: vi.fn(async () => ok([])) },
        sizes: { list: vi.fn(async () => ok(sizes)) },
        sizeSets: { list: vi.fn(async () => ok([girlsSet])) },
        masterModels: { list: vi.fn(async () => ok([master(2)])) },
        models: { create, describeSource, list: vi.fn(async () => ok([model])), get: vi.fn(async () => ok(model)) },
      }),
    };
  };

  const fillName = async () => {
    await screen.findByRole('option', { name: season.name });
    await userEvent.type(screen.getByLabelText(new RegExp(`^${he.models.fields.name}`)), 'סרפן בנות');
  };
  const next = () => userEvent.click(screen.getByRole('button', { name: he.wizard.next }));

  it('from the master card link: the type is prefilled, the master is chosen, sizes come from it and the source is sent', async () => {
    const { create, describeSource, useCases } = wizardUseCases();
    renderApp(`/models/new?clientId=${client.id}&seasonId=${season.id}&masterId=${uuid(702)}`, useCases);
    await fillName();
    await waitFor(() => expect(screen.getByLabelText(new RegExp(`^${he.models.fields.modelTypeId}`))).toHaveValue(sarafan.id));
    expect(describeSource).toHaveBeenCalledWith({ type: 'master', masterModelId: uuid(702) });
    await next();

    expect(screen.getByRole('radio', { name: he.wizard.sourceOptions.master })).toBeChecked();
    expect(await screen.findByRole('radio', { name: `סרפן בסיס – ${fill(he.masterModels.versionLabel, { number: 2 })}` })).toBeChecked();
    expect(screen.getByText(fill(he.wizard.copies, { parameters: 2, rules: 1 }), { exact: false })).toBeInTheDocument();
    await next();
    expect(await screen.findByText(he.wizard.sourceDefaultsNotice)).toBeInTheDocument();
    await next();
    await userEvent.click(await screen.findByRole('button', { name: he.models.create }));

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        modelTypeId: sarafan.id,
        sizeSetId: girlsSet.id,
        sizeIds: LABELS.map(sizeId),
        baseSizeId: sizeId('6'),
        source: { type: 'master', masterModelId: uuid(702) },
      }),
    );
  });

  it('a master or a model must be chosen before moving on', async () => {
    const { useCases } = wizardUseCases();
    renderApp(`/models/new?clientId=${client.id}&seasonId=${season.id}`, useCases);
    await fillName();
    await userEvent.selectOptions(screen.getByLabelText(new RegExp(`^${he.models.fields.modelTypeId}`)), sarafan.name);
    await next();
    await userEvent.click(screen.getByRole('radio', { name: he.wizard.sourceOptions.master }));
    await next();
    expect(screen.getByRole('alert')).toHaveTextContent(he.wizard.chooseMaster);
    await userEvent.click(screen.getByRole('radio', { name: he.wizard.sourceOptions.duplicate }));
    await next();
    expect(screen.getByRole('alert')).toHaveTextContent(he.wizard.chooseModel);
  });

  it('duplicate: a model is picked from the gallery and its sizes are proposed (AT-04)', async () => {
    const { describeSource, useCases } = wizardUseCases({ describeSource: async () => ok({ ...defaults, name: model.name, versionNumber: null }) });
    renderApp(`/models/new?clientId=${client.id}&seasonId=${season.id}`, useCases);
    await fillName();
    await userEvent.selectOptions(screen.getByLabelText(new RegExp(`^${he.models.fields.modelTypeId}`)), sarafan.name);
    await next();
    await userEvent.click(screen.getByRole('radio', { name: he.wizard.sourceOptions.duplicate }));
    await userEvent.click(await screen.findByRole('button', { name: `${he.gallery.choose}: ${model.name}` }));

    expect(describeSource).toHaveBeenCalledWith({ type: 'duplicate', sourceModelId: model.id });
    expect(await screen.findByRole('button', { name: `${he.gallery.chosen}: ${model.name}` })).toHaveAttribute('aria-pressed', 'true');
    await next();
    const list = await screen.findByRole('list', { name: he.sizeList.label });
    expect(within(list).getAllByRole('listitem').map((li) => li.querySelector('bdi')?.textContent)).toEqual(LABELS);
  });

  it('a server error on the source returns to the source step', async () => {
    const { create, useCases } = wizardUseCases();
    create.mockResolvedValueOnce(err(appError('VALIDATION_FAILED', 'x', { sourceId: 'inactive' })));
    renderApp(`/models/new?clientId=${client.id}&seasonId=${season.id}&masterId=${uuid(702)}`, useCases);
    await fillName();
    await waitFor(() => expect(screen.getByLabelText(new RegExp(`^${he.models.fields.modelTypeId}`))).toHaveValue(sarafan.id));
    await next();
    await next();
    await next();
    await userEvent.click(await screen.findByRole('button', { name: he.models.create }));
    expect(await screen.findByRole('heading', { name: he.wizard.steps.source })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(he.fieldErrors.inactive);
  });
});

describe('model gallery (docs/02 §6)', () => {
  it('a card per model with open and duplicate; the list view links back', async () => {
    renderApp('/models/gallery', mockUseCases({ models: { list: vi.fn(async () => ok([model])) }, clients: { list: vi.fn(async () => ok([client])) } }));
    expect(await screen.findByRole('link', { name: he.gallery.open })).toHaveAttribute('href', `/models/${model.id}`);
    expect(screen.getByRole('link', { name: he.gallery.duplicate })).toHaveAttribute('href', `/models/new?duplicateOf=${model.id}`);
    expect(screen.getByRole('img', { name: he.gallery.noCover })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: he.gallery.toList })).toHaveAttribute('href', '/models');
  });
});
