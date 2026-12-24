import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CalculationSummary, UseCases, WorkingTableView } from '../../application/UseCases';
import type { WorkingTableCell } from '../../domain/workingTable/WorkingTableCell';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { Uuid } from '../../shared/ids';
import { ok } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { mockUseCases, renderApp } from '../testing/renderApp';

// Stage 4 screen with mocked use cases: the working table tab (docs/02 §8.7; BR-10, BR-12, D-26; AT-11 – AT-13).

const T = '2026-10-22T08:00:00.000Z' as IsoDateTime;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;
const t = he.workingTable;
const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'];
const VALUES = [59, 62, 65, 68, 71, 74, 77, 80];

const model = {
  id: uuid(3),
  name: 'סרפן בנות',
  clientId: uuid(1),
  seasonId: uuid(2),
  clientName: 'לקוחה א',
  seasonName: 'חורף 2027',
  status: 'draft',
  modelNumber: null,
  archivedAt: null,
} as unknown as ModelSummary;

const sizes = LABELS.map((label, i) => ({ id: uuid(100 + i), label, generalOrder: i + 1, modelSizeId: uuid(200 + i) }));
const A = { id: uuid(300), letter: 'A', name: 'רוחב חזה' };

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

const view = (cells: WorkingTableCell[], extra: Partial<WorkingTableView> = {}): WorkingTableView => ({
  sizes,
  baseSizeId: sizes[3]?.id ?? null,
  parameters: [A],
  cells,
  lastCalculatedAt: cells.length > 0 ? T : null,
  missingCells: LABELS.length - cells.length,
  manualCount: cells.filter((c) => c.isManuallyEdited).length,
  ...extra,
});
const full = () => VALUES.map((_, i) => cell(i));
const summary = (extra: Partial<CalculationSummary> = {}): CalculationSummary => ({
  blocking: [],
  updated: 8,
  manualKept: 0,
  manualOverwritten: 0,
  failed: [],
  warnings: [],
  ...extra,
});

const open = (workingTable: Partial<UseCases['workingTable']>) =>
  renderApp(`/models/${model.id}?tab=workingTable`, mockUseCases({ models: { get: vi.fn(async () => ok(model)) }, workingTable }));

const rowValues = () => Array.from(screen.getAllByRole('row')[1]?.querySelectorAll('td') ?? [], (td) => td.textContent?.replace('✎', ''));

