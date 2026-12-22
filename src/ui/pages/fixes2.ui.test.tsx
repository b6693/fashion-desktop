import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { GradingOverview, ParameterGrading, UseCases, WorkingTableView } from '../../application/UseCases';
import { transitionsOf, type SizeRef } from '../../domain/grading/rules';
import type { ModelParameter } from '../../domain/parameters/ModelParameter';
import type { WorkingTableCell } from '../../domain/workingTable/WorkingTableCell';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { DictionaryEntryWithUsage } from '../../ports/repositories/ParameterRepository';
import { appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { err, ok } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { mockUseCases, renderApp } from '../testing/renderApp';

// Client fixes of 2026-12-22 (docs/02-ui-spec.md §8.5 – §8.7):
// 1. the working table shows each parameter's base value and grading rule on its row;
// 2. the grading rule editor is a dialog at the top of the screen – no scrolling down;
// 3. the base size tab changes letters, removes parameters with "✕" and adds them with "+".

const T = '2026-12-22T08:00:00.000Z' as IsoDateTime;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;
const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'];
const sizes: (SizeRef & { isActive: boolean })[] = LABELS.map((label, i) => ({ id: uuid(100 + i), label, generalOrder: i + 1, isActive: true }));
const sizeId = (label: string) => sizes.find((s) => s.label === label)?.id ?? '';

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
  sourceType: 'master',
  baseSizeId: sizeId('6'),
  baseSizeLabel: '6',
} as unknown as ModelSummary;

const parameter = (n: number, letter: string, name: string, extra: Partial<ModelParameter> = {}): ModelParameter => ({
  id: uuid(200 + n),
  modelId: model.id,
  letter,
  name,
  dictionaryId: null,
  sortOrder: n,
  source: 'master',
  sourceMasterParameterId: null,
  sourceModelParameterId: null,
  baseValue: null,
  gradingMethod: null,
  fixedIncrement: null,
  notes: null,
  removedAt: null,
  createdAt: T,
  updatedAt: T,
  ...extra,
});
const A = parameter(1, 'A', 'רוחב חזה', { baseValue: 68, gradingMethod: 'fixed', fixedIncrement: 3 });
const B = parameter(2, 'B', 'אורך', { gradingMethod: 'range' });
const C = parameter(3, 'C', 'שרוול', { baseValue: 20 });

const grading = (p: ModelParameter, extra: Partial<ParameterGrading> = {}): ParameterGrading => ({ parameter: p, ranges: [], manual: [], issues: [], warnings: [], ...extra });
const rangeRule = (n: number, from: string, to: string, increment: number) => ({
  id: uuid(400 + n),
  modelParameterId: B.id,
  fromSizeId: sizeId(from),
  toSizeId: sizeId(to),
  increment,
  notes: null,
  sortOrder: n,
  createdAt: T,
  updatedAt: T,
});
const overview = (parameters: ParameterGrading[]): GradingOverview => ({ activeSizes: sizes, transitions: transitionsOf(sizes), sizes, parameters });
const standardOverview = () =>
  overview([
    grading(A),
    grading(B, { ranges: [rangeRule(1, '3', '8', 3), rangeRule(2, '8', '12', 2)], issues: [{ code: 'missing_base_value' }] }),
    grading(C, { issues: [{ code: 'missing_method' }] }),
  ]);

const cardUseCases = (overrides: Parameters<typeof mockUseCases>[0] = {}) => mockUseCases({ models: { get: vi.fn(async () => ok(model)) }, ...overrides });

