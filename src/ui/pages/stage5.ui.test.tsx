import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { UseCases, VersionDetail, WorkingTableView } from '../../application/UseCases';
import type { VersionValue } from '../../domain/versions/Version';
import type { WorkingTableCell } from '../../domain/workingTable/WorkingTableCell';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { VersionSummary } from '../../ports/repositories/VersionRepository';
import type { RuntimeCapabilities } from '../../ports/RuntimeCapabilities';
import { appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { err, ok } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { mockUseCases, renderApp, type UseCaseOverrides } from '../testing/renderApp';

// Stage 5 screens with mocked use cases: correction marks in the working table, the corrections tab,
// versions (create, view, status, export) – docs/02 §8.7–8.9; BR-13 – BR-15, D-05, D-11, D-14, D-27; AT-14 – AT-17A.

const T = '2026-11-02T08:00:00.000Z' as IsoDateTime;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;
const LABELS = ['8', '10', '12'];
const VALUES = [27.5, 29, 30.5];

const model = { id: uuid(3), name: 'חצאית', clientId: uuid(1), seasonId: uuid(2), clientName: 'לקוחה א', seasonName: 'חורף 2027', status: 'draft', modelNumber: null, archivedAt: null } as unknown as ModelSummary;
const sizes = LABELS.map((label, i) => ({ id: uuid(100 + i), label, generalOrder: i + 1, modelSizeId: uuid(200 + i) }));
const A = { id: uuid(300), letter: 'A', name: 'אורך' };

const cell = (i: number, extra: Partial<WorkingTableCell> = {}): WorkingTableCell => ({
  id: uuid(400 + i),
  modelId: model.id,
  modelParameterId: A.id as Uuid,
  modelSizeId: (sizes[i]?.modelSizeId ?? '') as Uuid,
  computedValue: VALUES[i] ?? 0,
  finalValue: VALUES[i] ?? 0,
  isManuallyEdited: false,
  correctionType: null,
  correctionNote: null,
  calculatedAt: T,
  createdAt: T,
  updatedAt: T,
  ...extra,
});
const full = () => VALUES.map((_, i) => cell(i));
const view = (cells: WorkingTableCell[]): WorkingTableView => ({
  sizes,
  baseSizeId: sizes[1]?.id ?? null,
  parameters: [A],
  cells,
  lastCalculatedAt: T,
  missingCells: LABELS.length - cells.length,
  manualCount: 0,
});

const version = (n: number, extra: Partial<VersionSummary> = {}): VersionSummary => ({
  id: uuid(500 + n),
  modelId: model.id,
  versionNumber: n,
  status: 'sent_for_sample',
  notes: null,
  baseSizeId: uuid(101),
  baseSizeLabel: '10',
  modelNameSnapshot: 'חצאית',
  createdAt: T,
  updatedAt: T,
  valueCount: 3,
  correctionCount: 1,
  ...extra,
});
const detail = (v: VersionSummary): VersionDetail => ({
  version: v,
  sizes: sizes.map((s) => ({ sizeId: s.id, label: s.label })),
  parameters: [A],
  values: VALUES.map(
    (value, i): VersionValue => ({
      id: uuid(600 + i),
      versionId: v.id,
      sourceModelParameterId: A.id as Uuid,
      letter: 'A',
      parameterName: 'אורך',
      parameterSortOrder: 1,
      sizeId: sizes[i]?.id as Uuid,
      sizeLabel: LABELS[i] ?? '',
      sizeSortOrder: i + 1,
      value: i === 1 ? 3.75 : value,
      correctionType: i === 2 ? 'professional_change' : null,
      correctionNote: i === 2 ? 'להרחיב' : null,
      createdAt: T,
    }),
  ),
});

const open = (tab: string, overrides: UseCaseOverrides, capabilities: Partial<RuntimeCapabilities> = {}) =>
  renderApp(`/models/${model.id}?tab=${tab}`, mockUseCases({ models: { get: vi.fn(async () => ok(model)) }, ...overrides }), capabilities);

const cellName = (size: string, value: string) => `${fill(he.workingTable.cellLabel, { letter: 'A', size })}: ${value}`;

describe('correction marks in the working table (BR-14, BR-15; AT-16)', () => {
  it('a marked cell has a colour class, an icon and its type and note in the label; a legend explains the colours', async () => {
    const get = vi.fn(async () => ok(view(full().map((c, i) => (i === 0 ? { ...c, correctionType: 'factory_deviation' as const, correctionNote: 'המפעל תפר 28' } : c)))));
    open('workingTable', { workingTable: { get } });

    const marked = await screen.findByRole('button', { name: `${cellName('8', '27.5')} – ${he.correctionType.factory_deviation}: המפעל תפר 28` });
    expect(marked.closest('td')).toHaveClass('cell--factory_deviation');
    expect(marked).toHaveAttribute('title', 'המפעל תפר 28');
    expect(screen.getAllByText(he.correctionType.professional_change).length).toBeGreaterThan(0); // legend
  });

  it('"mark correction" works on the selected cell: type is required, the value does not change', async () => {
    const markCorrection = vi.fn(async () => ok(cell(1, { correctionType: 'professional_change', correctionNote: 'להרחיב' })));
    const get = vi.fn(async () => ok(view(full())));
    open('workingTable', { workingTable: { get, markCorrection } });

    const markButton = await screen.findByRole('button', { name: he.workingTable.markCorrection });
    expect(markButton).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: cellName('10', '29') }));
    await userEvent.click(markButton);

    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText(new RegExp(he.corrections.type)), he.correctionType.professional_change);
    await userEvent.type(within(dialog).getByLabelText(he.corrections.note), 'להרחיב');
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));

    expect(markCorrection).toHaveBeenCalledWith(cell(1).id, { correctionType: 'professional_change', correctionNote: 'להרחיב' });
    expect(await screen.findByText(he.corrections.saved)).toBeInTheDocument();
  });

  it('"create version" is disabled while cells are missing (D-27)', async () => {
    open('workingTable', { workingTable: { get: vi.fn(async () => ok(view(full().slice(0, 2)))) } });
    expect(await screen.findByRole('button', { name: he.workingTable.createVersion })).toBeDisabled();
  });
});

