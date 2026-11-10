import { hasErrors, type FieldErrors } from '../../domain/common/validation';
import { analyzeBaseTable, sizeTypeOf, type BaseTable } from '../../domain/import/baseTable';
import { deriveGrading, withGeneralOrder, type DerivedRule } from '../../domain/import/deriveGrading';
import { ImportFileError } from '../../domain/import/unzip';
import { readFirstSheet } from '../../domain/import/xlsxRead';
import { validateSaveAsMaster } from '../../domain/masterModels/MasterModel';
import type { StructureParameter } from '../../domain/models/copyStructure';
import { validateParameterInput } from '../../domain/parameters/ModelParameter';
import { SIZE_LABEL_MAX, type Size } from '../../domain/sizes/Size';
import { AppErrorException, appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { ImportService } from '../../ports/services/ImportService';
import type { Logger } from '../../ports/services/Logger';
import type { BaseTableImportInput, BaseTableImportUseCases, BaseTablePreview } from '../UseCases';
import { createRunner, ruleViolation, validationFailed } from '../common/useCaseRunner';
import { insertMaster } from '../masterModels/masterModelUseCases';
import { insertNewModel } from '../models/modelUseCases';
import { toSize } from '../sizes/sizeUseCases';

// Importing a base table from Excel into a model or a master (BR-23, D-02). Reading the file is outside
// any transaction; saving – new sizes, the model or master, its set, parameters and rules – is one.

export interface BaseTableImportDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
  /** Absent where the runtime cannot pick files (capability canImportFile). */
  readonly importService?: ImportService;
}

const sameLabel = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** An existing size for an imported label: same type first, then any type with that label. */
const matchSize = (sizes: readonly Size[], label: string): Size | null =>
  sizes.find((s) => s.sizeType === sizeTypeOf(label) && sameLabel(s.label, label)) ?? sizes.find((s) => sameLabel(s.label, label)) ?? null;

/** The table comes back from the UI with the choices – it must still be a table of numbers. */
const isWellFormed = (table: BaseTable): boolean =>
  Array.isArray(table.sizes) &&
  Array.isArray(table.rows) &&
  table.rows.every((r) => {
    const values: readonly unknown[] = Array.isArray(r.values) ? r.values : [];
    return values.length === table.sizes.length && values.every((v) => v === null || (typeof v === 'number' && Number.isFinite(v)));
  });

const checkChoices = (input: BaseTableImportInput): FieldErrors => {
  const { table, choices } = input;
  const errors: FieldErrors = {};
  const sizeKeys = new Set(table.sizes.map((s) => s.key));
  const rowKeys = new Set(table.rows.map((r) => r.key));
  if (choices.sizeKeys.length === 0 || choices.sizeKeys.some((k) => !sizeKeys.has(k))) errors['sizeKeys'] = 'required';
  else if (table.sizes.some((s) => choices.sizeKeys.includes(s.key) && s.label.length > SIZE_LABEL_MAX)) errors['sizeKeys'] = 'too_long';
  if (!choices.sizeKeys.includes(choices.baseSizeKey)) errors['baseSizeKey'] = 'required';
  if (choices.parameters.length === 0 || choices.parameters.some((p) => !rowKeys.has(p.key))) errors['parameters'] = 'required';
  for (const p of choices.parameters) {
    const { errors: fieldErrors } = validateParameterInput({ letter: p.letter, name: p.name });
    for (const [field, code] of Object.entries(fieldErrors)) errors[`${field}:${p.key}`] = code;
  }
  return errors;
};

/**
 * BR-23: every imported size exists after this – matched, reactivated or created in the general order
 * right after the previous imported size. Returns the size id per size key.
 */
const resolveSizes = async (repos: Repositories, deps: Pick<BaseTableImportDeps, 'clock' | 'ids'>, imported: readonly { key: string; label: string }[]) => {
  const now = deps.clock.now();
  const ordered: Size[] = (await repos.sizes.list()).map(toSize);
  const created = new Set<string>();
  const idByKey = new Map<string, Uuid>();
  for (const [index, size] of imported.entries()) {
    const existing = matchSize(ordered, size.label);
    if (existing !== null) {
      if (!existing.isActive) {
        const reactivated = { ...existing, isActive: true, updatedAt: now };
        ordered[ordered.indexOf(existing)] = reactivated;
        await repos.sizes.update(reactivated);
      }
      idByKey.set(size.key, existing.id);
      continue;
    }
    const previousId = index > 0 ? idByKey.get(imported[index - 1]?.key ?? '') : undefined;
    const nextKnown = imported.slice(index + 1).map((s) => matchSize(ordered, s.label)).find((s) => s !== null);
    const position = previousId !== undefined ? ordered.findIndex((s) => s.id === previousId) + 1 : nextKnown ? ordered.indexOf(nextKnown) : ordered.length;
    const fresh: Size = { id: deps.ids.newId(), label: size.label, sizeType: sizeTypeOf(size.label), sortOrder: 0, isActive: true, createdAt: now, updatedAt: now };
    ordered.splice(position, 0, fresh);
    created.add(fresh.id);
    idByKey.set(size.key, fresh.id);
  }
  // sort_order 1..n; new sizes are inserted, the others updated where their place changed.
  for (const [position, size] of ordered.entries()) {
    const placed = { ...size, sortOrder: position + 1 };
    if (created.has(size.id)) await repos.sizes.insert(placed);
    else if (size.sortOrder !== position + 1) await repos.sizes.update({ ...placed, updatedAt: now });
    ordered[position] = placed;
  }
  return { idByKey, ordered, createdCount: created.size };
};

