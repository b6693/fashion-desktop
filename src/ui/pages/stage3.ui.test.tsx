import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { GradingOverview, ParameterGrading, UseCases } from '../../application/UseCases';
import type { IntegrityReport } from '../../domain/grading/integrity';
import { transitionsOf, type SizeRef } from '../../domain/grading/rules';
import type { ModelParameter } from '../../domain/parameters/ModelParameter';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { DictionaryEntryWithUsage } from '../../ports/repositories/ParameterRepository';
import { appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { err, ok } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { mockUseCases, renderApp } from '../testing/renderApp';

// Stage 3 screens with mocked use cases: library, parameters, base values, grading rules, integrity check.

const T = '2026-10-21T08:00:00.000Z' as IsoDateTime;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;
const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'];
const sizes: (SizeRef & { isActive: boolean })[] = ['2', ...LABELS].map((label, i) => ({ id: uuid(100 + i), label, generalOrder: i + 1, isActive: true }));
const sizeId = (label: string) => sizes.find((s) => s.label === label)?.id ?? '';
const active = sizes.filter((s) => s.label !== '2');

const model: ModelSummary = {
  id: uuid(3),
  clientId: uuid(1),
  seasonId: uuid(2),
  name: 'סרפן בנות',
  modelNumber: null,
  status: 'draft',
  modelTypeId: uuid(4),
  categoryId: null,
  sourceType: 'scratch',
  sourceMasterModelId: null,
  sourceModelId: null,
  initialSizeSetId: null,
  baseSizeId: sizeId('6') as Uuid,
  notes: null,
  archivedAt: null,
  createdAt: T,
  updatedAt: T,
  clientName: 'לקוחה א',
  seasonName: 'חורף 2027',
  modelTypeName: 'סרפן',
  categoryName: null,
  initialSizeSetName: null,
  baseSizeLabel: '6',
  firstSizeLabel: '3',
  lastSizeLabel: '12',
  activeSizeCount: 8,
  sourceMasterName: null,
  sourceMasterVersion: null,
  sourceModelName: null,
};

const parameter = (n: number, letter: string, name: string, extra: Partial<ModelParameter> = {}): ModelParameter => ({
  id: uuid(200 + n),
  modelId: model.id,
  letter,
  name,
  dictionaryId: null,
  sortOrder: n,
  source: 'manual',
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
const A = parameter(1, 'A', 'רוחב חזה');
const B = parameter(2, 'B', 'אורך', { baseValue: 40 });

const entry: DictionaryEntryWithUsage = {
  id: uuid(300),
  name: 'אורך שרוול',
  description: null,
  unit: 'cm',
  category: 'אורך',
  isActive: true,
  createdAt: T,
  updatedAt: T,
  usageCount: 0,
};

const cardUseCases = (overrides: Parameters<typeof mockUseCases>[0] = {}) =>
  mockUseCases({ models: { get: vi.fn(async () => ok(model)) }, ...overrides });

describe('settings – parameter library (docs/02 §11)', () => {
  it('lists entries and creates a new one in cm', async () => {
    const create = vi.fn(async () => ok(entry));
    renderApp(
      '/settings',
      mockUseCases({
        sizes: { list: vi.fn(async () => ok([])) },
        sizeSets: { list: vi.fn(async () => ok([])) },
        modelTypes: { list: vi.fn(async () => ok([])) },
        modelCategories: { list: vi.fn(async () => ok([])) },
        parameterDictionary: { list: vi.fn(async () => ok([entry])), create },
      }),
    );

    const panel = await screen.findByRole('region', { name: he.dictionary.title });
    expect(await within(panel).findByText('אורך שרוול')).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole('button', { name: he.dictionary.newEntry }));
    const dialog = screen.getByRole('dialog', { name: he.dictionary.newEntry });
    expect(within(dialog).getByText(`${he.dictionary.fields.unit}: ${he.dictionary.unitCm}`)).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText(new RegExp(`^${he.dictionary.fields.name}`)), 'רוחב מותן');
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));

    expect(create).toHaveBeenCalledWith({ name: 'רוחב מותן', category: '', description: '' });
  });
});

