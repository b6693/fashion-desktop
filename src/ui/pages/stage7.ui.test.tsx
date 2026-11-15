import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ModelFileItem, ModelFilesView, UseCases } from '../../application/UseCases';
import type { FileReference } from '../../domain/files/FileReference';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { RuntimeCapabilities } from '../../ports/RuntimeCapabilities';
import { appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { err, ok } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { mockUseCases, renderApp, type UseCaseOverrides } from '../testing/renderApp';

// Stage 7 screens with mocked use cases: files tab, cover image, workspace setting
// (docs/02 §6, §8.2, §11; D-09, D-38; AT-18).

const T = '2026-11-11T08:00:00.000Z' as IsoDateTime;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;
const t = he.files;

const model = { id: uuid(3), name: 'נייסי', clientId: uuid(1), seasonId: uuid(2), clientName: 'לקוחה א', seasonName: 'קיץ 2027', status: 'draft', modelNumber: null, archivedAt: null } as unknown as ModelSummary;

const reference = (n: number, storageKey: string, fileType: FileReference['fileType']): FileReference => ({
  id: uuid(100 + n),
  storageProvider: 'local',
  storageKey,
  displayName: storageKey.slice(storageKey.lastIndexOf('/') + 1),
  fileType,
  mimeType: null,
  sizeBytes: 2048,
  createdAt: T,
  updatedAt: T,
});
const item = (n: number, key: string, type: FileReference['fileType'], role: ModelFileItem['role'], missing = false): ModelFileItem => ({
  id: uuid(200 + n),
  modelId: model.id,
  fileReferenceId: uuid(100 + n),
  role,
  notes: null,
  createdAt: T,
  updatedAt: T,
  reference: reference(n, key, type),
  missing,
});
const FOLDER = 'לקוחה א/קיץ 2027/נייסי';
const view = (files: ModelFileItem[], extra: Partial<ModelFilesView> = {}): ModelFilesView => ({
  workspaceSet: true,
  folder: { reference: reference(0, FOLDER, 'folder'), missing: false },
  files,
  ...extra,
});
const LOCAL: Partial<RuntimeCapabilities> = { canOpenLocalFile: true, canOpenLocalFolder: true, canPickLocalFile: true, canPickLocalFolder: true, canCopyIntoWorkspace: true };

const open = (files: UseCaseOverrides['files'], capabilities: Partial<RuntimeCapabilities> = LOCAL) =>
  renderApp(
    `/models/${model.id}?tab=files`,
    mockUseCases({ models: { get: vi.fn(async () => ok(model)) }, files: { coverImage: vi.fn(async () => ok(null)), ...files } }),
    capabilities,
  );

describe('files tab (docs/02 §8.2, D-09, D-38)', () => {
  it('shows the folder, the Illustrator files and other files; opens Illustrator through the system', async () => {
    const files = [item(1, `${FOLDER}/main.ai`, 'illustrator', 'illustrator_main'), item(2, `${FOLDER}/front.png`, 'image', 'cover')];
    const openFile = vi.fn(async () => ok(null));
    const openFolder = vi.fn(async () => ok(null));
    open({ list: vi.fn(async () => ok(view(files))), open: openFile, openFolder });

    const illustrator = await screen.findByRole('region', { name: t.illustratorTitle });
    expect(within(illustrator).getByText('main.ai')).toBeInTheDocument();
    expect(within(illustrator).getByText(t.main)).toBeInTheDocument();
    const other = screen.getByRole('region', { name: t.otherTitle });
    expect(within(other).getByText(t.cover)).toBeInTheDocument();
    expect(screen.getByText(FOLDER)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: `${t.openIllustrator}: main.ai` }));
    expect(openFile).toHaveBeenCalledWith(uuid(201));
    await userEvent.click(screen.getByRole('button', { name: t.openFolder }));
    expect(openFolder).toHaveBeenCalledWith(model.id);
  });

  it('opening and picking actions are hidden where the runtime cannot (D-38)', async () => {
    open({ list: vi.fn(async () => ok(view([item(1, `${FOLDER}/main.ai`, 'illustrator', 'illustrator_main')]))) }, {});
    expect(await screen.findByText('main.ai')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `${t.openIllustrator}: main.ai` })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.attach })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.openFolder })).not.toBeInTheDocument();
  });

  it('without a workspace: a notice with a link to the settings, no actions', async () => {
    open({ list: vi.fn(async () => ok(view([], { workspaceSet: false, folder: null }))) });
    expect(await screen.findByText(t.noWorkspace, { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.toSettings })).toHaveAttribute('href', '/settings');
    expect(screen.queryByRole('button', { name: t.attach })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.linkFolder })).not.toBeInTheDocument();
  });

  it('a model without a folder offers to link one – never to create one (D-09); attach adds a file and reloads', async () => {
    const list = vi
      .fn<() => Promise<ReturnType<typeof ok<ModelFilesView>>>>()
      .mockResolvedValueOnce(ok(view([], { folder: null })))
      .mockResolvedValue(ok(view([item(1, `${FOLDER}/x.pdf`, 'pdf', 'attachment')])));
    const linkModelFolder = vi.fn(async () => ok(reference(0, FOLDER, 'folder')));
    const attach = vi.fn(async () => ok(item(1, `${FOLDER}/x.pdf`, 'pdf', 'attachment')));
    open({ list, linkModelFolder, attach });

    expect(await screen.findByText(t.noFolder)).toBeInTheDocument();
    expect(screen.getByText(t.folderHint)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /צור תיקייה/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.linkFolder }));
    expect(linkModelFolder).toHaveBeenCalledWith(model.id);
    await userEvent.click(await screen.findByRole('button', { name: t.attach }));
    expect(attach).toHaveBeenCalledWith(model.id);
    expect(await screen.findByText('x.pdf')).toBeInTheDocument();
  });

  it('a missing file is marked in text and can be relinked; a failed open shows the Hebrew message (AT-18)', async () => {
    const relink = vi.fn(async () => ok(item(1, 'אחר/main.ai', 'illustrator', 'illustrator_main')));
    open({
      list: vi.fn(async () => ok(view([item(1, `${FOLDER}/main.ai`, 'illustrator', 'illustrator_main', true), item(2, `${FOLDER}/a.pdf`, 'pdf', 'attachment')]))),
      relink,
      open: vi.fn(async () => err(appError('FILE_NOT_FOUND', 'x'))),
    });

    expect(await screen.findByText(t.missing)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `${t.openIllustrator}: main.ai` })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: `${t.relink}: main.ai` }));
    expect(relink).toHaveBeenCalledWith(uuid(201));

    await userEvent.click(screen.getByRole('button', { name: `${t.open}: a.pdf` }));
    expect(await screen.findByText(he.errors.FILE_NOT_FOUND)).toBeInTheDocument();
  });

  it('unlink asks first and says the file stays on disk; set cover is offered for images only', async () => {
    const unlink = vi.fn(async () => ok(null));
    const setCover = vi.fn(async () => ok(item(2, `${FOLDER}/front.png`, 'image', 'cover')));
    open({ list: vi.fn(async () => ok(view([item(1, `${FOLDER}/main.ai`, 'illustrator', 'illustrator_main'), item(2, `${FOLDER}/front.png`, 'image', 'attachment')]))), unlink, setCover });

    expect(await screen.findByRole('button', { name: `${t.setCover}: front.png` })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `${t.setCover}: main.ai` })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: `${t.setCover}: front.png` }));
    expect(setCover).toHaveBeenCalledWith(uuid(202));

    await userEvent.click(screen.getByRole('button', { name: `${t.unlink}: main.ai` }));
    const dialog = screen.getByRole('dialog', { name: t.unlinkTitle });
    expect(within(dialog).getByText(fill(t.unlinkConfirm, { name: 'main.ai' }))).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: t.unlink }));
    expect(unlink).toHaveBeenCalledWith(uuid(201));
    expect(await screen.findByText(t.unlinked)).toBeInTheDocument();
  });
});

