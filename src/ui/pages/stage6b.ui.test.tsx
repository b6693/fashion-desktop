import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { BaseTablePreview, UseCases } from '../../application/UseCases';
import { analyzeBaseTable } from '../../domain/import/baseTable';
import type { CellValue } from '../../domain/import/xlsxRead';
import type { ClientSummary } from '../../ports/repositories/ClientRepository';
import type { LookupItemWithUsage } from '../../ports/repositories/LookupRepository';
import type { SeasonSummary } from '../../ports/repositories/SeasonRepository';
import { appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { err, ok } from '../../shared/Result';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { mockUseCases, renderApp } from '../testing/renderApp';

// Stage 6ב screen with mocked use cases: target → file → preview → details (docs/02 §13, BR-23).

const t = he.baseTableImport;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;
const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'];
const A = [59, 62, 65, 68, 71, 74, 77, 80];
const B = [59, 62, 65, 68, 71, 74, 76, 78];

const grid: CellValue[][] = [
  [...[...LABELS].reverse(), null],
  [...[...A].reverse(), 'A'],
  [...[...B].reverse(), 'B'],
  [...[...B].reverse(), 'B'],
];
const analysis = analyzeBaseTable(grid);
if (!analysis.ok) throw new Error('fixture');
const preview: BaseTablePreview = {
  fileName: 'בסיס בנות.xlsx',
  table: analysis.table,
  sizeMatches: Object.fromEntries(analysis.table.sizes.map((s) => [s.key, s.label === '12' ? null : { sizeId: uuid(100), isActive: true }])),
};
const keyOf = (label: string) => preview.table.sizes.find((s) => s.label === label)?.key ?? '';

const sarafan = { id: uuid(4), name: 'סרפן', isActive: true, sortOrder: 1, usageCount: 0 } as unknown as LookupItemWithUsage;
const client = { id: uuid(1), name: 'לקוחה א' } as unknown as ClientSummary;
const season = { id: uuid(2), name: 'חורף 2027', clientId: client.id } as unknown as SeasonSummary;

const importUseCases = (overrides: Partial<UseCases['baseTableImport']> = {}) => {
  const readFile = vi.fn<UseCases['baseTableImport']['readFile']>(async () => ok(preview));
  const save = vi.fn<UseCases['baseTableImport']['save']>(async () => ok({ kind: 'master' as const, id: uuid(700) }));
  return {
    readFile,
    save,
    useCases: mockUseCases({
      baseTableImport: { readFile, save, ...overrides },
      sizeSets: { list: vi.fn(async () => ok([])) },
      modelTypes: { list: vi.fn(async () => ok([sarafan])) },
      modelCategories: { list: vi.fn(async () => ok([])) },
      clients: { list: vi.fn(async () => ok([client])) },
      seasons: { listByClient: vi.fn(async () => ok([season])) },
      masterModels: { get: vi.fn(async () => err(appError('NOT_FOUND', 'x'))) },
      models: { get: vi.fn(async () => err(appError('NOT_FOUND', 'x'))) },
    }),
  };
};

const next = () => userEvent.click(screen.getByRole('button', { name: he.wizard.next }));
const toPreview = async () => {
  await next();
  await userEvent.click(screen.getByRole('button', { name: t.chooseFile }));
  await screen.findByRole('heading', { name: t.steps.preview });
};

describe('import screen (docs/02 §13, BR-23)', () => {
  it('the entry in the master library and the file button need canImportFile', async () => {
    const { useCases } = importUseCases();
    const list = mockUseCases({ masterModels: { list: vi.fn(async () => ok([])) }, modelTypes: { list: vi.fn(async () => ok([])) }, modelCategories: { list: vi.fn(async () => ok([])) } });
    const shown = renderApp('/master-models', list, { canImportFile: true });
    expect(await screen.findByRole('link', { name: t.open })).toHaveAttribute('href', '/import?kind=master');
    shown.unmount();
    renderApp('/master-models', list);
    await screen.findByText(he.masterModels.empty);
    expect(screen.queryByRole('link', { name: t.open })).not.toBeInTheDocument();

    renderApp('/import', useCases);
    await next();
    expect(screen.getByText(t.unavailable)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.chooseFile })).not.toBeInTheDocument();
  });

  it('as a master: preview in ascending order, base size required, defaults kept, saved and opened', async () => {
    const { save, useCases } = importUseCases();
    const { router } = renderApp('/import?kind=master', useCases, { canImportFile: true });
    expect(screen.getByRole('radio', { name: t.targets.master })).toBeChecked();
    await toPreview();

    const sizes = screen.getByRole('list', { name: t.sizesTitle });
    expect(within(sizes).getAllByRole('listitem').map((li) => li.querySelector('bdi')?.textContent)).toEqual(LABELS);
    expect(within(sizes).getByText(t.newSize)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: `${t.columns.name} A` })).toHaveValue(fill(t.defaultName, { letter: 'A' }));
    const rows = screen.getAllByRole('row');
    expect(rows[1]).toHaveTextContent(he.grading.methods.fixed);
    expect(rows[2]).toHaveTextContent(he.grading.methods.range);
    expect(rows[3]).toHaveTextContent(t.rowIssues.duplicate_letter);
    expect(screen.getAllByRole('checkbox', { name: `${t.include} B` }).map((c) => (c as HTMLInputElement).checked)).toEqual([true, false]);

    await next();
    expect(screen.getByRole('alert')).toHaveTextContent(t.chooseBase);
    await userEvent.click(screen.getByRole('radio', { name: `${t.base} 6` }));
    await userEvent.clear(screen.getByRole('textbox', { name: `${t.columns.name} A` }));
    await userEvent.type(screen.getByRole('textbox', { name: `${t.columns.name} A` }), 'אורך');
    await next();

    expect(await screen.findByLabelText(new RegExp(`^${he.masterModels.fields.name}`))).toHaveValue('בסיס בנות');
    await userEvent.selectOptions(screen.getByLabelText(new RegExp(`^${he.masterModels.fields.type}`)), sarafan.name);
    await userEvent.click(screen.getByRole('button', { name: t.saveMaster }));

    expect(save).toHaveBeenCalledWith({
      table: preview.table,
      choices: {
        baseSizeKey: keyOf('6'),
        sizeKeys: LABELS.map(keyOf),
        parameters: [
          { key: preview.table.rows[0]?.key, letter: 'A', name: 'אורך' },
          { key: preview.table.rows[1]?.key, letter: 'B', name: fill(t.defaultName, { letter: 'B' }) },
        ],
      },
      target: {
        type: 'master',
        master: {
          name: 'בסיס בנות',
          modelTypeId: sarafan.id,
          categoryId: null,
          status: 'active',
          notes: fill(t.defaultNotes, { name: 'בסיס בנות.xlsx' }),
          sizeSetId: null,
          newSizeSetName: fill(t.newSetName, { name: 'בסיס בנות' }),
        },
      },
    });
    await waitFor(() => expect(router.state.location.pathname).toBe(`/master-models/${uuid(700)}`));
  });

  it('a file that cannot be read shows the reason and stays on the file step', async () => {
    const { useCases } = importUseCases({ readFile: vi.fn(async () => err(appError('VALIDATION_FAILED', 'x', { reason: 'import_file_unreadable' }))) });
    renderApp('/import', useCases, { canImportFile: true });
    await next();
    await userEvent.click(screen.getByRole('button', { name: t.chooseFile }));
    expect(await screen.findByRole('alert')).toHaveTextContent(he.rules.import_file_unreadable);
    expect(screen.getByRole('heading', { name: t.steps.file })).toBeInTheDocument();
  });

  it('as a model: the wizard details; a server error on a parameter name returns to the preview', async () => {
    const firstKey = preview.table.rows[0]?.key ?? '';
    const save = vi
      .fn<UseCases['baseTableImport']['save']>()
      .mockResolvedValueOnce(err(appError('VALIDATION_FAILED', 'x', { [`name:${firstKey}`]: 'too_long' })))
      .mockResolvedValueOnce(ok({ kind: 'model', id: uuid(3) }));
    const { useCases } = importUseCases({ save });
    const { router } = renderApp('/import?kind=model', useCases, { canImportFile: true });
    expect(screen.getByRole('radio', { name: t.targets.model })).toBeChecked();
    await toPreview();
    await userEvent.click(screen.getByRole('radio', { name: `${t.base} 3` }));
    await next();

    await userEvent.selectOptions(await screen.findByLabelText(new RegExp(`^${he.models.fields.clientId}`)), client.name);
    await userEvent.selectOptions(await screen.findByLabelText(new RegExp(`^${he.models.fields.seasonId}`)), season.name);
    expect(screen.getByLabelText(new RegExp(`^${he.models.fields.name}`))).toHaveValue('בסיס בנות');
    await userEvent.selectOptions(screen.getByLabelText(new RegExp(`^${he.models.fields.modelTypeId}`)), sarafan.name);
    await userEvent.click(screen.getByRole('button', { name: t.saveModel }));

    expect(await screen.findByRole('heading', { name: t.steps.preview })).toBeInTheDocument();
    expect(screen.getByText(he.fieldErrors.too_long)).toBeInTheDocument();
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ target: { type: 'model', model: expect.objectContaining({ clientId: client.id, seasonId: season.id, modelTypeId: sarafan.id }) } }),
    );

    await next();
    await userEvent.click(screen.getByRole('button', { name: t.saveModel }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/models/${uuid(3)}`));
  });
});

describe('missing values are not filled in (BR-23, decided 2026-11-25)', () => {
  it('an active master blocked by a missing value names the size and the two ways out', async () => {
    // Like the boys' shirt file: the smallest size has no value for parameter C.
    const C: CellValue[] = [...[...A].reverse().slice(0, -1), null, 'C'];
    const gaps = analyzeBaseTable([grid[0] ?? [], grid[1] ?? [], C]);
    if (!gaps.ok) throw new Error('fixture');
    const withGap: BaseTablePreview = { ...preview, table: gaps.table, sizeMatches: Object.fromEntries(gaps.table.sizes.map((s) => [s.key, { sizeId: uuid(100), isActive: true }])) };
    const save = vi.fn(async () => err(appError('VALIDATION_FAILED', 'x', { reason: 'master_parameters_without_method', text: 'C' })));
    const { useCases } = importUseCases({ readFile: vi.fn(async () => ok(withGap)), save });
    renderApp('/import?kind=master', useCases, { canImportFile: true });
    await toPreview();

    expect(screen.getAllByRole('row')[2]).toHaveTextContent(fill(t.missing, { sizes: '3' }));
    await userEvent.click(screen.getByRole('radio', { name: `${t.base} 6` }));
    await next();
    await userEvent.selectOptions(await screen.findByLabelText(new RegExp(`^${he.masterModels.fields.type}`)), sarafan.name);
    await userEvent.click(screen.getByRole('button', { name: t.saveMaster }));

    expect(await screen.findByRole('alert')).toHaveTextContent(fill(he.rules.master_parameters_without_method, { text: 'C' }));
    expect(screen.getByText(fill(t.missingHint, { sizes: '3' }))).toBeInTheDocument();
  });
});
