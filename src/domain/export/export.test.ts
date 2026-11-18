import { describe, expect, it } from 'vitest';
import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import type { VersionValue } from '../versions/Version';
import { buildExportTable, EXPORT_NOTES, exportMarks, rowMark, safeFileName, type ExportTable } from './exportTable';
import { pdfLayout, unsupportedPdfText, writePdf } from './pdf';
import { columnName, writeXlsx } from './xlsx';
import { crc32 } from './zip';

// D-11 exports – the table only; sample = base size only; quarter values as entered (D-16); marks coloured.

const T = '2026-11-02T08:00:00.000Z' as IsoDateTime;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;
const SIZES = ['8', '10', '12'];
const BASE = id(11); // size "10"

const values: VersionValue[] = [
  ['A', 1, [27.5, 29, 30.5]],
  ['J', 2, [3.5, 3.75, 4.25]],
].flatMap(([letter, order, row]) =>
  (row as number[]).map((value, i) => ({
    id: id(1000 + (order as number) * 10 + i),
    versionId: id(500),
    sourceModelParameterId: id(order as number),
    letter: letter as string,
    parameterName: `פרמטר ${letter as string}`,
    parameterSortOrder: order as number,
    sizeId: id(10 + i),
    sizeLabel: SIZES[i] ?? '',
    sizeSortOrder: i + 1,
    value,
    correctionType: letter === 'A' && i === 2 ? ('factory_deviation' as const) : letter === 'J' && i === 1 ? ('professional_change' as const) : null,
    correctionNote: null,
    createdAt: T,
  })),
);

/** Reads the stored entries of a ZIP written by `zip` (no compression). */
const unzip = (bytes: Uint8Array): Record<string, string> => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files: Record<string, string> = {};
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const crc = view.getUint32(at + 14, true);
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + nameLength));
    const data = bytes.subarray(at + 30 + nameLength, at + 30 + nameLength + size);
    expect(crc32(data)).toBe(crc);
    files[name] = new TextDecoder().decode(data);
    at += 30 + nameLength + size;
  }
  return files;
};

describe('export table (D-11)', () => {
  it('production: every size, smallest first; letters only; values rounded to 0.01', () => {
    const table = buildExportTable(values, BASE, 'production');
    expect(table.sizes).toEqual(['8', '10', '12']);
    expect(table.rows.map((r) => r.letter)).toEqual(['A', 'J']);
    expect(table.rows[1]?.cells.map((c) => c?.text)).toEqual(['3.5', '3.75', '4.25']);
    expect(table.rows[0]?.cells[2]?.correctionType).toBe('factory_deviation');
  });

  it('a row with a marked cell is marked whole; yellow wins over grey; the notes follow the marks used', () => {
    const table = buildExportTable(values, BASE, 'production');
    expect(table.rows.map((r) => r.mark)).toEqual(['factory_deviation', 'professional_change']);
    expect(exportMarks(table)).toEqual(['factory_deviation', 'professional_change']);
    const cell = (correctionType: 'factory_deviation' | 'professional_change' | null) => ({ value: 1, text: '1', correctionType });
    expect(rowMark([cell('factory_deviation'), cell('professional_change')])).toBe('professional_change');
    expect(rowMark([cell(null), null])).toBeNull();
    // the sample export holds the base size only – A's grey cell (size 12) is not in it
    expect(exportMarks(buildExportTable(values, BASE, 'sample'))).toEqual(['professional_change']);
  });

  it('sample: the base size column only', () => {
    const table = buildExportTable(values, BASE, 'sample');
    expect(table.sizes).toEqual(['10']);
    expect(table.rows.map((r) => r.cells.map((c) => c?.text))).toEqual([['29'], ['3.75']]);
  });

  it('file names Windows accepts', () => {
    expect(safeFileName('חצאית: גרסה 2 / ייצור')).toBe('חצאית- גרסה 2 - ייצור');
    expect(safeFileName('  ...  ')).toBe('export');
    expect(safeFileName('דגם.')).toBe('דגם');
  });
});

describe('xlsx (D-11)', () => {
  it('crc32 matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('column names', () => {
    expect([0, 1, 25, 26, 27].map(columnName)).toEqual(['A', 'B', 'Z', 'AA', 'AB']);
  });

  it('a valid package: header row of sizes, letter column, numbers, whole grey and yellow rows', () => {
    const files = unzip(writeXlsx(buildExportTable(values, BASE, 'production')));
    expect(Object.keys(files).sort()).toEqual(
      ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'].sort(),
    );
    const sheet = files['xl/worksheets/sheet1.xml'] ?? '';
    expect(sheet).toContain('<c r="B1" s="1"><v>8</v></c><c r="C1" s="1"><v>10</v></c><c r="D1" s="1"><v>12</v></c>');
    // row A is grey across its values, row J yellow; the letter cells keep the header colour
    expect(sheet).toContain('<c r="A2" s="1" t="inlineStr"><is><t>A</t></is></c><c r="B2" s="3"><v>27.5</v></c><c r="C2" s="3"><v>29</v></c><c r="D2" s="3"><v>30.5</v></c>');
    expect(sheet).toContain('<c r="A3" s="1" t="inlineStr"><is><t>J</t></is></c><c r="B3" s="4"><v>3.5</v></c><c r="C3" s="4"><v>3.75</v></c><c r="D3" s="4"><v>4.25</v></c>');
    expect(sheet).not.toContain('What is highlighted');
    expect(files['xl/styles.xml']).toContain('FFC8C8C8');
    expect(files['xl/styles.xml']).toContain('FFFFD966');
    expect(files['xl/styles.xml']).toContain('<cellXfs count="5">');
  });

  it('labels and letters are escaped', () => {
    const table: ExportTable = { sizes: ['S<M'], rows: [{ letter: 'A&B', mark: null, cells: [null] }] };
    const sheet = unzip(writeXlsx(table))['xl/worksheets/sheet1.xml'] ?? '';
    expect(sheet).toContain('<t>S&lt;M</t>');
    expect(sheet).toContain('<t>A&amp;B</t>');
  });
});