describe('cover image (docs/02 §6, §8)', () => {
  it('the files tab shows the cover and chooses one in one step; the button says replace when there is one', async () => {
    const list = vi
      .fn<() => Promise<ReturnType<typeof ok<ModelFilesView>>>>()
      .mockResolvedValueOnce(ok(view([])))
      .mockResolvedValue(ok(view([item(2, `${FOLDER}/front.png`, 'image', 'cover')])));
    const chooseCover = vi.fn(async () => ok(item(2, `${FOLDER}/front.png`, 'image', 'cover')));
    open({ list, chooseCover });

    const section = await screen.findByRole('region', { name: t.coverTitle });
    expect(within(section).getByRole('img', { name: he.gallery.noCover })).toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: t.chooseCover }));
    expect(chooseCover).toHaveBeenCalledWith(model.id);
    expect(await within(section).findByRole('button', { name: t.replaceCover })).toBeInTheDocument();
    expect(await screen.findByText(t.coverSet)).toBeInTheDocument();
  });

  it('the gallery and the model card show the cover; without one – the first letter', async () => {
    const coverImage = vi.fn(async (id: string) => ok(id === model.id ? 'data:image/png;base64,AA==' : null));
    const other = { ...model, id: uuid(4), name: 'גולף' } as ModelSummary;
    renderApp(
      '/models/gallery',
      mockUseCases({ models: { list: vi.fn(async () => ok([model, other])) }, clients: { list: vi.fn(async () => ok([])) }, files: { coverImage } }),
    );

    expect(await screen.findByRole('img', { name: fill(t.coverOf, { name: 'נייסי' }) })).toHaveAttribute('src', 'data:image/png;base64,AA==');
    const placeholders = screen.getAllByRole('img', { name: he.gallery.noCover });
    expect(placeholders).toHaveLength(1);
    expect(placeholders[0]).toHaveTextContent('ג');
  });
});

