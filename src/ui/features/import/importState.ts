import type { BaseTablePreview } from '../../../application/UseCases';
import type { BaseTable } from '../../../domain/import/baseTable';
import type { ImportChoices } from '../../../domain/import/deriveGrading';
import { he } from '../../i18n/he';
import { fill } from '../labels';

// The user's choices on the import preview (docs/02-ui-spec.md §13), kept by key.

export interface RowChoice {
  readonly included: boolean;
  readonly letter: string;
  readonly name: string;
}

export interface PreviewChoices {
  readonly sizes: Readonly<Record<string, boolean>>;
  readonly baseSizeKey: string;
  readonly rows: Readonly<Record<string, RowChoice>>;
}

/** Defaults from the analysis; parameter names "פרמטר A" (BR-23). No base size until the user picks one. */
export const initialChoices = (preview: BaseTablePreview): PreviewChoices => ({
  sizes: Object.fromEntries(preview.table.sizes.map((s) => [s.key, s.includedByDefault])),
  baseSizeKey: '',
  rows: Object.fromEntries(
    preview.table.rows.map((r) => [r.key, { included: r.includedByDefault, letter: r.letter, name: fill(he.baseTableImport.defaultName, { letter: r.letter }) }]),
  ),
});

export const toImportChoices = (table: BaseTable, choices: PreviewChoices): ImportChoices => ({
  baseSizeKey: choices.baseSizeKey,
  sizeKeys: table.sizes.filter((s) => choices.sizes[s.key]).map((s) => s.key),
  parameters: table.rows
    .filter((r) => choices.rows[r.key]?.included)
    .map((r) => ({ key: r.key, letter: choices.rows[r.key]?.letter ?? r.letter, name: choices.rows[r.key]?.name ?? '' })),
});
