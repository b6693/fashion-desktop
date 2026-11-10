import { ImportFileError, readZip } from './unzip';

// Reading the cells of the first worksheet of an .xlsx file (Office Open XML, SpreadsheetML) – pure
// TypeScript (BR-23). Only what a base table needs: numbers, shared / inline strings and the cached value
// of formulas. Styles, merged cells and other sheets are ignored.

export type CellValue = string | number | null;
/** Rows of cells; grid[0][0] = A1. Rows may have different lengths. */
export type Grid = CellValue[][];

/** Limits that keep a broken file from producing a huge grid. */
const MAX_ROWS = 2000;
const MAX_COLUMNS = 200;

const decodeXml = (text: string): string =>
  text.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (_, entity: string) => {
    if (entity === 'lt') return '<';
    if (entity === 'gt') return '>';
    if (entity === 'amp') return '&';
    if (entity === 'quot') return '"';
    if (entity === 'apos') return "'";
    const code = entity.startsWith('#x') ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : '';
  });

const attribute = (attributes: string, name: string): string | null => {
  const match = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes);
  return match ? decodeXml(match[1] ?? '') : null;
};

/** The text of every <t> inside, without phonetic runs (<rPh>). */
const textOf = (xml: string): string =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>|<t\b[^>]*\/>/g)].map((m) => decodeXml(m[1] ?? '')).join('');

/** "AB12" → column 27 (0-based), row 11 (0-based). */
export const parseCellRef = (ref: string): { row: number; column: number } | null => {
  const match = /^([A-Z]{1,3})(\d+)$/.exec(ref.toUpperCase());
  if (!match) return null;
  let column = 0;
  for (const char of match[1] ?? '') column = column * 26 + (char.charCodeAt(0) - 64);
  return { row: Number(match[2]) - 1, column: column - 1 };
};

const sheetPath = (files: { read(name: string): Uint8Array | null }, decoder: TextDecoder): string => {
  const workbook = files.read('xl/workbook.xml');
  const rels = files.read('xl/_rels/workbook.xml.rels');
  if (workbook && rels) {
    const firstSheet = /<sheet\b([^>]*)\/?>/.exec(decoder.decode(workbook));
    const relId = firstSheet ? attribute(firstSheet[1] ?? '', 'r:id') : null;
    for (const match of decoder.decode(rels).matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      const attributes = match[1] ?? '';
      if (relId === null || attribute(attributes, 'Id') !== relId) continue;
      const target = attribute(attributes, 'Target') ?? '';
      return target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
    }
  }
  return 'xl/worksheets/sheet1.xml';
};

export const readFirstSheet = (content: Uint8Array): Grid => {
  const files = readZip(content);
  const decoder = new TextDecoder();
  const sheet = files.read(sheetPath(files, decoder));
  if (sheet === null) throw new ImportFileError('not_xlsx');

  const sharedXml = files.read('xl/sharedStrings.xml');
  const shared = sharedXml ? [...decoder.decode(sharedXml).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1] ?? '')) : [];

  const grid: Grid = [];
  const xml = decoder.decode(sheet);
  let nextRow = 0;
  for (const rowMatch of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = attribute(rowMatch[1] ?? '', 'r');
    const rowIndex = r !== null ? Number(r) - 1 : nextRow;
    nextRow = rowIndex + 1;
    if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= MAX_ROWS) continue;
    let nextColumn = 0;
    for (const cellMatch of (rowMatch[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attributes = cellMatch[1] ?? '';
      const inner = cellMatch[2] ?? '';
      const ref = attribute(attributes, 'r');
      const column = (ref !== null ? parseCellRef(ref)?.column : undefined) ?? nextColumn;
      nextColumn = column + 1;
      if (column >= MAX_COLUMNS) continue;
      const type = attribute(attributes, 't');
      const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let value: CellValue = null;
      if (type === 's') value = raw === undefined ? null : (shared[Number(raw)] ?? null);
      else if (type === 'inlineStr') value = textOf(/<is\b[^>]*>([\s\S]*?)<\/is>/.exec(inner)?.[1] ?? '');
      else if (type === 'str' || type === 'b') value = raw === undefined ? null : decodeXml(raw);
      else if (type === 'e') value = null;
      else if (raw !== undefined && raw.trim() !== '') {
        const number = Number(raw);
        value = Number.isFinite(number) ? number : null;
      }
      const row = (grid[rowIndex] ??= []);
      row[column] = value;
    }
  }
  // Fill holes so every row is a dense array.
  for (let i = 0; i < grid.length; i += 1) {
    const row = grid[i] ?? [];
    grid[i] = Array.from({ length: row.length }, (_, j) => row[j] ?? null);
  }
  return grid;
};