describe('working table tab (docs/02 §8.7)', () => {
  it('before the first calculation: empty state; calculating shows the table and the counts (AT-06)', async () => {
    const get = vi.fn().mockResolvedValueOnce(ok(view([]))).mockResolvedValue(ok(view(full())));
    const calculate = vi.fn(async () => ok(summary()));
    open({ get, calculate });

    expect(await screen.findByText(t.notCalculated)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.reset })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /רענון/ })).not.toBeInTheDocument(); // D-26

    await userEvent.click(screen.getByRole('button', { name: t.calculate }));

    expect(calculate).toHaveBeenCalledWith(model.id, 'calculate');
    expect(await screen.findByText(fill(t.calculated, { updated: 8, kept: 0 }))).toBeInTheDocument();
    expect(rowValues()).toEqual(VALUES.map(String));
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([t.parameterColumn, '3', '4', '5', `6 (${t.baseColumn})`, '7', '8', '10', '12']);
  });

  it('a manual cell has an accessible mark and its computed value as a tooltip (AT-11)', async () => {
    const cells = full().map((c, i) => (i === 5 ? { ...c, finalValue: 75, isManuallyEdited: true } : c));
    open({ get: vi.fn(async () => ok(view(cells))) });

    const manual = await screen.findByRole('button', { name: new RegExp(`^${fill(t.cellLabel, { letter: 'A', size: '8' })}: 75 \\(${t.manualMark}`) });
    expect(manual).toHaveAttribute('title', fill(t.computedValue, { value: '74' }));
  });

  it('edits a cell with Enter and saves the number (BR-12)', async () => {
    const editCell = vi.fn(async () => ok(cell(5, { finalValue: 75, isManuallyEdited: true })));
    open({ get: vi.fn(async () => ok(view(full()))), editCell });

    const eight = await screen.findByRole('button', { name: `${fill(t.cellLabel, { letter: 'A', size: '8' })}: 74` });
    eight.focus();
    await userEvent.keyboard('{Enter}');
    const input = screen.getByRole('textbox', { name: fill(t.cellLabel, { letter: 'A', size: '8' }) });
    await userEvent.clear(input);
    await userEvent.type(input, '75{Enter}');

    expect(editCell).toHaveBeenCalledWith(cell(5).id, 75);
    expect(await screen.findByText(t.edited)).toBeInTheDocument();
  });

  it('arrow keys move between cells; like the export, the right arrow goes to the next size', async () => {
    open({ get: vi.fn(async () => ok(view(full()))) });

    const six = await screen.findByRole('button', { name: `${fill(t.cellLabel, { letter: 'A', size: '6' })}: 68` });
    six.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toHaveAccessibleName(`${fill(t.cellLabel, { letter: 'A', size: '7' })}: 71`);
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(document.activeElement).toHaveAccessibleName(`${fill(t.cellLabel, { letter: 'A', size: '5' })}: 65`);
  });

  describe('leaving a cell after editing – the arrow keys keep working through it', () => {
    const name = (size: string, v: string) => `${fill(t.cellLabel, { letter: 'A', size })}: ${v}`;

    it('Escape closes the editor and puts the focus back on the cell', async () => {
      open({ get: vi.fn(async () => ok(view(full()))) });

      await userEvent.dblClick(await screen.findByRole('button', { name: name('7', '71') }));
      await userEvent.keyboard('{Escape}');

      expect(document.activeElement).toHaveAccessibleName(name('7', '71'));
      await userEvent.keyboard('{ArrowRight}{ArrowLeft}{ArrowLeft}');
      expect(document.activeElement).toHaveAccessibleName(name('6', '68'));
    });

    it('Enter saves and the focus stays on the cell', async () => {
      const editCell = vi.fn(async () => ok(cell(4, { finalValue: 72, isManuallyEdited: true })));
      open({ get: vi.fn(async () => ok(view(full()))), editCell });

      await userEvent.dblClick(await screen.findByRole('button', { name: name('7', '71') }));
      await userEvent.keyboard('{Control>}a{/Control}72{Enter}');

      expect(editCell).toHaveBeenCalledWith(cell(4).id, 72);
      expect(document.activeElement).toHaveAccessibleName(name('7', '71'));
      await userEvent.keyboard('{ArrowRight}');
      expect(document.activeElement).toHaveAccessibleName(name('8', '74'));
    });

    it('clicking elsewhere closes the editor (saving a valid change), so the cell is navigable again', async () => {
      const editCell = vi.fn(async () => ok(cell(4, { finalValue: 72, isManuallyEdited: true })));
      open({ get: vi.fn(async () => ok(view(full()))), editCell });

      await userEvent.dblClick(await screen.findByRole('button', { name: name('7', '71') }));
      await userEvent.keyboard('{Control>}a{/Control}72');
      await userEvent.click(screen.getByRole('button', { name: name('3', '59') }));

      expect(editCell).toHaveBeenCalledWith(cell(4).id, 72);
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
      screen.getByRole('button', { name: name('6', '68') }).focus();
      await userEvent.keyboard('{ArrowRight}{ArrowRight}');
      expect(document.activeElement).toHaveAccessibleName(name('8', '74'));
    });

    it('leaving with an invalid value just closes the editor without saving', async () => {
      const editCell = vi.fn();
      open({ get: vi.fn(async () => ok(view(full()))), editCell });

      await userEvent.dblClick(await screen.findByRole('button', { name: name('7', '71') }));
      await userEvent.keyboard('{Control>}a{/Control}abc');
      await userEvent.click(screen.getByRole('button', { name: name('3', '59') }));

      expect(editCell).not.toHaveBeenCalled();
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    });

    it('one click selects the cell; typing a number starts editing with that number', async () => {
      const editCell = vi.fn(async () => ok(cell(4, { finalValue: 72, isManuallyEdited: true })));
      open({ get: vi.fn(async () => ok(view(full()))), editCell });

      await userEvent.click(await screen.findByRole('button', { name: name('7', '71') }));
      expect(document.activeElement).toHaveAccessibleName(name('7', '71'));
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

      await userEvent.keyboard('72');
      expect(screen.getByRole('textbox', { name: fill(t.cellLabel, { letter: 'A', size: '7' }) })).toHaveValue('72');
      await userEvent.keyboard('{Enter}');
      expect(editCell).toHaveBeenCalledWith(cell(4).id, 72);
    });

    it('opening with Enter selects the current value, so typing replaces it', async () => {
      const editCell = vi.fn(async () => ok(cell(4, { finalValue: 70, isManuallyEdited: true })));
      open({ get: vi.fn(async () => ok(view(full()))), editCell });

      (await screen.findByRole('button', { name: name('7', '71') })).focus();
      await userEvent.keyboard('{Enter}70{Enter}');

      expect(editCell).toHaveBeenCalledWith(cell(4).id, 70);
    });

    it('empty cells are focusable, so the arrows pass through them', async () => {
      const cells = full().filter((_, i) => i !== 4); // no cell for size 7
      open({ get: vi.fn(async () => ok(view(cells))) });

      (await screen.findByRole('button', { name: name('6', '68') })).focus();
      await userEvent.keyboard('{ArrowRight}');
      expect(document.activeElement).toHaveAccessibleName(`${fill(t.cellLabel, { letter: 'A', size: '7' })}: ${t.emptyCell}`);
      await userEvent.keyboard('{ArrowRight}');
      expect(document.activeElement).toHaveAccessibleName(name('8', '74'));
    });
  });

  it('"reset and calculate" asks first, with the number of manual values (AT-13)', async () => {
    const cells = full().map((c, i) => (i === 5 ? { ...c, finalValue: 75, isManuallyEdited: true } : c));
    const calculate = vi.fn(async () => ok(summary({ manualOverwritten: 1 })));
    open({ get: vi.fn(async () => ok(view(cells))), calculate });

    await userEvent.click(await screen.findByRole('button', { name: t.reset }));
    const dialog = screen.getByRole('dialog', { name: t.resetTitle });
    expect(within(dialog).getByText(fill(t.resetConfirm, { count: 1 }))).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: he.app.cancel }));
    expect(calculate).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: t.reset }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t.reset }));
    expect(calculate).toHaveBeenCalledWith(model.id, 'reset');
    expect(await screen.findByText(t.resetDone)).toBeInTheDocument();
  });

  it('reports parameters that were not calculated and warnings; warns when cells are missing', async () => {
    const calculate = vi.fn(async () =>
      ok(
        summary({
          failed: [{ ...A, items: [{ code: 'missing_manual_transition', transition: { from: '5', to: '6' } }] }],
          warnings: [{ ...A, items: [{ code: 'range_gap', transitions: [{ from: '8', to: '10' }], range: { from: '3', to: '8' } }] }],
        }),
      ),
    );
    open({ get: vi.fn(async () => ok(view(full().slice(0, 7)))), calculate });

    expect(await screen.findByText(fill(t.notUpToDate, { count: 1 }))).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.calculate }));

    expect(await screen.findByText(t.failedTitle)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(fill(he.integrity.issues.missing_manual_transition, { from: '5', to: '6' })))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(fill(he.integrity.warnings.range_gap, { transitions: '8→10', range: '3–8' })))).toBeInTheDocument();
  });

  it('when sizes block the calculation, the reason is shown', async () => {
    const calculate = vi.fn(async () => ok(summary({ blocking: [{ code: 'no_base_size' }], updated: 0 })));
    open({ get: vi.fn(async () => ok(view([]))), calculate });

    await userEvent.click(await screen.findByRole('button', { name: t.calculate }));

    expect(await screen.findByText(he.integrity.blocking.no_base_size)).toBeInTheDocument();
  });
});