describe('parameters tab (docs/02 §8.4, BR-19)', () => {
  it('lists parameters; adding a duplicate letter asks for confirmation [BP §38.10]', async () => {
    const create = vi
      .fn<UseCases['parameters']['create']>()
      .mockResolvedValueOnce(err(appError('VALIDATION_FAILED', 'duplicate_letter', { reason: 'duplicate_letter', letter: 'A', parameterName: A.name })))
      .mockResolvedValueOnce(ok(parameter(3, 'a', 'אורך שרוול')));
    renderApp(
      `/models/${model.id}?tab=parameters`,
      cardUseCases({ parameters: { list: vi.fn(async () => ok([A, B])), create }, parameterDictionary: { list: vi.fn(async () => ok([entry])) } }),
    );

    const panel = await screen.findByRole('region', { name: he.parameters.title });
    expect(within(panel).getAllByRole('row').slice(1).map((r) => r.querySelector('.parameter-letter')?.textContent)).toEqual(['A', 'B']);

    await userEvent.click(within(panel).getByRole('button', { name: he.parameters.newParameter }));
    const dialog = screen.getByRole('dialog', { name: he.parameters.newParameter });
    await userEvent.type(within(dialog).getByLabelText(new RegExp(`^${he.parameters.fields.letter}`)), 'a');
    await userEvent.selectOptions(await within(dialog).findByLabelText(he.parameters.fields.fromLibrary), 'אורך שרוול (אורך)');
    expect(within(dialog).getByLabelText(new RegExp(`^${he.parameters.fields.name}`))).toHaveValue('אורך שרוול');
    await userEvent.click(within(dialog).getByRole('button', { name: he.app.save }));

    const confirm = await screen.findByRole('dialog', { name: he.parameters.duplicateLetterTitle });
    expect(within(confirm).getByText(fill(he.parameters.duplicateLetterConfirm, { letter: 'A', name: A.name }))).toBeInTheDocument();
    await userEvent.click(within(confirm).getByRole('button', { name: he.parameters.continue }));

    expect(create).toHaveBeenNthCalledWith(1, model.id, { letter: 'a', name: 'אורך שרוול', dictionaryId: entry.id, notes: '' }, { confirmDuplicateLetter: false });
    expect(create).toHaveBeenNthCalledWith(2, model.id, { letter: 'a', name: 'אורך שרוול', dictionaryId: entry.id, notes: '' }, { confirmDuplicateLetter: true });
    expect(await screen.findByText(he.parameters.added)).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    renderApp(`/models/${model.id}?tab=parameters`, cardUseCases({ parameters: { list: vi.fn(async () => ok([])) } }));
    expect(await screen.findByText(he.parameters.empty)).toBeInTheDocument();
  });
});

