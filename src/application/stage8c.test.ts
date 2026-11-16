import { describe, expect, it } from 'vitest';
import { validateProductFileInput } from '../domain/productFiles/ProductFile';
import { createUseCases } from './createUseCases';
import { FakeWorkspace } from './testing/fakeWorkspace';
import { FakeClock, InMemoryUnitOfWork, SequentialIds, fakeDiagnostics, silentLogger } from './testing/fakes';
import { failure, value } from './testing/setupUseCases';

// Stage 8ג – product files (BR-20, D-06, D-09; docs/02-ui-spec.md §14, §8.10).

const READY = 'ארנסטר/קיץ 27 רוזס/קיץ 27 רוזס מוכן';

const seed = async () => {
  const uow = new InMemoryUnitOfWork();
  const workspace = new FakeWorkspace();
  workspace.entries.set(READY, null);
  workspace.entries.set(`${READY}/נייסי.pdf`, new Uint8Array([1]));
  const useCases = createUseCases({
    uow,
    clock: new FakeClock('2026-11-16T08:00:00.000Z'),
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
  const create = async (name: string, seasonId = summer.id) =>
    value(await useCases.models.create({ clientId: client.id, seasonId, name, modelTypeId: type.id, sizeIds: [size.id], baseSizeId: size.id }));
  const nicey = await create('נייסי');
  const golf = await create('גולף');
  const coat = await create('מעיל', winter.id);
  const pf = value(await useCases.productFiles.create({ clientId: client.id, seasonId: summer.id, name: 'תיק קיץ' }));
  return { uow, workspace, useCases, client, other, summer, winter, otherSeason, nicey, golf, coat, pf };
};

describe('product file rules', () => {
  it('validation and the name unique in the season, ignoring case; the season must be of the client', async () => {
    expect(validateProductFileInput({ clientId: '', seasonId: '', name: '' }).errors).toEqual({ clientId: 'required', seasonId: 'required', name: 'required' });
    const { useCases, client, summer, winter, otherSeason, pf } = await seed();
    expect(pf).toMatchObject({ status: 'draft', clientName: 'ארנסטר', seasonName: 'קיץ 27 רוזס', modelCount: 0, folder: null });
    expect(failure(await useCases.productFiles.create({ clientId: client.id, seasonId: summer.id, name: 'תיק קיץ' })).details).toEqual({ name: 'duplicate' });
    expect(value(await useCases.productFiles.create({ clientId: client.id, seasonId: winter.id, name: 'תיק קיץ' })).seasonId).toBe(winter.id);
    expect(failure(await useCases.productFiles.create({ clientId: client.id, seasonId: otherSeason.id, name: 'x' })).details).toEqual({ seasonId: 'season_not_in_client' });
  });
});

describe('models in a product file (D-06)', () => {
  it('adds models of the season in order; moves; removes and renumbers', async () => {
    const { useCases, pf, nicey, golf } = await seed();
    value(await useCases.productFiles.addModel(pf.id, nicey.id));
    expect(value(await useCases.productFiles.addModel(pf.id, golf.id)).map((l) => [l.modelName, l.sortOrder])).toEqual([
      ['נייסי', 1],
      ['גולף', 2],
    ]);
    expect(value(await useCases.productFiles.moveModel(pf.id, golf.id, 'up')).map((l) => l.modelName)).toEqual(['גולף', 'נייסי']);
    expect(value(await useCases.productFiles.removeModel(pf.id, golf.id)).map((l) => [l.modelName, l.sortOrder])).toEqual([['נייסי', 1]]);
  });

  it('a model is in one product file at most; another season is refused; twice is refused', async () => {
    const { useCases, client, summer, pf, nicey, coat } = await seed();
    const second = value(await useCases.productFiles.create({ clientId: client.id, seasonId: summer.id, name: 'תיק נוסף' }));
    value(await useCases.productFiles.addModel(pf.id, nicey.id));
    expect(failure(await useCases.productFiles.addModel(pf.id, nicey.id)).details).toEqual({ reason: 'model_already_in_product_file' });
    expect(failure(await useCases.productFiles.addModel(second.id, nicey.id)).details).toEqual({ reason: 'model_in_other_product_file', text: 'תיק קיץ' });
    expect(failure(await useCases.productFiles.addModel(pf.id, coat.id)).details).toEqual({ reason: 'model_not_in_product_file_season' });
  });

  it('the model tab: the product file and its models, or the candidates of the season', async () => {
    const { useCases, pf, nicey, golf, coat } = await seed();
    value(await useCases.productFiles.addModel(pf.id, nicey.id));
    value(await useCases.productFiles.addModel(pf.id, golf.id));
    const linked = value(await useCases.productFiles.forModel(nicey.id));
    expect(linked.productFile?.id).toBe(pf.id);
    expect(linked.models.map((l) => l.modelName)).toEqual(['נייסי', 'גולף']);
    expect(value(await useCases.productFiles.forModel(coat.id))).toMatchObject({ productFile: null, models: [], candidates: [] });
  });

  it('delete only without models; deleting a model removes it from the product file; a season with product files stays', async () => {
    const { useCases, pf, golf, summer } = await seed();
    value(await useCases.productFiles.addModel(pf.id, golf.id));
    expect(failure(await useCases.productFiles.delete(pf.id)).details).toMatchObject({ reason: 'product_file_has_models' });
    value(await useCases.models.delete(golf.id));
    expect(value(await useCases.productFiles.get(pf.id)).models).toEqual([]);
    expect(failure(await useCases.seasons.delete(summer.id)).code).toBe('CONFLICT_FOREIGN_KEY');
    value(await useCases.productFiles.delete(pf.id));
    expect(failure(await useCases.productFiles.get(pf.id)).code).toBe('NOT_FOUND');
  });

  it('the season changes only while empty; archived product files are hidden unless asked', async () => {
    const { useCases, client, winter, pf, nicey } = await seed();
    value(await useCases.productFiles.addModel(pf.id, nicey.id));
    expect(failure(await useCases.productFiles.update(pf.id, { clientId: client.id, seasonId: winter.id, name: 'תיק קיץ' })).details).toEqual({ seasonId: 'invalid_value' });
    value(await useCases.productFiles.update(pf.id, { clientId: client.id, seasonId: pf.seasonId, name: 'תיק קיץ', status: 'archived' }));
    expect(value(await useCases.productFiles.list({}))).toEqual([]);
    expect(value(await useCases.productFiles.list({ includeArchived: true }))).toHaveLength(1);
  });
});

describe('folder and files (D-06, D-09)', () => {
  it('links an existing folder (type folder) and opens it; a file inside is linked in place and opens', async () => {
    const { useCases, workspace, pf } = await seed();
    workspace.picks.push(`ws:${READY}`, `ws:${READY}/נייסי.pdf`);
    expect(value(await useCases.productFiles.linkFolder(pf.id))?.folder).toMatchObject({ storageKey: READY, fileType: 'folder' });
    const file = value(await useCases.productFiles.attachFile(pf.id));
    expect(file?.reference).toMatchObject({ storageKey: `${READY}/נייסי.pdf`, fileType: 'pdf' });
    value(await useCases.productFiles.openFolder(pf.id));
    value(await useCases.productFiles.openFile(file?.id ?? ''));
    expect(workspace.opened).toEqual([READY, `${READY}/נייסי.pdf`]);
    workspace.picks.push(`ws:${READY}/נייסי.pdf`);
    expect(failure(await useCases.productFiles.attachFile(pf.id)).details).toEqual({ reason: 'file_already_linked' });
  });

  it('a file from outside goes to the product file folder, or a folder the user picks (then linked); unlink keeps the file', async () => {
    const { useCases, workspace, pf, uow } = await seed();
    workspace.outside.set('C:/Downloads/גולף.pdf', new Uint8Array([2]));
    workspace.picks.push('C:/Downloads/גולף.pdf', `ws:${READY}`);
    const file = value(await useCases.productFiles.attachFile(pf.id));
    expect(file?.reference.storageKey).toBe(`${READY}/גולף.pdf`);
    const detail = value(await useCases.productFiles.get(pf.id));
    expect(detail.productFile.folder?.storageKey).toBe(READY);
    expect(detail.files.map((f) => [f.reference.displayName, f.missing])).toEqual([['גולף.pdf', false]]);

    value(await useCases.productFiles.unlinkFile(file?.id ?? ''));
    expect(workspace.entries.has(`${READY}/גולף.pdf`)).toBe(true);
    expect([...uow.tables.fileReferences.values()].map((r) => r.storageKey)).toEqual([READY]);
  });

  it('a missing file is marked; without a workspace nothing is checked', async () => {
    const { useCases, workspace, pf } = await seed();
    workspace.picks.push(`ws:${READY}/נייסי.pdf`, `ws:${READY}`);
    value(await useCases.productFiles.attachFile(pf.id));
    workspace.entries.delete(`${READY}/נייסי.pdf`);
    expect(value(await useCases.productFiles.get(pf.id)).files[0]?.missing).toBe(true);
    workspace.settings = { workspaceRoot: null, backupDir: null };
    expect(value(await useCases.productFiles.get(pf.id))).toMatchObject({ workspaceSet: false, files: [{ missing: false }] });
    expect(failure(await useCases.productFiles.attachFile(pf.id)).details).toEqual({ reason: 'workspace_not_set' });
  });
});