describe('copying the table for the product file (D-43)', () => {
  const copyable: Partial<RuntimeCapabilities> = { canCopyToClipboard: true };
  const openVersion = async (copyTable: UseCases['versions']['copyTable'], capabilities: Partial<RuntimeCapabilities> = copyable) => {
    open(
      'versions',
      { workingTable: { get: vi.fn(async () => ok(view(full()))) }, versions: { list: vi.fn(async () => ok([version(1)])), get: vi.fn(async () => ok(detail(version(1)))), copyTable } },
      capabilities,
    );
    await userEvent.click(await screen.findByRole('button', { name: he.versions.view }));
    await screen.findByRole('heading', { name: fill(he.versions.viewTitle, { number: 1 }) });
  };

  it('hidden where the runtime has no clipboard (canCopyToClipboard)', async () => {
    await openVersion(vi.fn(), {});
    expect(screen.queryByRole('button', { name: he.tableCopy.sample })).not.toBeInTheDocument();
  });

  it('a version: "copy for sample" and "copy for production"; Ctrl+C in the table copies every size, in any keyboard layout', async () => {
    const copyTable = vi.fn(async () => ok(null));
    await openVersion(copyTable);

    await userEvent.click(screen.getByRole('button', { name: he.tableCopy.sample }));
    expect(copyTable).toHaveBeenLastCalledWith(version(1).id, 'sample');
    expect(await screen.findByText(he.tableCopy.copied)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: he.tableCopy.production }));
    expect(copyTable).toHaveBeenLastCalledWith(version(1).id, 'production');

    copyTable.mockClear();
    await userEvent.click(screen.getByLabelText(cellName('10', '3.75')));
    await userEvent.keyboard('{Control>}c{/Control}');
    expect(copyTable).toHaveBeenCalledWith(version(1).id, 'production');
    // A Hebrew layout sends "ב" for the C key.
    fireEvent.keyDown(screen.getByLabelText(cellName('8', '27.5')), { key: 'ב', code: 'KeyC', ctrlKey: true });
    expect(copyTable).toHaveBeenCalledTimes(2);
  });

  it('a failed copy says why', async () => {
    await openVersion(vi.fn(async () => err(appError('VALIDATION_FAILED', 'table_copy_empty', { reason: 'table_copy_empty' }))));
    await userEvent.click(screen.getByRole('button', { name: he.tableCopy.sample }));
    expect(await screen.findByText(he.rules.table_copy_empty)).toBeInTheDocument();
  });

  it('the working table: Ctrl+C on a cell copies every size; Ctrl+C inside the cell editor is left to the field', async () => {
    const copyTable = vi.fn(async () => ok(null));
    open('workingTable', { workingTable: { get: vi.fn(async () => ok(view(full()))), copyTable } }, copyable);

    const cell10 = await screen.findByRole('button', { name: cellName('10', '29') });
    await userEvent.click(cell10);
    await userEvent.keyboard('{Control>}c{/Control}');
    expect(copyTable).toHaveBeenCalledWith(model.id, 'production');

    await userEvent.dblClick(cell10);
    await userEvent.keyboard('{Control>}c{/Control}');
    expect(screen.getByRole('textbox', { name: fill(he.workingTable.cellLabel, { letter: 'A', size: '10' }) })).toBeInTheDocument();
    expect(copyTable).toHaveBeenCalledTimes(1);
  });
});

