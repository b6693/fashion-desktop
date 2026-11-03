import { describe, expect, it } from 'vitest';
import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import type { VersionValue } from '../versions/Version';
import { buildExportTable, safeFileName, type ExportTable } from './exportTable';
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

  it('a valid package: header row of sizes, letter column, numbers, grey and yellow cells', () => {
    const files = unzip(writeXlsx(buildExportTable(values, BASE, 'production')));
    expect(Object.keys(files).sort()).toEqual(
      ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'].sort(),
    );
    const sheet = files['xl/worksheets/sheet1.xml'] ?? '';
    expect(sheet).toContain('<c r="B1" s="1"><v>8</v></c><c r="C1" s="1"><v>10</v></c><c r="D1" s="1"><v>12</v></c>');
    expect(sheet).toContain('<c r="A2" s="1" t="inlineStr"><is><t>A</t></is></c>');
    expect(sheet).toContain('<c r="D2" s="3"><v>30.5</v></c>'); // grey
    expect(sheet).toContain('<c r="C3" s="4"><v>3.75</v></c>'); // yellow
    expect(sheet).toContain('<c r="D3" s="2"><v>4.25</v></c>');
    expect(files['xl/styles.xml']).toContain('FFD0D0D0');
  });

  it('labels and letters are escaped', () => {
    const table: ExportTable = { sizes: ['S<M'], rows: [{ letter: 'A&B', cells: [null] }] };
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
    // grey and yellow backgrounds
    expect(pdf).toContain('0.82 0.82 0.82 rg');
    expect(pdf).toContain('1 0.96 0.62 rg');

    const startxref = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    expect(pdf.slice(startxref).startsWith('xref')).toBe(true);
    const offsets = [...pdf.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((offset, i) => expect(pdf.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });

  it('portrait for few sizes, landscape for many; long tables continue on more pages', () => {
    expect(pdfLayout(1).landscape).toBe(false);
    expect(pdfLayout(10).landscape).toBe(false);
    expect(pdfLayout(14).landscape).toBe(true);
    const rows = Array.from({ length: 60 }, (_, i) => ({ letter: `P${i}`, cells: [{ value: 1, text: '1', correctionType: null }] }));
    const pdf = text(writePdf({ sizes: ['6'], rows }));
    expect(pdf).toContain('/Count 2');
  });

  it('text outside ASCII is reported instead of written', () => {
    expect(unsupportedPdfText({ sizes: ['8', 'גדול'], rows: [] })).toBe('גדול');
    expect(unsupportedPdfText(buildExportTable(values, BASE, 'production'))).toBeNull();
  });
});
