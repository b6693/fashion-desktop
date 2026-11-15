import { describe, expect, it } from 'vitest';
import { createUseCases } from './createUseCases';
import { FakeWorkspace } from './testing/fakeWorkspace';
import { FakeClock, InMemoryUnitOfWork, SequentialIds, fakeDiagnostics, silentLogger } from './testing/fakes';
import { failure, value } from './testing/setupUseCases';

// Stage 7 use cases against in-memory repositories and an in-memory workspace: model folder links, files,
// Illustrator, cover, duplicate copies (D-09 as decided 2026-11-15, D-18, D-38; BR-16א; AT-18).
// The workspace holds the client folders as the user keeps them: client → season → shared folders.

const bytes = (text: string) => new TextEncoder().encode(text);
const AI_FOLDER = 'ארנסטר/קיץ 27 רוזס/אילוסטרטור קיץ 27 רוזס';
const PDF_FOLDER = 'ארנסטר/קיץ 27 רוזס/קומנס קיץ 27 רוזס';

const seed = async (options: { workspace?: FakeWorkspace | null } = {}) => {
  const uow = new InMemoryUnitOfWork();
  const workspace = options.workspace === undefined ? new FakeWorkspace() : options.workspace;
  if (workspace) {
    workspace.entries.set(AI_FOLDER, null);
    workspace.entries.set(PDF_FOLDER, null);
    workspace.entries.set(`${AI_FOLDER}/נייסי.ai`, bytes('ai'));
    workspace.entries.set(`${PDF_FOLDER}/נייסי.pdf`, bytes('pdf'));
  }
  const services = workspace ? { fileService: workspace, dialogService: workspace, externalApps: workspace, appSettings: workspace } : {};
  const useCases = createUseCases({
    uow,
    clock: new FakeClock('2026-11-15T08:00:00.000Z'),
    diagnostics: fakeDiagnostics(),
    ids: new SequentialIds(),
    logger: silentLogger,
    appInfo: { name: 'MiddaTova', version: '0.1.0' },
    ...services,
  });
  const type = value(await useCases.modelTypes.create('סרפן'));
  const client = value(await useCases.clients.create({ name: 'ארנסטר' }));
  const season = value(await useCases.seasons.create(client.id, { name: 'קיץ 27 רוזס' }));
  const size = value(await useCases.sizes.create({ label: '6', sizeType: 'numeric' }));
  const createModel = async (name: string, source?: { type: 'duplicate'; sourceModelId: string }) =>
    value(
      await useCases.models.create({
        clientId: client.id,
        seasonId: season.id,
        name,
        modelTypeId: type.id,
        sizeIds: [size.id],
        baseSizeId: size.id,
        ...(source ? { source } : {}),
      }),
    );
  const model = await createModel('נייסי');
  return { uow, workspace: workspace as FakeWorkspace, useCases, model, createModel };
};