export const makeBaseTableImportUseCases = (deps: BaseTableImportDeps): BaseTableImportUseCases => {
  const { uow, logger, importService } = deps;
  const run = createRunner(logger);

  return {
    readFile: () =>
      run('baseTableImport.readFile', async (): Promise<BaseTablePreview | null> => {
        if (!importService) throw new AppErrorException(appError('CAPABILITY_UNAVAILABLE', 'import is not available'));
        const file = await importService.pickFile();
        if (file === null) return null;
        let grid;
        try {
          grid = readFirstSheet(file.content);
        } catch (cause) {
          if (cause instanceof ImportFileError) throw ruleViolation('import_file_unreadable');
          throw cause;
        }
        const result = analyzeBaseTable(grid);
        if (!result.ok) throw ruleViolation('import_no_table');
        const sizes = (await uow.run((r) => r.sizes.list())).map(toSize);
        const sizeMatches = Object.fromEntries(
          result.table.sizes.map((s) => {
            const match = matchSize(sizes, s.label);
            return [s.key, match === null ? null : { sizeId: match.id, isActive: match.isActive }];
          }),
        );
        logger.info('base table read', { sizes: result.table.sizes.length, rows: result.table.rows.length });
        return { fileName: file.name, table: result.table, sizeMatches };
      }),

    save: (input) =>
      run('baseTableImport.save', () =>
        uow.run(async (repos) => {
          if (!isWellFormed(input.table)) throw validationFailed({ table: 'invalid_value' });
          const choiceErrors = checkChoices(input);
          if (hasErrors(choiceErrors)) throw validationFailed(choiceErrors);
          const master = input.target.type === 'master' ? validateSaveAsMaster({ ...input.target.master, modelId: '' }) : null;
          if (master && hasErrors(master.errors)) throw validationFailed(master.errors);

          const derived = deriveGrading(input.table, input.choices);
          const { idByKey, ordered, createdCount } = await resolveSizes(repos, deps, derived.sizes);
          const sizeIds = derived.sizes.map((s) => idByKey.get(s.key) ?? ('' as Uuid));
          const refs = derived.sizes.map((s) => {
            const id = idByKey.get(s.key) ?? '';
            return { key: s.key, id, label: s.label, generalOrder: ordered.find((x) => x.id === id)?.sortOrder ?? 0 };
          });
          const toRows = (rules: readonly DerivedRule[]) =>
            rules.map((r, i) => ({ fromSizeId: idByKey.get(r.fromKey) ?? '', toSizeId: idByKey.get(r.toKey) ?? '', increment: r.increment, sortOrder: i + 1, notes: null }));
          const structure: StructureParameter[] = derived.parameters.map((d, index) => {
            const p = withGeneralOrder(d, refs);
            return {
              id: p.key,
              letter: p.letter.trim(),
              name: p.name.trim(),
              dictionaryId: null,
              sortOrder: index + 1,
              baseValue: p.baseValue,
              gradingMethod: p.method,
              fixedIncrement: p.fixedIncrement,
              notes: null,
              ranges: toRows(p.ranges),
              manual: toRows(p.manual),
            };
          });
          const baseSizeId = idByKey.get(input.choices.baseSizeKey) ?? '';
          const summary = { sizes: sizeIds.length, createdSizes: createdCount, parameters: structure.length };

          if (master) {
            const created = await insertMaster(repos, deps, master.fields, { structure, baseSizeId, sizeIds, createdFromModelId: null });
            logger.info('base table imported', { target: 'master', masterModelId: created.id, ...summary });
            return { kind: 'master' as const, id: created.id };
          }
          if (input.target.type !== 'model') throw validationFailed({ target: 'required' });
          const model = await insertNewModel(repos, deps, { ...input.target.model, sizeSetId: null, sizeIds, baseSizeId }, async () => ({
            sourceType: 'historical_import',
            sourceMasterModelId: null,
            sourceModelId: null,
            structure,
          }));
          logger.info('base table imported', { target: 'model', modelId: model.id, ...summary });
          return { kind: 'model' as const, id: model.id };
        }),
      ),
  };
};
