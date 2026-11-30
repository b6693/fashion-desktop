import { EXPORT_COLORS, EXPORT_NOTES, exportMarks, type ExportTable } from './exportTable';
import { helveticaWidth } from './pdf';

// D-43: the table for the product file, copied to the clipboard in the export layout (D-11): a gold header
// row of sizes (smallest on the left) and a gold letter column, rows marked grey / yellow, no names. Like the
// PDF, a note for each colour used sits above the table, highlighted in its colour, then a blank line.
// Illustrator does not paste HTML tables, but it pastes SVG code as vector artwork (rectangles and editable
// text) – so the plain text is SVG. Word and Excel take the HTML table. Same sizes as the PDF (points).

const FONT_SIZE = 10;
const ROW_HEIGHT = 18;
const LETTER_WIDTH = 40;
const CELL_WIDTH = 56;
const STROKE = 0.5;
const FONT = 'Arial, Helvetica, sans-serif';

const escapeXml = (text: string): string =>
  text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);
const num = (value: number): string => String(Math.round(value * 100) / 100);

interface Cell {
  readonly text: string;
  readonly fill: string | null;
}

/** Header row, then one row per parameter: the letter cell keeps the header colour, a marked row is coloured across its values. */
const gridOf = (table: ExportTable): Cell[][] => [
  [{ text: '', fill: EXPORT_COLORS.header }, ...table.sizes.map((label) => ({ text: label, fill: EXPORT_COLORS.header }))],
  ...table.rows.map((row) => {
    const fill = row.mark ? EXPORT_COLORS[row.mark] : null;
    return [{ text: row.letter, fill: EXPORT_COLORS.header }, ...row.cells.map((c) => ({ text: c?.text ?? '', fill }))];
  }),
];

const textAt = (x: number, top: number, text: string): string =>
  `<text x="${num(x)}" y="${num(top + ROW_HEIGHT - (ROW_HEIGHT - FONT_SIZE) / 2 - 2)}" font-family="${FONT}" font-size="${FONT_SIZE}" fill="#000000">${escapeXml(text)}</text>`;

/** The table as an SVG drawing; text is placed by its Helvetica width, so it is centred in any program. */
export const tableSvg = (table: ExportTable): string => {
  const grid = gridOf(table);
  const notes = exportMarks(table);
  const noteWidth = (mark: (typeof notes)[number]) => helveticaWidth(EXPORT_NOTES[mark], FONT_SIZE) + 8;
  // The notes, a blank line, then the table – as on the PDF page.
  const tableTop = notes.length > 0 ? (notes.length + 1) * ROW_HEIGHT : 0;
  const width = Math.max(LETTER_WIDTH + table.sizes.length * CELL_WIDTH, ...notes.map(noteWidth));
  const height = tableTop + grid.length * ROW_HEIGHT;
  // Half the stroke on each side stays inside the drawing.
  const pad = STROKE / 2;
  const parts: string[] = [];
  notes.forEach((mark, i) => {
    const top = pad + i * ROW_HEIGHT;
    parts.push(`<rect x="${num(pad)}" y="${num(top + 2)}" width="${num(noteWidth(mark))}" height="${ROW_HEIGHT - 4}" fill="#${EXPORT_COLORS[mark]}"/>`);
    parts.push(textAt(pad + 4, top, EXPORT_NOTES[mark]));
  });
  grid.forEach((cells, r) => {
    const y = pad + tableTop + r * ROW_HEIGHT;
    cells.forEach((cell, c) => {
      const x = pad + (c === 0 ? 0 : LETTER_WIDTH + (c - 1) * CELL_WIDTH);
      const w = c === 0 ? LETTER_WIDTH : CELL_WIDTH;
      parts.push(
        `<rect x="${num(x)}" y="${num(y)}" width="${w}" height="${ROW_HEIGHT}" fill="${cell.fill ? `#${cell.fill}` : 'none'}" stroke="#000000" stroke-width="${STROKE}"/>`,
      );
      if (cell.text !== '') parts.push(textAt(x + (w - helveticaWidth(cell.text, FONT_SIZE)) / 2, y, cell.text));
    });
  });
  const w = num(width + STROKE);
  const h = num(height + STROKE);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${parts.join('')}</svg>`;
};

/** The notes and the table as HTML, left to right, with inline colours that Word and Excel keep. */
export const tableHtml = (table: ExportTable): string => {
  const td = (cell: Cell, width: number) => {
    const fill = cell.fill ? `background:#${cell.fill};` : '';
    return `<td${cell.fill ? ` bgcolor="#${cell.fill}"` : ''} style="${fill}border:${STROKE}pt solid #000000;width:${width}pt;height:${ROW_HEIGHT}pt;text-align:center;vertical-align:middle;padding:0 2pt">${escapeXml(cell.text)}</td>`;
  };
  const text = `font-family:${FONT};font-size:${FONT_SIZE}pt;color:#000000`;
  const notes = exportMarks(table).map(
    (mark) => `<p dir="ltr" style="margin:0;${text}"><span style="background:#${EXPORT_COLORS[mark]}">${escapeXml(EXPORT_NOTES[mark])}</span></p>`,
  );
  const blank = notes.length > 0 ? `<p dir="ltr" style="margin:0;${text}">&nbsp;</p>` : '';
  const rows = gridOf(table).map((cells) => `<tr>${cells.map((cell, c) => td(cell, c === 0 ? LETTER_WIDTH : CELL_WIDTH)).join('')}</tr>`);
  return `${notes.join('')}${blank}<table dir="ltr" style="border-collapse:collapse;${text}">${rows.join('')}</table>`;
};

/** What goes on the clipboard: SVG as plain text (Illustrator) and the HTML notes and table (Word / Excel). */
export const clipboardTable = (table: ExportTable): { readonly text: string; readonly html: string } => ({
  text: tableSvg(table),
  html: tableHtml(table),
});
