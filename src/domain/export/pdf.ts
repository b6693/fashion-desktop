import { EXPORT_COLORS, EXPORT_NOTES, exportMarks, type ExportTable } from './exportTable';

// D-11: the version table as a PDF – pure TypeScript, no packages. The table holds only letters,
// size labels and numbers, so the standard Helvetica font is enough (no embedded font). A label
// outside printable ASCII cannot be written – callers check `unsupportedPdfText` first.

// Helvetica advance widths (units of 1/1000 em) for ASCII 32–126, from the standard AFM.
// prettier-ignore
const WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

const PRINTABLE = /^[\x20-\x7e]*$/;

/** The first text the PDF cannot show (non-ASCII), or null when everything is printable. */
export const unsupportedPdfText = (table: ExportTable): string | null =>
  [...table.sizes, ...table.rows.map((r) => r.letter)].find((text) => !PRINTABLE.test(text)) ?? null;

/** Width of a text in Helvetica (Arial has the same widths); characters outside ASCII count as a digit. */
export const helveticaWidth = (text: string, fontSize: number): number =>
  [...text].reduce((sum, ch) => sum + (WIDTHS[ch.charCodeAt(0) - 32] ?? 556), 0) * (fontSize / 1000);

const FONT_SIZE = 10;
const textWidth = (text: string): number => helveticaWidth(text, FONT_SIZE);
const escapePdf = (text: string): string => text.replace(/[\\()]/g, (ch) => `\\${ch}`);
const num = (value: number): string => String(Math.round(value * 100) / 100);
const rgb = (hex: string): string =>
  [0, 2, 4].map((i) => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');

const A4 = { width: 595, height: 842 } as const;
const MARGIN = 36;
const ROW_HEIGHT = 18;
const LETTER_WIDTH = 40;
const MAX_CELL_WIDTH = 56;
const MIN_PORTRAIT_CELL = 44;

export interface PdfLayout {
  readonly landscape: boolean;
  readonly pageWidth: number;
  readonly pageHeight: number;
  readonly cellWidth: number;
  /** Data rows per page (the header row repeats on every page). */
  readonly rowsPerPage: number;
}

/** Portrait while every size column gets a comfortable width; otherwise landscape. */
export const pdfLayout = (sizeCount: number): PdfLayout => {
  const columns = Math.max(sizeCount, 1);
  const portraitCell = (A4.width - 2 * MARGIN - LETTER_WIDTH) / columns;
  const landscape = portraitCell < MIN_PORTRAIT_CELL;
  const pageWidth = landscape ? A4.height : A4.width;
  const pageHeight = landscape ? A4.width : A4.height;
  const cellWidth = Math.min(MAX_CELL_WIDTH, (pageWidth - 2 * MARGIN - LETTER_WIDTH) / columns);
  const rowsPerPage = Math.floor((pageHeight - 2 * MARGIN) / ROW_HEIGHT) - 1;
  return { landscape, pageWidth, pageHeight, cellWidth, rowsPerPage };
};

/** Drawing operators of one cell: optional fill, border, centred text. */
const cell = (x: number, y: number, width: number, text: string, fill: string | null): string => {
  const ops: string[] = [];
  if (fill) ops.push(`${rgb(fill)} rg ${num(x)} ${num(y)} ${num(width)} ${ROW_HEIGHT} re f`);
  ops.push(`0 0 0 RG ${num(x)} ${num(y)} ${num(width)} ${ROW_HEIGHT} re S`);
  if (text !== '') {
    const tx = x + (width - textWidth(text)) / 2;
    const ty = y + (ROW_HEIGHT - FONT_SIZE) / 2 + 2;
    ops.push(`0 0 0 rg BT /F1 ${FONT_SIZE} Tf ${num(tx)} ${num(ty)} Td (${escapePdf(text)}) Tj ET`);
  }
  return ops.join('\n');
};

/** A note line above the table, highlighted in its colour like the factory sheet. */
const note = (x: number, y: number, text: string, fill: string): string => {
  const ty = y + (ROW_HEIGHT - FONT_SIZE) / 2 + 2;
  return `${rgb(fill)} rg ${num(x)} ${num(y + 2)} ${num(textWidth(text) + 8)} ${ROW_HEIGHT - 4} re f
0 0 0 rg BT /F1 ${FONT_SIZE} Tf ${num(x + 4)} ${num(ty)} Td (${escapePdf(text)}) Tj ET`;
};

const pageContent = (table: ExportTable, rows: ExportTable['rows'], layout: PdfLayout, notes: readonly (keyof typeof EXPORT_NOTES)[]): string => {
  const ops = ['0.5 w'];
  // The table sits at the bottom of the page (2026-11-18): the notes, a blank line, the header and the rows
  // are stacked up from the bottom margin, so the room above stays empty.
  const lines = (notes.length > 0 ? notes.length + 1 : 0) + 1 + rows.length;
  let top = MARGIN + lines * ROW_HEIGHT;
  notes.forEach((mark) => {
    top -= ROW_HEIGHT;
    ops.push(note(MARGIN, top, EXPORT_NOTES[mark], EXPORT_COLORS[mark]));
  });
  if (notes.length > 0) top -= ROW_HEIGHT; // a blank line between the notes and the table
  const header = top - ROW_HEIGHT;
  ops.push(cell(MARGIN, header, LETTER_WIDTH, '', EXPORT_COLORS.header));
  table.sizes.forEach((label, i) => ops.push(cell(MARGIN + LETTER_WIDTH + i * layout.cellWidth, header, layout.cellWidth, label, EXPORT_COLORS.header)));
  rows.forEach((row, r) => {
    const y = header - (r + 1) * ROW_HEIGHT;
    // A marked row is coloured across its values; the letter cell keeps the header colour.
    const fill = row.mark ? EXPORT_COLORS[row.mark] : null;
    ops.push(cell(MARGIN, y, LETTER_WIDTH, row.letter, EXPORT_COLORS.header));
    row.cells.forEach((c, i) => ops.push(cell(MARGIN + LETTER_WIDTH + i * layout.cellWidth, y, layout.cellWidth, c?.text ?? '', fill)));
  });
  return ops.join('\n');
};

export const writePdf = (table: ExportTable): Uint8Array => {
  const layout = pdfLayout(table.sizes.length);
  // The notes for the colours used go right above the table on the first page (one line each and a blank line).
  const notes = exportMarks(table);
  const firstPageRows = layout.rowsPerPage - (notes.length > 0 ? notes.length + 1 : 0);
  const pages: ExportTable['rows'][] = [table.rows.slice(0, firstPageRows)];
  for (let i = firstPageRows; i < table.rows.length; i += layout.rowsPerPage) pages.push(table.rows.slice(i, i + layout.rowsPerPage));

  // Objects: 1 catalog, 2 page tree, 3 font, then a page and its content stream per page.
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  pages.forEach((rows, i) => {
    const pageId = pageIds[i] ?? 0;
    const content = pageContent(table, rows, layout, i === 0 ? notes : []);
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${layout.pageWidth} ${layout.pageHeight}] ` +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });

  // Every character is ASCII, so string length equals byte length for the cross-reference offsets.
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objects[id] ?? ''}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) out += `${String(offsets[id] ?? 0).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
};
