import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { WorkingTableParameter, WorkingTableView } from '../../../application/UseCases';
import { formatMeasurement } from '../../../domain/grading/precision';
import type { WorkingTableCell } from '../../../domain/workingTable/WorkingTableCell';
import { he } from '../../i18n/he';
import { parseDecimal } from '../../lib/numbers';
import { CorrectionIcon } from '../corrections/CorrectionLegend';
import { correctionTypeLabel, fill } from '../labels';

const t = he.workingTable;

/** A column shown between the parameter and the sizes, e.g. base value and grading rule (2026-12-22). */
export interface GridInfoColumn {
  readonly key: string;
  readonly header: string;
  readonly cell: (parameterId: string) => ReactNode;
}

/** The table is laid out like the export (D-11): the first size on the left, so ArrowRight moves to the next column. */
const MOVES: Readonly<Record<string, [number, number]>> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

/**
 * The working table grid (docs/02-ui-spec.md §8.7): a row per parameter, a column per active size in
 * model order, the base size column highlighted. Values are shown rounded to 0.01 without trailing zeros (D-16); a manually
 * edited cell has an icon with an accessible label and shows the computed value as a tooltip (AT-11).
 * A correction mark is a grey / yellow background with an icon, its type in the label and its note as a tooltip (D-05).
 * Direction like the export (D-11, 2026-12-24): parameters on the left, sizes from the smallest on the left. The table
 * area is LTR – so a wide table scrolls from its parameter column – and the Hebrew cells inside it stay RTL.
 */