describe('1 – base value and grading rule beside each parameter in the working table', () => {
  const columns = LABELS.map((label, i) => ({ id: sizes[i]?.id ?? '', label, generalOrder: i + 1, modelSizeId: uuid(500 + i) }));
  const cell = (p: ModelParameter, i: number): WorkingTableCell => ({
    id: uuid(600 + p.sortOrder * 10 + i),
    modelId: model.id,
    modelParameterId: p.id,
    modelSizeId: (columns[i]?.modelSizeId ?? '') as Uuid,
    computedValue: 50 + i,
    finalValue: 50 + i,
    isManuallyEdited: false,
    correctionType: null,
    correctionNote: null,
    calculatedAt: T,
    createdAt: T,
    updatedAt: T,
  });
  const table: WorkingTableView = {
    sizes: columns,
    baseSizeId: sizeId('6'),
    parameters: [A, B, C].map(({ id, letter, name }) => ({ id, letter, name })),
    cells: [A, B, C].flatMap((p) => LABELS.map((_, i) => cell(p, i))),
    lastCalculatedAt: T,
    missingCells: 0,
    manualCount: 0,
  };
  const open = (extra: Partial<UseCases['workingTable']> = {}, gradingRules: Partial<UseCases['gradingRules']> = {}) =>
    renderApp(
      `/models/${model.id}?tab=workingTable`,
      cardUseCases({
        workingTable: { get: vi.fn(async () => ok(table)), ...extra },
        gradingRules: { overview: vi.fn(async () => ok(standardOverview())), ...gradingRules },
      }),
    );
  const rowOf = (letter: string) => screen.getAllByRole('row').find((r) => r.querySelector('th .parameter-letter')?.textContent === letter);

  it('shows the base value and the rule on the parameter row, between the name and the sizes', async () => {
    open();

    expect(await screen.findByRole('columnheader', { name: he.workingTable.ruleColumn })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent).slice(0, 4)).toEqual([
      he.workingTable.parameterColumn,
      he.workingTable.baseValueColumn,
      he.workingTable.ruleColumn,
      '3',
    ]);
    const a = within(rowOf('A') as HTMLElement);
    expect(a.getAllByRole('cell')[0]).toHaveTextContent('68');
    expect(a.getByRole('button', { name: fill(he.workingTable.editRule, { letter: 'A', name: A.name }) })).toHaveTextContent(`${he.grading.methods.fixed}+3`);
    const b = within(rowOf('B') as HTMLElement);
    expect(b.getAllByRole('cell')[0]).toHaveTextContent(he.baseValues.missingMark);
    expect(b.getByRole('button', { name: fill(he.workingTable.editRule, { letter: 'B', name: B.name }) })).toHaveTextContent('3–8: +3, 8–12: +2');
    expect(within(rowOf('C') as HTMLElement).getByText(he.grading.status.missing)).toBeInTheDocument();
  });

  it('the columns can be hidden, and the choice is remembered', async () => {
    const view = open();
    await screen.findByRole('columnheader', { name: he.workingTable.ruleColumn });

    await userEvent.click(screen.getByRole('checkbox', { name: he.workingTable.showGrading }));
    expect(screen.queryByRole('columnheader', { name: he.workingTable.ruleColumn })).not.toBeInTheDocument();
    view.unmount();

    open();
    expect(await screen.findByRole('checkbox', { name: he.workingTable.showGrading })).not.toBeChecked();
    expect(screen.queryByRole('columnheader', { name: he.workingTable.baseValueColumn })).not.toBeInTheDocument();
  });

  it('a click on the rule opens the editor dialog; saving refreshes the rule; recalculating refreshes the table', async () => {
    const updated = overview([grading({ ...A, fixedIncrement: 2 }), grading(B), grading(C)]);
    const load = vi.fn().mockResolvedValueOnce(ok(standardOverview())).mockResolvedValue(ok(updated));
    const save = vi.fn(async () => ok(grading({ ...A, fixedIncrement: 2 })));
    const get = vi.fn(async () => ok(table));
    const calculateParameter = vi.fn(async () => ok({ blocking: [], updated: 8, manualKept: 0, manualOverwritten: 0, failed: [], warnings: [] }));
    open({ get, calculateParameter }, { overview: load, save });

    await userEvent.click(await screen.findByRole('button', { name: fill(he.workingTable.editRule, { letter: 'A', name: A.name }) }));
    const dialog = screen.getByRole('dialog', { name: fill(he.grading.editorTitle, { letter: 'A', name: A.name }) });
    const increment = within(dialog).getByLabelText(he.grading.fixedIncrement);
    await userEvent.clear(increment);
    await userEvent.type(increment, '2');
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));

    expect(save).toHaveBeenCalledWith(A.id, expect.objectContaining({ method: 'fixed', fixedIncrement: 2 }));
    await waitFor(() => expect(within(rowOf('A') as HTMLElement).getByRole('button', { name: fill(he.workingTable.editRule, { letter: 'A', name: A.name }) })).toHaveTextContent('+2'));

    const gets = get.mock.calls.length;
    await userEvent.click(within(dialog).getByRole('button', { name: he.workingTable.recalculateParameter }));
    expect(calculateParameter).toHaveBeenCalledWith(A.id);
    await waitFor(() => expect(get.mock.calls.length).toBeGreaterThan(gets));

    await userEvent.click(within(dialog).getByRole('button', { name: he.grading.closeEditor }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('2 – the grading rule editor opens as a dialog at the top', () => {
  it('opens as a wide dialog, stays open after saving and shows the saved warnings', async () => {
    const withWarning = grading(
      { ...B, gradingMethod: 'range' },
      { ranges: [rangeRule(1, '3', '8', 3)], warnings: [{ code: 'range_gap', transitions: [{ from: '8', to: '10' }, { from: '10', to: '12' }], range: { from: '3', to: '8' } }] },
    );
    const load = vi.fn().mockResolvedValueOnce(ok(overview([grading(B, { ranges: [rangeRule(1, '3', '8', 3)] })]))).mockResolvedValue(ok(overview([withWarning])));
    renderApp(`/models/${model.id}?tab=gradingRules`, cardUseCases({ gradingRules: { overview: load, save: vi.fn(async () => ok(withWarning)) } }));

    await userEvent.click(await screen.findByRole('button', { name: he.grading.edit }));
    const dialog = screen.getByRole('dialog', { name: fill(he.grading.editorTitle, { letter: 'B', name: B.name }) });
    expect(dialog).toHaveClass('dialog--wide');
    expect(dialog.parentElement).toHaveClass('dialog-backdrop--top');

    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));

    expect(await within(dialog).findByText(fill(he.integrity.warnings.range_gap, { transitions: '8→10, 10→12', range: '3–8' }))).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: fill(he.grading.editorTitle, { letter: 'B', name: B.name }) })).toBe(dialog);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('3 – base size tab: letters, "✕" and "+" (a model made from a master)', () => {
  const entry: DictionaryEntryWithUsage = { id: uuid(700), name: 'אורך שרוול', description: null, unit: 'cm', category: null, isActive: true, createdAt: T, updatedAt: T, usageCount: 0 };
  const open = (saveBaseTable: UseCases['parameters']['saveBaseTable'], parameters: ModelParameter[] = [A, B, C]) =>
    renderApp(
      `/models/${model.id}?tab=baseSize`,
      cardUseCases({
        parameters: { list: vi.fn(async () => ok(parameters)), saveBaseTable },
        parameterDictionary: { list: vi.fn(async () => ok([entry])) },
      }),
    );

  it('changes a letter, removes a parameter after confirmation and adds a new one – saved together', async () => {
    const saveBaseTable = vi.fn<UseCases['parameters']['saveBaseTable']>(async () => ok({ parameters: [A, C], deactivated: 0 }));
    open(saveBaseTable);

    const letterA = await screen.findByLabelText(fill(he.baseValues.letterLabel, { name: A.name }));
    await userEvent.clear(letterA);
    await userEvent.type(letterA, 'A1');
    await userEvent.click(screen.getByRole('button', { name: fill(he.baseValues.removeRow, { letter: 'B', name: B.name }) }));
    expect(screen.getByLabelText('B – אורך')).toBeDisabled();
    expect(screen.getByText(he.baseValues.removedMark)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: he.baseValues.addRow }));
    const newLetter = screen.getByLabelText(fill(he.baseValues.newLetterLabel, { n: 1 }));
    expect(newLetter).toHaveFocus();
    await userEvent.type(newLetter, 'D');
    await userEvent.type(screen.getByLabelText(fill(he.baseValues.newNameLabel, { n: 1 })), 'אורך שרוול');
    await userEvent.type(screen.getByLabelText(fill(he.baseValues.newValueLabel, { n: 1 })), '35.5');
    await userEvent.click(screen.getByRole('button', { name: he.app.save }));

    const confirm = screen.getByRole('dialog', { name: he.baseValues.removeTitle });
    expect(confirm).toHaveTextContent(fill(he.baseValues.removeConfirm, { letters: 'B' }));
    expect(saveBaseTable).not.toHaveBeenCalled();
    await userEvent.click(within(confirm).getByRole('button', { name: he.baseValues.removeAndSave }));

    expect(saveBaseTable).toHaveBeenCalledWith(
      model.id,
      {
        rows: [
          { parameterId: A.id, letter: 'A1', baseValue: 68 },
          { parameterId: C.id, letter: 'C', baseValue: 20 },
        ],
        added: [{ letter: 'D', name: 'אורך שרוול', dictionaryId: entry.id, baseValue: 35.5 }],
        removed: [B.id],
      },
      { confirmDuplicateLetter: false },
    );
    expect(await screen.findByText(he.baseValues.saved)).toBeInTheDocument();
  });

  it('"↺" takes a removal back; "✕" on a new row drops it – nothing to confirm', async () => {
    const saveBaseTable = vi.fn<UseCases['parameters']['saveBaseTable']>(async () => ok({ parameters: [A, B, C], deactivated: 0 }));
    open(saveBaseTable);

    await userEvent.click(await screen.findByRole('button', { name: fill(he.baseValues.removeRow, { letter: 'C', name: C.name }) }));
    await userEvent.click(screen.getByRole('button', { name: fill(he.baseValues.undoRemove, { letter: 'C', name: C.name }) }));
    await userEvent.click(screen.getByRole('button', { name: he.baseValues.addRow }));
    await userEvent.click(screen.getByRole('button', { name: fill(he.baseValues.removeNewRow, { n: 1 }) }));
    await userEvent.click(screen.getByRole('button', { name: he.app.save }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(saveBaseTable).toHaveBeenCalledWith(model.id, expect.objectContaining({ added: [], removed: [] }), { confirmDuplicateLetter: false });
  });

  it('a new row needs a letter and a name before saving', async () => {
    const saveBaseTable = vi.fn<UseCases['parameters']['saveBaseTable']>();
    open(saveBaseTable);

    await userEvent.click(await screen.findByRole('button', { name: he.baseValues.addRow }));
    await userEvent.click(screen.getByRole('button', { name: he.app.save }));

    expect(screen.getAllByText(he.fieldErrors.required)).toHaveLength(2);
    expect(saveBaseTable).not.toHaveBeenCalled();
  });

  it('a letter that already exists asks for confirmation and is then saved [BP §38.10]', async () => {
    const saveBaseTable = vi
      .fn<UseCases['parameters']['saveBaseTable']>()
      .mockResolvedValueOnce(err(appError('VALIDATION_FAILED', 'duplicate_letter', { reason: 'duplicate_letter', letter: 'A', parameterName: A.name })))
      .mockResolvedValueOnce(ok({ parameters: [A, B, C], deactivated: 0 }));
    open(saveBaseTable);

    const letterC = await screen.findByLabelText(fill(he.baseValues.letterLabel, { name: C.name }));
    await userEvent.clear(letterC);
    await userEvent.type(letterC, 'a');
    await userEvent.click(screen.getByRole('button', { name: he.app.save }));

    const confirm = await screen.findByRole('dialog', { name: he.parameters.duplicateLetterTitle });
    expect(confirm).toHaveTextContent(fill(he.parameters.duplicateLetterConfirm, { letter: 'A', name: A.name }));
    await userEvent.click(within(confirm).getByRole('button', { name: he.parameters.continue }));

    expect(saveBaseTable).toHaveBeenLastCalledWith(model.id, expect.anything(), { confirmDuplicateLetter: true });
    expect(await screen.findByText(he.baseValues.saved)).toBeInTheDocument();
  });

  it('a model without parameters can start here with "+"', async () => {
    open(vi.fn(), []);
    expect(await screen.findByText(he.baseValues.noParameters)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: he.baseValues.addRow }));
    expect(screen.getByLabelText(fill(he.baseValues.newLetterLabel, { n: 1 }))).toBeInTheDocument();
  });

  it('server field errors show on the right row', async () => {
    const saveBaseTable = vi.fn<UseCases['parameters']['saveBaseTable']>(async () =>
      err(appError('VALIDATION_FAILED', 'validation failed', { [`letters.${A.id}`]: 'too_long' })),
    );
    open(saveBaseTable);

    await userEvent.click(await screen.findByRole('button', { name: he.app.save }));

    const rowA = screen.getByLabelText(fill(he.baseValues.letterLabel, { name: A.name })).closest('tr') as HTMLElement;
    expect(await within(rowA).findByText(he.fieldErrors.too_long)).toBeInTheDocument();
  });
});