describe('base size tab (docs/02 §8.5, D-16)', () => {
  it('marks missing values and saves all values together at full precision', async () => {
    const saveBaseTable = vi.fn(async () => ok({ parameters: [A, B], deactivated: 0 }));
    renderApp(`/models/${model.id}?tab=baseSize`, cardUseCases({ parameters: { list: vi.fn(async () => ok([A, B])), saveBaseTable } }));

    expect(await screen.findByRole('heading', { name: fill(he.baseValues.heading, { label: '6' }) })).toBeInTheDocument();
    expect(screen.getByText(fill(he.baseValues.missingCount, { count: 1 }))).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('A – רוחב חזה'), '68,25');
    await userEvent.click(screen.getByRole('button', { name: he.app.save }));

    expect(saveBaseTable).toHaveBeenCalledWith(
      model.id,
      {
        rows: [
          { parameterId: A.id, letter: 'A', baseValue: 68.25 },
          { parameterId: B.id, letter: 'B', baseValue: 40 },
        ],
        added: [],
        removed: [],
      },
      { confirmDuplicateLetter: false },
    );
    expect(await screen.findByText(he.baseValues.saved)).toBeInTheDocument();
  });

  it('rejects text that is not a number before saving', async () => {
    const saveBaseTable = vi.fn();
    renderApp(`/models/${model.id}?tab=baseSize`, cardUseCases({ parameters: { list: vi.fn(async () => ok([A])), saveBaseTable } }));

    await userEvent.type(await screen.findByLabelText('A – רוחב חזה'), 'abc');
    await userEvent.click(screen.getByRole('button', { name: he.app.save }));

    expect(screen.getByText(he.fieldErrors.invalid_number)).toBeInTheDocument();
    expect(saveBaseTable).not.toHaveBeenCalled();
  });

  it('the table is as wide as its content and sits with the save button at the left edge (2026-11-30)', async () => {
    renderApp(`/models/${model.id}?tab=baseSize`, cardUseCases({ parameters: { list: vi.fn(async () => ok([A, B])) } }));

    const input = await screen.findByLabelText('A – רוחב חזה');
    expect(input.closest('table')).toHaveClass('table--fit');
    expect(input.closest('form')).toHaveClass('base-values-form');
    expect(input.closest('form')).toContainElement(screen.getByRole('button', { name: he.app.save }));
  });
});

describe('grading rules tab (docs/02 §8.6, BR-08, D-15)', () => {
  const grading = (p: ModelParameter, extra: Partial<ParameterGrading> = {}): ParameterGrading => ({ parameter: p, ranges: [], manual: [], issues: [], warnings: [], ...extra });
  const rangeRule = (n: number, from: string, to: string, increment: number) => ({
    id: uuid(400 + n),
    modelParameterId: A.id,
    fromSizeId: sizeId(from),
    toSizeId: sizeId(to),
    increment,
    notes: null,
    sortOrder: n,
    createdAt: T,
    updatedAt: T,
  });
  const overview = (parameters: ParameterGrading[]): GradingOverview => ({ activeSizes: active, transitions: transitionsOf(active), sizes, parameters });

  it('shows method, rule summary and state per parameter', async () => {
    const rangeA = grading(
      { ...A, gradingMethod: 'range' },
      {
        ranges: [rangeRule(1, '3', '8', 3), rangeRule(2, '8', '12', 2)],
        issues: [{ code: 'missing_base_value' }],
      },
    );
    const fixedB = grading({ ...B, gradingMethod: 'fixed', fixedIncrement: 1 });
    renderApp(`/models/${model.id}?tab=gradingRules`, cardUseCases({ gradingRules: { overview: vi.fn(async () => ok(overview([rangeA, fixedB]))) } }));

    const panel = await screen.findByRole('region', { name: he.grading.title });
    const [rowA, rowB] = within(panel).getAllByRole('row').slice(1);
    expect(rowA).toHaveTextContent('3–8: +3, 8–12: +2');
    expect(rowA).toHaveTextContent(he.grading.status.missing);
    expect(rowB).toHaveTextContent('+1');
    expect(rowB).toHaveTextContent(he.grading.status.ok);
  });

  it('saves a fixed increment', async () => {
    const save = vi.fn(async () => ok(grading({ ...A, gradingMethod: 'fixed', fixedIncrement: 3 })));
    renderApp(`/models/${model.id}?tab=gradingRules`, cardUseCases({ gradingRules: { overview: vi.fn(async () => ok(overview([grading(A)]))), save } }));

    await userEvent.click(await screen.findByRole('button', { name: he.grading.edit }));
    await userEvent.selectOptions(screen.getByLabelText(he.grading.method), he.grading.methods.fixed);
    await userEvent.type(screen.getByLabelText(he.grading.fixedIncrement), '-0.5');
    await userEvent.click(screen.getByRole('button', { name: he.app.save }));

    expect(save).toHaveBeenCalledWith(A.id, expect.objectContaining({ method: 'fixed', fixedIncrement: -0.5 }));
    expect(await screen.findByText(he.grading.saved)).toBeInTheDocument();
  });

  it('range rows can use sizes outside the model; saved warnings are shown (D-15)', async () => {
    const save = vi.fn(async () => ok(grading(A)));
    const withWarning = grading(
      { ...A, gradingMethod: 'range' },
      { ranges: [rangeRule(1, '3', '8', 3)], warnings: [{ code: 'range_gap', transitions: [{ from: '8', to: '10' }, { from: '10', to: '12' }], range: { from: '3', to: '8' } }] },
    );
    const load = vi.fn().mockResolvedValueOnce(ok(overview([grading(A)]))).mockResolvedValue(ok(overview([withWarning])));
    renderApp(`/models/${model.id}?tab=gradingRules`, cardUseCases({ gradingRules: { overview: load, save } }));

    await userEvent.click(await screen.findByRole('button', { name: he.grading.edit }));
    await userEvent.selectOptions(screen.getByLabelText(he.grading.method), he.grading.methods.range);
    await userEvent.click(screen.getByRole('button', { name: he.grading.addRange }));
    await userEvent.selectOptions(screen.getByLabelText(`${he.grading.rangeColumns.from} 1`), '2');
    await userEvent.selectOptions(screen.getByLabelText(`${he.grading.rangeColumns.to} 1`), '8');
    await userEvent.type(screen.getByLabelText(`${he.grading.rangeColumns.increment} 1`), '3');
    await userEvent.click(screen.getByRole('button', { name: he.app.save }));

    expect(save).toHaveBeenCalledWith(
      A.id,
      expect.objectContaining({ method: 'range', ranges: [{ fromSizeId: sizeId('2'), toSizeId: sizeId('8'), increment: 3, notes: '' }] }),
    );
    expect(await screen.findByText(fill(he.integrity.warnings.range_gap, { transitions: '8→10, 10→12', range: '3–8' }))).toBeInTheDocument();
  });

  it('manual: one row per transition of the active sizes', async () => {
    const save = vi.fn<UseCases['gradingRules']['save']>(async () => ok(grading(A)));
    renderApp(`/models/${model.id}?tab=gradingRules`, cardUseCases({ gradingRules: { overview: vi.fn(async () => ok(overview([grading(A)]))), save } }));

    await userEvent.click(await screen.findByRole('button', { name: he.grading.edit }));
    await userEvent.selectOptions(screen.getByLabelText(he.grading.method), he.grading.methods.manual);
    const inputs = screen.getAllByLabelText(new RegExp(`^${he.grading.manualColumns.increment}`));
    expect(inputs).toHaveLength(7);
    for (const input of inputs) await userEvent.type(input, '2');
    await userEvent.click(screen.getByRole('button', { name: he.app.save }));

    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]?.[1].manual?.map((m) => m.increment)).toEqual([2, 2, 2, 2, 2, 2, 2]);
  });
});