describe('no folders are created (D-09)', () => {
  it('creating a model touches nothing on disk', async () => {
    const { useCases, workspace, model } = await seed();
    const before = [...workspace.entries.keys()];
    expect(value(await useCases.files.prepareNewModel(model.id))).toEqual({ workspaceSet: true, copiedFiles: 0, failedFiles: 0 });
    expect([...workspace.entries.keys()]).toEqual(before);
    expect(value(await useCases.files.list(model.id)).folder).toBeNull();
  });

  it('without a workspace folder actions say so', async () => {
    const { useCases, workspace, model } = await seed();
    workspace.settings = { workspaceRoot: null, backupDir: null };

    expect(value(await useCases.files.prepareNewModel(model.id))).toEqual({ workspaceSet: false, copiedFiles: 0, failedFiles: 0 });
    expect(failure(await useCases.files.attach(model.id))).toMatchObject({ code: 'VALIDATION_FAILED', details: { reason: 'workspace_not_set' } });
    expect(value(await useCases.files.list(model.id))).toEqual({ workspaceSet: false, folder: null, files: [] });
  });

  it('a runtime without files: actions are unavailable, the list still works', async () => {
    const { useCases, model } = await seed({ workspace: null });
    expect(failure(await useCases.files.attach(model.id)).code).toBe('CAPABILITY_UNAVAILABLE');
    expect(value(await useCases.files.list(model.id)).workspaceSet).toBe(false);
    expect(value(await useCases.settings.getDevice())).toEqual({ workspaceRoot: null, backupDir: null });
  });

  it('an existing folder is linked – also one shared by several models; a folder outside is refused', async () => {
    const { useCases, workspace, model, createModel } = await seed();
    const other = await createModel('גולף');
    workspace.picks.push('C:/Users/x/Desktop', `ws:${AI_FOLDER}`, `ws:${AI_FOLDER}`);

    expect(failure(await useCases.files.linkModelFolder(model.id)).details).toEqual({ reason: 'outside_workspace' });
    const first = value(await useCases.files.linkModelFolder(model.id));
    const second = value(await useCases.files.linkModelFolder(other.id));
    expect(first).toMatchObject({ storageKey: AI_FOLDER, fileType: 'folder' });
    expect(second?.id).toBe(first?.id);
    expect(value(await useCases.files.list(model.id)).folder).toMatchObject({ missing: false, reference: { storageKey: AI_FOLDER } });
  });
});

describe('model files (D-09, AT-18)', () => {
  it('files inside the workspace are linked in place – nothing is copied; the first AI is the main Illustrator', async () => {
    const { useCases, workspace, model } = await seed();
    const before = workspace.entries.size;
    workspace.picks.push(`ws:${AI_FOLDER}/נייסי.ai`, `ws:${PDF_FOLDER}/נייסי.pdf`, `ws:${AI_FOLDER}/נייסי.ai`);

    expect(value(await useCases.files.attach(model.id))).toMatchObject({ role: 'illustrator_main', reference: { storageKey: `${AI_FOLDER}/נייסי.ai`, fileType: 'illustrator' } });
    expect(value(await useCases.files.attach(model.id))).toMatchObject({ role: 'attachment', reference: { storageKey: `${PDF_FOLDER}/נייסי.pdf`, fileType: 'pdf' } });
    expect(workspace.entries.size).toBe(before);
    expect(failure(await useCases.files.attach(model.id)).details).toEqual({ reason: 'file_already_linked' });
  });

  it('a file from outside goes into the model folder; without one the user picks it and it becomes the model folder', async () => {
    const { useCases, workspace, model } = await seed();
    workspace.outside.set('C:/Downloads/front.png', bytes('png'));
    workspace.outside.set('C:/Downloads/back.png', bytes('png2'));
    workspace.picks.push('C:/Downloads/front.png', `ws:${AI_FOLDER}`, 'C:/Downloads/back.png');

    expect(value(await useCases.files.attach(model.id))).toMatchObject({ reference: { storageKey: `${AI_FOLDER}/front.png` } });
    expect(value(await useCases.files.list(model.id)).folder?.reference.storageKey).toBe(AI_FOLDER);
    // The second file goes straight to the linked folder – no question.
    expect(value(await useCases.files.attach(model.id))).toMatchObject({ reference: { storageKey: `${AI_FOLDER}/back.png` } });
    expect(workspace.outside.has('C:/Downloads/front.png')).toBe(true);
  });

  it('cancelling a dialog changes nothing – also the folder question for an outside file', async () => {
    const { useCases, workspace, model } = await seed();
    workspace.outside.set('C:/Downloads/x.pdf', bytes('pdf'));
    expect(value(await useCases.files.attach(model.id))).toBeNull();
    workspace.picks.push('C:/Downloads/x.pdf', null);
    expect(value(await useCases.files.attach(model.id))).toBeNull();
    expect(value(await useCases.files.list(model.id))).toMatchObject({ folder: null, files: [] });
  });

  it('opens Illustrator through the system; a missing file is FILE_NOT_FOUND and shown as missing; relink fixes it', async () => {
    const { useCases, workspace, model } = await seed();
    workspace.picks.push(`ws:${AI_FOLDER}/נייסי.ai`, `ws:${AI_FOLDER}`);
    const file = value(await useCases.files.attach(model.id));
    if (!file) throw new Error('no file');
    value(await useCases.files.linkModelFolder(model.id));

    value(await useCases.files.open(file.id));
    value(await useCases.files.openFolder(model.id));
    expect(workspace.opened).toEqual([`${AI_FOLDER}/נייסי.ai`, AI_FOLDER]);

    workspace.entries.delete(file.reference.storageKey); // renamed outside the program
    expect(failure(await useCases.files.open(file.id))).toMatchObject({ code: 'FILE_NOT_FOUND', details: { name: 'נייסי.ai' } });
    expect(value(await useCases.files.list(model.id)).files[0]?.missing).toBe(true);

    workspace.entries.set(`${AI_FOLDER}/נייסי סופי.ai`, bytes('ai'));
    workspace.picks.push(`ws:${AI_FOLDER}/נייסי סופי.ai`);
    expect(value(await useCases.files.relink(file.id))).toMatchObject({ id: file.id, role: 'illustrator_main', reference: { id: file.reference.id, storageKey: `${AI_FOLDER}/נייסי סופי.ai` } });
    expect(value(await useCases.files.list(model.id)).files[0]?.missing).toBe(false);
  });

  it('unlink removes the link only – the file stays on disk (BR-16א)', async () => {
    const { useCases, workspace, model, uow } = await seed();
    workspace.picks.push(`ws:${PDF_FOLDER}/נייסי.pdf`);
    const file = value(await useCases.files.attach(model.id));
    if (!file) throw new Error('no file');

    value(await useCases.files.unlink(file.id));
    expect(value(await useCases.files.list(model.id)).files).toEqual([]);
    expect(workspace.entries.has(file.reference.storageKey)).toBe(true);
    expect(uow.tables.fileReferences.has(file.reference.id)).toBe(false);
  });
});