describe('corrections tab (docs/02 §8.9)', () => {
  it('lists the marks of the current round with type as text; remove clears one', async () => {
    const marked = cell(2, { correctionType: 'professional_change', correctionNote: 'להרחיב' });
    const get = vi.fn().mockResolvedValueOnce(ok(view([cell(0), cell(1), marked]))).mockResolvedValue(ok(view(full())));
    const clearCorrection = vi.fn(async () => ok(cell(2)));
    open('corrections', { workingTable: { get, clearCorrection } });

    const row = (await screen.findByText('להרחיב')).closest('tr') as HTMLElement;
    expect(within(row).getByText(he.correctionType.professional_change)).toBeInTheDocument();
    expect(within(row).getByText('30.5')).toBeInTheDocument();
    await userEvent.click(within(row).getByRole('button', { name: he.corrections.remove }));

    expect(clearCorrection).toHaveBeenCalledWith(marked.id);
    expect(await screen.findByText(he.corrections.empty)).toBeInTheDocument();
  });
});

describe('versions tab (docs/02 §8.8; AT-14, AT-15)', () => {
  const versionsUseCases = (extra: Partial<UseCases['versions']> = {}) => ({
    workingTable: { get: vi.fn(async () => ok(view(full()))) },
    versions: { list: vi.fn(async () => ok([version(1)])), get: vi.fn(async () => ok(detail(version(1)))), ...extra },
  });

  it('empty list: "no versions"; create is disabled with a reason when the table was never calculated', async () => {
    open('versions', { workingTable: { get: vi.fn(async () => ok(view([]))) }, versions: { list: vi.fn(async () => ok([])) } });
    expect(await screen.findByText(he.versions.empty)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: he.versions.create })).toBeDisabled();
    expect(screen.getByText(he.versions.emptyNoTable)).toBeInTheDocument();
  });

  it('creates version 2: number shown, status defaults to draft, marks notice; success message', async () => {
    const create = vi.fn(async () => ok(version(2, { status: 'draft' })));
    open('versions', versionsUseCases({ create }));

    await userEvent.click(await screen.findByRole('button', { name: he.versions.create }));
    const dialog = await screen.findByRole('dialog', { name: fill(he.versions.createTitle, { number: 2 }) });
    expect(within(dialog).getByLabelText(new RegExp(he.versions.status))).toHaveValue('draft');
    expect(within(dialog).getByText(he.versions.marksNotice)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: he.versions.create }));

    expect(create).toHaveBeenCalledWith(model.id, { status: 'draft', notes: '' });
    expect(await screen.findByText(fill(he.versions.created, { number: 2 }))).toBeInTheDocument();
  });

  it('a blocked create shows the reason with the count (D-27)', async () => {
    const create = vi.fn(async () => err(appError('VALIDATION_FAILED', 'version_table_incomplete', { reason: 'version_table_incomplete', count: 4 })));
    open('versions', versionsUseCases({ create }));
    await userEvent.click(await screen.findByRole('button', { name: he.versions.create }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: he.versions.create }));
    expect(await screen.findByText(he.rules.version_table_incomplete.replace('{count}', '4'))).toBeInTheDocument();
  });

  it('a version opens read-only with its values (quarter values as entered) and its marks; status and notes can be saved', async () => {
    const update = vi.fn(async () => ok(version(1, { status: 'awaiting_corrections' })));
    open('versions', versionsUseCases({ update }));

    expect(await screen.findByText(he.versionStatus.sent_for_sample)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: he.versions.view }));

    expect(await screen.findByRole('heading', { name: fill(he.versions.viewTitle, { number: 1 }) })).toBeInTheDocument();
    expect(screen.getByLabelText(cellName('10', '3.75'))).toBeInTheDocument();
    expect(screen.getByLabelText(`${cellName('12', '30.5')} – ${he.correctionType.professional_change}: להרחיב`)).toHaveClass('cell--professional_change');
    expect(screen.queryByRole('button', { name: cellName('8', '27.5') })).not.toBeInTheDocument(); // not editable

    await userEvent.selectOptions(screen.getByLabelText(new RegExp(he.versions.status)), he.versionStatus.awaiting_corrections);
    await userEvent.click(screen.getByRole('button', { name: he.app.save }));
    expect(update).toHaveBeenCalledWith(version(1).id, { status: 'awaiting_corrections', notes: '' });
  });

  it('export is shown only when the runtime can save files (canExportFile)', async () => {
    open('versions', versionsUseCases());
    await userEvent.click(await screen.findByRole('button', { name: he.versions.view }));
    await screen.findByRole('heading', { name: fill(he.versions.viewTitle, { number: 1 }) });
    expect(screen.queryByRole('button', { name: he.versions.export.sample })).not.toBeInTheDocument();
  });

  it('export: sample and production, PDF or Excel; the suggested file name is the model name and number (D-11, 2026-11-30)', async () => {
    const exportVersion = vi.fn(async () => ok({ saved: true }));
    const numbered = { ...model, name: 'מניח', modelNumber: '263623' } as ModelSummary;
    open('versions', { ...versionsUseCases({ export: exportVersion }), models: { get: vi.fn(async () => ok(numbered)) } }, { canExportFile: true });
    await userEvent.click(await screen.findByRole('button', { name: he.versions.view }));

    await userEvent.click(await screen.findByRole('button', { name: he.versions.export.sample }));
    expect(exportVersion).toHaveBeenCalledWith(version(1).id, { kind: 'sample', format: 'pdf', fileName: 'מניח 263623' });
    expect(await screen.findByText(he.versions.export.saved)).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText(he.versions.export.format), 'Excel');
    await userEvent.click(screen.getByRole('button', { name: he.versions.export.production }));
    expect(exportVersion).toHaveBeenLastCalledWith(version(1).id, { kind: 'production', format: 'xlsx', fileName: 'מניח 263623' });
  });

  it('a model without a number: the suggested file name is the model name', async () => {
    const exportVersion = vi.fn(async () => ok({ saved: true }));
    open('versions', versionsUseCases({ export: exportVersion }), { canExportFile: true });
    await userEvent.click(await screen.findByRole('button', { name: he.versions.view }));

    await userEvent.click(await screen.findByRole('button', { name: he.versions.export.sample }));
    expect(exportVersion).toHaveBeenCalledWith(version(1).id, { kind: 'sample', format: 'pdf', fileName: 'חצאית' });
  });
});