describe('pdf (D-11)', () => {
  const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

  it('a PDF with every label and value, the cross-reference pointing at each object', () => {
    const pdf = text(writePdf(buildExportTable(values, BASE, 'production')));
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    for (const shown of ['(8)', '(10)', '(12)', '(A)', '(J)', '(27.5)', '(3.75)', '(4.25)']) expect(pdf).toContain(shown);
    // gold header, grey and yellow rows, and a note for each colour above the table
    expect(pdf).toContain('1 0.85 0.4 rg');
    expect(pdf.match(/0.78 0.78 0.78 rg/g)?.length).toBe(1 + 3); // note + 3 cells, not the letter
    expect(pdf.match(/1 0.95 0.67 rg/g)?.length).toBe(1 + 3);
    expect(pdf.match(/1 0.85 0.4 rg/g)?.length).toBe(1 + 3 + 2); // header row (corner + 3 sizes) + 2 letters
    expect(pdf).toContain(`(${EXPORT_NOTES.factory_deviation})`);
    expect(pdf).toContain(`(${EXPORT_NOTES.professional_change})`);
    expect(pdf.indexOf(EXPORT_NOTES.factory_deviation)).toBeLessThan(pdf.indexOf(EXPORT_NOTES.professional_change));

    const startxref = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    expect(pdf.slice(startxref).startsWith('xref')).toBe(true);
    const offsets = [...pdf.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((offset, i) => expect(pdf.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });

  it('portrait for few sizes, landscape for many; long tables continue on more pages', () => {
    expect(pdfLayout(1).landscape).toBe(false);
    expect(pdfLayout(10).landscape).toBe(false);
    expect(pdfLayout(14).landscape).toBe(true);
    const rows = Array.from({ length: 60 }, (_, i) => ({ letter: `P${i}`, mark: null, cells: [{ value: 1, text: '1', correctionType: null }] }));
    const pdf = text(writePdf({ sizes: ['6'], rows }));
    expect(pdf).toContain('/Count 2');
    expect(pdf).not.toContain('What is highlighted');
  });

  it('only the note of the colour used; the notes take room from the first page only', () => {
    const per = pdfLayout(1).rowsPerPage;
    const row = (i: number, mark: 'factory_deviation' | null) => ({ letter: `P${i}`, mark, cells: [{ value: 1, text: '1', correctionType: mark }] });
    const plain = text(writePdf({ sizes: ['6'], rows: Array.from({ length: per }, (_, i) => row(i, null)) }));
    expect(plain).toContain('/Count 1');
    const marked = text(writePdf({ sizes: ['6'], rows: Array.from({ length: per }, (_, i) => row(i, i === 0 ? 'factory_deviation' : null)) }));
    expect(marked).toContain(`(${EXPORT_NOTES.factory_deviation})`);
    expect(marked).not.toContain(EXPORT_NOTES.professional_change);
    expect(marked).toContain('/Count 2');
  });

  it('the table sits at the bottom of the page, the notes right above it', () => {
    const one = text(writePdf({ sizes: ['6'], rows: [{ letter: 'A', mark: null, cells: [{ value: 1, text: '1', correctionType: null }] }] }));
    // bottom margin 36, row height 18: the row at y 36, the header at y 54
    expect(one).toContain('1 0.85 0.4 rg 36 36 40 18 re f');
    expect(one).toContain('1 0.85 0.4 rg 36 54 40 18 re f');
    const marked = text(writePdf({ sizes: ['6'], rows: [{ letter: 'A', mark: 'professional_change', cells: [{ value: 1, text: '1', correctionType: 'professional_change' }] }] }));
    // row 36, header 54, blank line 72, note 90 (its highlight starts 2 points up)
    expect(marked).toContain('1 0.95 0.67 rg 36 92 ');
    expect(marked).toContain('1 0.85 0.4 rg 36 54 40 18 re f');
  });

  it('text outside ASCII is reported instead of written', () => {
    expect(unsupportedPdfText({ sizes: ['8', 'גדול'], rows: [] })).toBe('גדול');
    expect(unsupportedPdfText(buildExportTable(values, BASE, 'production'))).toBeNull();
  });
});