describe('cover image', () => {
  it('one image is the cover; another one replaces it; a non-image is refused; the cover comes as a data URL', async () => {
    const { useCases, workspace, model } = await seed();
    workspace.entries.set(`${AI_FOLDER}/front.png`, bytes('png1'));
    workspace.entries.set(`${AI_FOLDER}/back.jpg`, bytes('jpg'));
    workspace.picks.push(`ws:${AI_FOLDER}/front.png`, `ws:${AI_FOLDER}/back.jpg`, `ws:${AI_FOLDER}/נייסי.ai`);
    const front = value(await useCases.files.attach(model.id));
    const back = value(await useCases.files.attach(model.id));
    const ai = value(await useCases.files.attach(model.id));
    if (!front || !back || !ai) throw new Error('no files');

    expect(value(await useCases.files.coverImage(model.id))).toBeNull();
    value(await useCases.files.setCover(front.id));
    expect(value(await useCases.files.coverImage(model.id))).toBe(`data:image/png;base64,${btoa('png1')}`);
    value(await useCases.files.setCover(back.id));
    const roles = value(await useCases.files.list(model.id)).files.map((f) => [f.reference.displayName, f.role]);
    expect(roles).toEqual([
      ['front.png', 'attachment'],
      ['back.jpg', 'cover'],
      ['נייסי.ai', 'illustrator_main'],
    ]);
    expect(failure(await useCases.files.setCover(ai.id)).details).toEqual({ reason: 'cover_not_image' });

    workspace.entries.delete(back.reference.storageKey);
    expect(value(await useCases.files.coverImage(model.id))).toBeNull();
  });
});