export const WorkingTableGrid = ({
  view,
  busy,
  onEdit,
  onRevert,
  onSelect,
  infoColumns = [],
  renderParameter,
}: {
  view: WorkingTableView;
  busy: boolean;
  /** Not part of the arrow-key navigation, which moves between value cells only. */
  infoColumns?: readonly GridInfoColumn[];
  /** The content of a row's parameter cell (e.g. edit and remove buttons); by default its letter and name. */
  renderParameter?: ((parameter: WorkingTableParameter) => ReactNode) | undefined;
  onEdit: (cell: WorkingTableCell, value: number) => Promise<boolean>;
  onRevert: (cell: WorkingTableCell) => Promise<boolean>;
  /** The focused cell – the target of "mark correction"; null for an empty cell. */
  onSelect?: (cell: WorkingTableCell | null) => void;
}) => {
  const table = useRef<HTMLTableElement>(null);
  const [editing, setEditing] = useState<{ cellId: string; text: string; typed: boolean } | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  // Focus goes back to the cell only after it is a button again (the input is gone).
  const pendingFocus = useRef<{ row: number; col: number } | null>(null);
  // The input is disabled while saving, which blurs it – that blur must not save a second time.
  const saving = useRef(false);
  const cellOf = (parameterId: string, modelSizeId: string) =>
    view.cells.find((c) => c.modelParameterId === parameterId && c.modelSizeId === modelSizeId);

  const focusCell = (row: number, col: number) =>
    table.current?.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`)?.focus();

  useEffect(() => {
    if (editing !== null || pendingFocus.current === null) return;
    focusCell(pendingFocus.current.row, pendingFocus.current.col);
    pendingFocus.current = null;
  });

  const closeEditor = (row: number, col: number, keepFocus: boolean) => {
    if (keepFocus) pendingFocus.current = { row, col };
    setInputError(null);
    setEditing(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, row: number, col: number) => {
    const move = MOVES[event.key];
    if (!move) return;
    event.preventDefault();
    focusCell(row + move[0], col + move[1]);
  };

  /** Opens the editor with the current value, or – when typing straight into a selected cell – with the typed key. */
  const startEdit = (cell: WorkingTableCell, typed?: string) => {
    setInputError(null);
    setEditing({ cellId: cell.id, text: typed ?? String(cell.finalValue), typed: typed !== undefined });
  };

  /** A selected cell: Enter / F2 edit; typing a number replaces the value (like a spreadsheet); arrows move. */
  const onCellKeyDown = (event: KeyboardEvent<HTMLElement>, cell: WorkingTableCell, row: number, col: number) => {
    if (event.key === 'Enter' || event.key === 'F2') {
      event.preventDefault();
      startEdit(cell);
    } else if (/^[0-9.,]$/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      startEdit(cell, event.key);
    } else {
      onKeyDown(event, row, col);
    }
  };

  /**
   * Enter saves and keeps the focus on the cell. Leaving the cell (click elsewhere, Tab) saves a valid
   * change and otherwise just closes the editor, so a cell never stays in edit mode unnoticed.
   */
  const save = async (cell: WorkingTableCell, row: number, col: number, keepFocus: boolean) => {
    if (!editing || saving.current) return;
    const value = parseDecimal(editing.text);
    if (value === null || value === 'invalid') {
      if (keepFocus) setInputError(value === null ? he.fieldErrors.required : he.fieldErrors.invalid_number);
      else closeEditor(row, col, false);
      return;
    }
    if (value === cell.finalValue) {
      closeEditor(row, col, keepFocus);
      return;
    }
    saving.current = true;
    try {
      if (await onEdit(cell, value)) closeEditor(row, col, keepFocus);
    } finally {
      saving.current = false;
    }
  };

  return (
    <>
      <div className="working-table-wrap" dir="ltr">
        <table ref={table} className="working-table">
          <thead>
            <tr>
              <th scope="col" dir="rtl">
                {t.parameterColumn}
              </th>
              {infoColumns.map((c) => (
                <th key={c.key} scope="col" className="info-column" dir="rtl">
                  {c.header}
                </th>
              ))}
              {view.sizes.map((s) => (
                <th key={s.modelSizeId} scope="col" className={s.id === view.baseSizeId ? 'column--base' : undefined}>
                  <bdi dir="ltr">{s.label}</bdi>
                  {s.id === view.baseSizeId && <span className="visually-hidden"> ({t.baseColumn})</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.parameters.map((p, row) => (
              <tr key={p.id}>
                <th scope="row" dir="rtl">
                  {renderParameter ? (
                    renderParameter(p)
                  ) : (
                    <>
                      <bdi dir="ltr" className="parameter-letter">
                        {p.letter}
                      </bdi>{' '}
                      {p.name}
                    </>
                  )}
                </th>
                {infoColumns.map((c) => (
                  <td key={c.key} className="info-column" dir="rtl">
                    {c.cell(p.id)}
                  </td>
                ))}
                {view.sizes.map((s, col) => {
                  const cell = cellOf(p.id, s.modelSizeId);
                  const label = fill(t.cellLabel, { letter: p.letter, size: s.label });
                  const base = s.id === view.baseSizeId ? 'column--base' : '';
                  if (!cell) {
                    // Not editable, but focusable – the arrow keys pass through empty cells too.
                    return (
                      <td key={s.modelSizeId} className={`cell cell--empty ${base}`}>
                        <span
                          className="cell-button"
                          role="button"
                          aria-disabled="true"
                          tabIndex={0}
                          data-row={row}
                          data-col={col}
                          aria-label={`${label}: ${t.emptyCell}`}
                          onFocus={() => onSelect?.(null)}
                          onKeyDown={(e) => onKeyDown(e, row, col)}
                        >
                          –
                        </span>
                      </td>
                    );
                  }
                  if (editing?.cellId === cell.id) {
                    return (
                      <td key={s.modelSizeId} className={`cell cell--editing ${base}`}>
                        <input
                          className="number-input"
                          dir="ltr"
                          inputMode="decimal"
                          aria-label={label}
                          aria-invalid={inputError ? true : undefined}
                          autoFocus
                          value={editing.text}
                          disabled={busy}
                          onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                          // Opened with the current value: select it, so typing replaces it. Opened by typing: caret at the end.
                          onFocus={(e) => {
                            const input = e.currentTarget;
                            if (editing.typed) input.setSelectionRange(input.value.length, input.value.length);
                            else input.select();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void save(cell, row, col, true);
                            if (e.key === 'Escape') closeEditor(row, col, true);
                          }}
                          onBlur={() => void save(cell, row, col, false)}
                        />
                        {inputError && <span className="field-error">{inputError}</span>}
                        {cell.isManuallyEdited && cell.computedValue !== null && (
                          <button
                            type="button"
                            className="button button--ghost button--small"
                            disabled={busy}
                            // Keep the input from losing focus first, which would close the editor.
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={async () => {
                              if (await onRevert(cell)) closeEditor(row, col, true);
                            }}
                          >
                            {t.revert}
                          </button>
                        )}
                      </td>
                    );
                  }
                  const computed = cell.computedValue === null ? null : fill(t.computedValue, { value: formatMeasurement(cell.computedValue) });
                  const manual = cell.isManuallyEdited ? ` (${t.manualMark}${computed ? `, ${computed}` : ''})` : '';
                  const mark = cell.correctionType ? ` – ${correctionTypeLabel(cell.correctionType)}${cell.correctionNote ? `: ${cell.correctionNote}` : ''}` : '';
                  const tooltip = [cell.isManuallyEdited ? computed : null, cell.correctionNote].filter(Boolean).join(' · ');
                  const classes = ['cell', base, cell.isManuallyEdited ? 'cell--manual' : '', cell.correctionType ? `cell--${cell.correctionType}` : ''];
                  return (
                    <td key={s.modelSizeId} className={classes.filter(Boolean).join(' ')}>
                      <button
                        type="button"
                        className="cell-button"
                        data-row={row}
                        data-col={col}
                        aria-label={`${label}: ${formatMeasurement(cell.finalValue)}${manual}${mark}`}
                        title={tooltip || undefined}
                        onFocus={() => onSelect?.(cell)}
                        onDoubleClick={() => startEdit(cell)}
                        onKeyDown={(e) => onCellKeyDown(e, cell, row, col)}
                      >
                        <bdi dir="ltr">{formatMeasurement(cell.finalValue)}</bdi>
                        {cell.isManuallyEdited && (
                          <span className="manual-mark" aria-hidden="true">
                            ✎
                          </span>
                        )}
                        {cell.correctionType && <CorrectionIcon type={cell.correctionType} />}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="field-hint">{t.editHint}</p>
    </>
  );
};