describe('integrity check (BR-08d)', () => {
  it('lists blocking problems and missing items per parameter', async () => {
    const report: IntegrityReport = {
      blocking: [{ code: 'no_base_size' }],
      parameters: [
        { parameterId: A.id, letter: 'A', name: A.name, issues: [{ code: 'missing_manual_transition', transition: { from: '5', to: '6' } }], warnings: [] },
        { parameterId: B.id, letter: 'B', name: B.name, issues: [], warnings: [] },
      ],
      ready: false,
    };
    renderApp(
      `/models/${model.id}?tab=baseSize`,
      cardUseCases({ parameters: { list: vi.fn(async () => ok([A, B])), checkIntegrity: vi.fn(async () => ok(report)) } }),
    );

    await userEvent.click(await screen.findByRole('button', { name: he.integrity.run }));

    expect(await screen.findByText(he.integrity.notReady)).toBeInTheDocument();
    expect(screen.getByText(he.integrity.blocking.no_base_size)).toBeInTheDocument();
    expect(screen.getByText(fill(he.integrity.issues.missing_manual_transition, { from: '5', to: '6' }))).toBeInTheDocument();
    expect(screen.queryByText(fill(he.integrity.parameterLine, { letter: 'B', name: B.name }))).not.toBeInTheDocument();
  });
});