describe('choose cover in one step', () => {
  it('an image inside the workspace is linked in place and becomes the cover; an outside image is copied; the old cover stays a file', async () => {
    const { useCases, workspace, model } = await seed();
    workspace.entries.set(`${AI_FOLDER}/שרטוט.png`, bytes('png'));
    workspace.outside.set('C:/Downloads/front.jpg', bytes('jpg'));
    // The outside image asks for the model folder (none linked yet), like attach.
    workspace.picks.push(`ws:${AI_FOLDER}/שרטוט.png`, 'C:/Downloads/front.jpg', `ws:${AI_FOLDER}`);

    expect(value(await useCases.files.chooseCover(model.id))).toMatchObject({ role: 'cover', reference: { storageKey: `${AI_FOLDER}/שרטוט.png` } });
    expect(value(await useCases.files.chooseCover(model.id))).toMatchObject({ role: 'cover', reference: { storageKey: `${AI_FOLDER}/front.jpg` } });
    const roles = value(await useCases.files.list(model.id)).files.map((f) => [f.reference.displayName, f.role]);
    expect(roles).toEqual([
      ['שרטוט.png', 'attachment'],
      ['front.jpg', 'cover'],
    ]);
  });

  it('an image already linked is reused; a non-image is refused; cancel changes nothing', async () => {
    const { useCases, workspace, model } = await seed();
    workspace.entries.set(`${AI_FOLDER}/a.png`, bytes('png'));
    workspace.picks.push(`ws:${AI_FOLDER}/a.png`, `ws:${AI_FOLDER}/a.png`, `ws:${AI_FOLDER}/נייסי.ai`);
    const linked = value(await useCases.files.attach(model.id));
    expect(value(await useCases.files.chooseCover(model.id))).toMatchObject({ id: linked?.id, role: 'cover' });
    expect(failure(await useCases.files.chooseCover(model.id)).details).toEqual({ reason: 'cover_not_image' });
    expect(value(await useCases.files.chooseCover(model.id))).toBeNull();
    expect(value(await useCases.files.list(model.id)).files).toHaveLength(1);
  });
});

describe('duplicate copies the Illustrator files next to the source (D-09, D-18)', () => {
  it('each AI file is copied in its own folder with a free name; other files are not copied; the source is unchanged', async () => {
    const { useCases, workspace, model, createModel } = await seed();
    workspace.picks.push(`ws:${AI_FOLDER}/נייסי.ai`, `ws:${PDF_FOLDER}/נייסי.pdf`);
    value(await useCases.files.attach(model.id));
    value(await useCases.files.attach(model.id));

    const copy = await createModel('נייסי נערות', { type: 'duplicate', sourceModelId: model.id });
    expect(value(await useCases.files.prepareNewModel(copy.id))).toEqual({ workspaceSet: true, copiedFiles: 1, failedFiles: 0 });

    const files = value(await useCases.files.list(copy.id)).files;
    expect(files.map((f) => [f.reference.storageKey, f.role])).toEqual([[`${AI_FOLDER}/נייסי (2).ai`, 'illustrator_main']]);
    expect(workspace.entries.get(`${AI_FOLDER}/נייסי.ai`)).toEqual(bytes('ai'));
    expect(value(await useCases.files.list(model.id)).files).toHaveLength(2);
  });

  it('a failed copy keeps the new model and reports the count', async () => {
    const { useCases, workspace, model, createModel } = await seed();
    workspace.picks.push(`ws:${AI_FOLDER}/נייסי.ai`);
    value(await useCases.files.attach(model.id));
    workspace.failCopies = true;

    const copy = await createModel('העתק', { type: 'duplicate', sourceModelId: model.id });
    expect(value(await useCases.files.prepareNewModel(copy.id))).toEqual({ workspaceSet: true, copiedFiles: 0, failedFiles: 1 });
    expect(value(await useCases.models.get(copy.id)).name).toBe('העתק');
  });
});

describe('workspace setting (docs/00-architecture.md §10)', () => {
  it('chooses the folder through the dialog – also a drive root; cancel keeps the current one', async () => {
    const { useCases, workspace } = await seed();
    workspace.picks.push('C:\\');
    expect(value(await useCases.settings.chooseWorkspace())).toEqual({ workspaceRoot: 'C:\\', backupDir: null });
    expect(value(await useCases.settings.chooseWorkspace())).toBeNull();
    expect(value(await useCases.settings.getDevice()).workspaceRoot).toBe('C:\\');
  });
});