describe('workspace setting (docs/02 §11)', () => {
  it('shows the folder and changes it through the dialog; hidden where folders cannot be picked', async () => {
    const getDevice = vi
      .fn()
      .mockResolvedValueOnce(ok({ workspaceRoot: null, backupDir: null }))
      .mockResolvedValue(ok({ workspaceRoot: 'D:\\עבודה', backupDir: null }));
    const chooseWorkspace = vi.fn(async () => ok({ workspaceRoot: 'D:\\עבודה', backupDir: null }));
    const settingsCases = mockUseCases({
      settings: { getDevice, chooseWorkspace },
      sizes: { list: vi.fn(async () => ok([])) },
      sizeSets: { list: vi.fn(async () => ok([])) },
      parameterDictionary: { list: vi.fn(async () => ok([])) },
      modelTypes: { list: vi.fn(async () => ok([])) },
      modelCategories: { list: vi.fn(async () => ok([])) },
    });
    const { unmount } = renderApp('/settings', settingsCases, LOCAL);

    const panel = await screen.findByRole('region', { name: he.settings.workspaceTitle });
    expect(await within(panel).findByText(he.settings.workspaceNone)).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole('button', { name: he.settings.chooseWorkspace }));
    expect(chooseWorkspace).toHaveBeenCalled();
    expect(await within(panel).findByText('D:\\עבודה')).toBeInTheDocument();
    expect(within(panel).getByText(he.settings.changeNotice)).toBeInTheDocument();
    unmount();

    renderApp('/settings', settingsCases, {});
    await waitFor(() => expect(screen.getByRole('heading', { name: he.settings.title })).toBeInTheDocument());
    expect(screen.queryByRole('region', { name: he.settings.workspaceTitle })).not.toBeInTheDocument();
  });
});

describe('after creating a model (docs/02 §7 messages, D-18)', () => {
  it('reports copied and failed Illustrator files; a failure never throws', async () => {
    const { prepareNewModel } = await import('../features/files/prepareNewModel');
    const withOutcome = (outcome: object | Error) =>
      mockUseCases({ files: { prepareNewModel: vi.fn(async () => (outcome instanceof Error ? Promise.reject(outcome) : ok(outcome))) } as Partial<UseCases['files']> });

    expect(await prepareNewModel(withOutcome({ workspaceSet: false, copiedFiles: 0, failedFiles: 0 }), model.id)).toEqual([]);
    expect(await prepareNewModel(withOutcome({ workspaceSet: true, copiedFiles: 2, failedFiles: 1 }), model.id)).toEqual([
      fill(t.copiedFiles, { count: 2 }),
      fill(t.copyFailed, { count: 1 }),
    ]);
    expect(await prepareNewModel(withOutcome({ workspaceSet: true, copiedFiles: 0, failedFiles: 0 }), model.id)).toEqual([]);
    expect(await prepareNewModel(withOutcome(new Error('x')), model.id)).toEqual([t.prepareFailed]);
  });
});
