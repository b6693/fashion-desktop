import { describe, expect, it } from 'vitest';
import { zip } from '../export/zip';
import { calculateGrading } from '../grading/engine';
import type { SizeRef } from '../grading/rules';
import { analyzeBaseTable, columnLetters, sizeTypeOf, type BaseTable } from './baseTable';
import { deriveGrading, withGeneralOrder, type ImportChoices } from './deriveGrading';
import { deflatedXlsx, deflatedZip, storedXlsx } from './testing/xlsxFixture';
import { ImportFileError, inflateRaw, readZip } from './unzip';
import { readFirstSheet, type CellValue } from './xlsxRead';

// Stage 6ב: reading .xlsx (ZIP + deflate), recognising a base table and deriving grading rules (BR-23,
// findings of D-02). Standard data – .claude/rules/testing.md: sizes 3–12, base 6, value 68.

const deflate = async (data: Uint8Array): Promise<Uint8Array> => {
  const source = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(new Uint8Array(data));
      controller.close();
    },
  });
  const stream = source.pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

/** Deterministic pseudo-random bytes – incompressible, so the deflater writes stored blocks. */
const noise = (length: number): Uint8Array => {
  const out = new Uint8Array(length);
  let seed = 12345;
  for (let i = 0; i < length; i += 1) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    out[i] = seed >>> 24;
  }
  return out;
};

const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'];
const A = [59, 62, 65, 68, 71, 74, 77, 80]; // fixed +3
const B = [59, 62, 65, 68, 71, 74, 76, 78]; // 3→8: +3, 8→12: +2
const C = [10, 10.5, 11.25, 12, 12.5, 13.25, 14, 15]; // five runs → manual

/** The client's layout: sizes descending from column A, the letter column after them. */
const sheet = (rows: { letter: string; values: readonly CellValue[] }[], labels: readonly CellValue[] = LABELS): CellValue[][] => [
  [...[...labels].reverse(), '#REF!'],
  ...rows.map((r) => [...[...r.values].reverse(), r.letter]),
];

const table = (grid: CellValue[][]): BaseTable => {
  const result = analyzeBaseTable(grid);
  if (!result.ok) throw new Error(result.reason);
  return result.table;
};

const choose = (t: BaseTable, base = '6', exclude: readonly string[] = []): ImportChoices => ({
  baseSizeKey: t.sizes.find((s) => s.label === base)?.key ?? '',
  sizeKeys: t.sizes.filter((s) => s.includedByDefault && !exclude.includes(s.label)).map((s) => s.key),
  parameters: t.rows.filter((r) => r.includedByDefault).map((r) => ({ key: r.key, letter: r.letter, name: `פרמטר ${r.letter}` })),
});

describe('deflate and ZIP (RFC 1951, APPNOTE)', () => {
  it('inflates fixed, dynamic and stored blocks back to the original bytes', async () => {
    const short = new TextEncoder().encode('A A A B');
    const long = new TextEncoder().encode('<row><c r="A1"><v>68</v></c></row>'.repeat(400) + 'סוף');
    const random = noise(70_000);
    for (const data of [short, long, random, new Uint8Array(0)]) {
      // Compared as arrays: the test environments may create Uint8Array in different realms.
      expect(Array.from(inflateRaw(await deflate(data), data.length))).toEqual(Array.from(data));
    }
  });

  it('reads stored and deflated entries; a broken or foreign file is rejected', async () => {
    const data = new TextEncoder().encode('שלום '.repeat(100));
    const archive = readZip(await deflatedZip([{ name: 'a.txt', data }], deflate));
    expect(archive.names).toEqual(['a.txt']);
    expect(Array.from(archive.read('a.txt') ?? [])).toEqual(Array.from(data));
    expect(archive.read('missing')).toBeNull();

    expect(() => readZip(new TextEncoder().encode('not a zip at all, just text'))).toThrow(ImportFileError);
    const broken = await deflatedZip([{ name: 'a.txt', data }], async () => new Uint8Array([0xff, 0xff, 0xff]));
    expect(() => readZip(broken).read('a.txt')).toThrow(ImportFileError);
  });
});

describe('reading the first worksheet', () => {
  it('shared strings, numbers, entities; the sheet is found through the workbook relationships', async () => {
    const rows: CellValue[][] = [
      ['12', 10, null, 'A & B'],
      [9.6999999999, 'x<y', 3.25],
    ];
    for (const file of [storedXlsx(rows), await deflatedXlsx(rows, deflate)]) {
      expect(readFirstSheet(file)).toEqual([
        ['12', 10, null, 'A & B'],
        [9.6999999999, 'x<y', 3.25],
      ]);
    }
  });

  it('inline strings, cached formula values, errors and cells without a reference', () => {
    const xml =
      '<worksheet><sheetData><row r="2"><c r="B2" t="inlineStr"><is><r><t>פרמ</t></r><r><t xml:space="preserve">טר </t></r></is></c>' +
      '<c r="C2"><f>A1*2</f><v>136</v></c><c r="D2" t="str"><f>"M"</f><v>3M</v></c><c r="E2" t="e"><v>#REF!</v></c><c><v>7</v></c></row></sheetData></worksheet>';
    const file = storedXlsxRaw({ 'xl/worksheets/sheet1.xml': xml });
    expect(readFirstSheet(file)).toEqual([undefined, [null, 'פרמטר ', 136, '3M', null, 7]].map((r) => r ?? []));
  });

  it('an archive without a worksheet is not an xlsx file', () => {
    expect(() => readFirstSheet(storedXlsxRaw({ 'word/document.xml': '<w/>' }))).toThrow(ImportFileError);
  });
});

/** A stored ZIP from raw file texts. */
const storedXlsxRaw = (files: Record<string, string>): Uint8Array =>
  zip(Object.entries(files).map(([name, text]) => ({ name, data: new TextEncoder().encode(text) })));

describe('recognising a base table (BR-23)', () => {
  it('sizes become ascending, letters and values are read, floating point noise is rounded', () => {
    const t = table(sheet([{ letter: 'a', values: A.map((v, i) => (i === 3 ? 67.99999999 : v)) }, { letter: 'B', values: B }]));
    expect(t.sizes.map((s) => s.label)).toEqual(LABELS);
    expect(t.sizes.every((s) => s.includedByDefault && s.sizeType === 'numeric')).toBe(true);
    expect(t.rows.map((r) => [r.letter, r.includedByDefault, r.issues])).toEqual([
      ['A', true, []],
      ['B', true, []],
    ]);
    expect(t.rows[0]?.values).toEqual(A);
    expect(t.warnings).toEqual([]);
  });

  it('a duplicate size and a duplicate letter are reported and left out by default; empty cells are reported', () => {
    const labels = ['3M', '6M', '12M', '24M', '24M'];
    const t = table(
      sheet(
        [
          { letter: 'A', values: [40, 42, 44, 46, 47] },
          { letter: 'B', values: [20, null, 22, ' ', 24] },
          { letter: 'A', values: [40, 42, null, null, null] },
          { letter: 'X1', values: [null, null, null, null, null] },
        ],
        labels,
      ),
    );
    expect(t.sizes.map((s) => [s.label, s.sizeType, s.includedByDefault, s.issues])).toEqual([
      ['3M', 'age', true, []],
      ['6M', 'age', true, []],
      ['12M', 'age', true, []],
      ['24M', 'age', true, []],
      ['24M', 'age', false, ['duplicate_size']],
    ]);
    expect(t.rows.map((r) => [r.letter, r.includedByDefault, r.issues])).toEqual([
      ['A', true, []],
      ['B', true, ['empty_cells']],
      ['A', false, ['empty_cells', 'duplicate_letter']],
      ['X1', false, ['empty_row']],
    ]);
    expect(t.rows[1]?.values).toEqual([20, null, 22, null, 24]);
  });

  it('a broken size column (pasted rubbish, jumps of tens of cm) is suspicious and left out by default', () => {
    const broken = (values: readonly number[]) => values.map((v, i) => (i === values.length - 1 ? v + 40 : v));
    const t = table(sheet([{ letter: 'A', values: broken(A) }, { letter: 'B', values: broken(B) }, { letter: 'C', values: C }]));
    expect(t.sizes.find((s) => s.label === '12')).toMatchObject({ includedByDefault: false, issues: ['suspicious_column'] });
    expect(t.sizes.filter((s) => s.issues.length > 0)).toHaveLength(1);
  });

  it('copies of the letter column with other letters are a warning', () => {
    const grid = sheet([{ letter: 'A', values: A }, { letter: 'B', values: B }]).map((row, r) => [...row, r === 0 ? null : r === 2 ? 'Z' : 'A']);
    expect(table(grid).warnings).toEqual([{ code: 'letter_columns_differ', columns: [columnLetters(9)] }]);
  });

  it('a sheet without letters, sizes or rows is not a base table', () => {
    expect(analyzeBaseTable([['3', '4'], [1, 2]])).toEqual({ ok: false, reason: 'no_letter_column' });
    expect(analyzeBaseTable([[null, null], [1, 'A']])).toEqual({ ok: false, reason: 'no_sizes' });
    expect(analyzeBaseTable([])).toEqual({ ok: false, reason: 'no_letter_column' });
  });

  it('size types follow the label', () => {
    expect([sizeTypeOf('10'), sizeTypeOf('3.5'), sizeTypeOf('18M'), sizeTypeOf('XS')]).toEqual(['numeric', 'numeric', 'age', 'other']);
  });
});

/** Recalculates the derived parameters with the real engine (BR-09) – general order = import order. */
const recalculate = (t: BaseTable, choices: ImportChoices) => {
  const derived = deriveGrading(t, choices);
  const refs: SizeRef[] = derived.sizes.map((s, i) => ({ id: s.key, label: s.label, generalOrder: i + 1 }));
  const rows = (rules: readonly { fromKey: string; toKey: string; increment: number }[]) =>
    rules.map((r) => ({ fromSizeId: r.fromKey, toSizeId: r.toKey, increment: r.increment }));
  const result = calculateGrading({
    activeSizes: refs,
    baseSizeId: choices.baseSizeKey,
    sizes: new Map(refs.map((r) => [r.id, r])),
    parameters: derived.parameters.map((p) => ({
      id: p.key,
      baseValue: p.baseValue,
      gradingMethod: p.method,
      fixedIncrement: p.fixedIncrement,
      ranges: rows(p.ranges),
      manual: rows(p.manual),
    })),
  });
  return { derived, values: result.results.map((r) => (r.ok ? refs.map((s) => Math.round((r.values[s.id] ?? 0) * 1000) / 1000) : null)) };
};

describe('deriving the grading method (BR-23)', () => {
  it('fixed, ranges and manual – and recalculating gives back the values of the file exactly', () => {
    const t = table(sheet([{ letter: 'A', values: A }, { letter: 'B', values: B }, { letter: 'C', values: C }]));
    const { derived, values } = recalculate(t, choose(t));

    expect(derived.parameters.map((p) => [p.letter, p.name, p.baseValue, p.method, p.fixedIncrement])).toEqual([
      ['A', 'פרמטר A', 68, 'fixed', 3],
      ['B', 'פרמטר B', 68, 'range', null],
      ['C', 'פרמטר C', 12, 'manual', null],
    ]);
    const label = (key: string) => t.sizes.find((s) => s.key === key)?.label;
    expect(derived.parameters[1]?.ranges.map((r) => [label(r.fromKey), label(r.toKey), r.increment])).toEqual([
      ['3', '8', 3],
      ['8', '12', 2],
    ]);
    expect(derived.parameters[2]?.manual).toHaveLength(7);
    expect(values).toEqual([A, B, C]);
  });

  it('the base size may be first or last; excluding a size changes the jumps', () => {
    const t = table(sheet([{ letter: 'B', values: B }]));
    for (const base of ['3', '12']) expect(recalculate(t, choose(t, base)).values).toEqual([B]);
    const without10 = recalculate(t, choose(t, '6', ['10']));
    expect(without10.derived.parameters[0]?.ranges.map((r) => r.increment)).toEqual([3, 4]);
    expect(without10.values).toEqual([B.filter((_, i) => i !== 6)]);
  });

  it('a missing value leaves the parameter with its base value and no method; negative and outlier jumps warn', () => {
    const t = table(
      sheet([
        { letter: 'A', values: [59, 62, null, 68, 71, 74, 77, 80] },
        { letter: 'D', values: [5, 5.5, 6, 6.5, 6, 6.5, 7, 30] },
      ]),
    );
    const [a, d] = deriveGrading(t, choose(t, '6', [])).parameters;
    expect(a).toMatchObject({ method: null, baseValue: 68, missing: ['5'], ranges: [], manual: [] });
    expect(d?.warnings).toEqual([
      { code: 'negative_jump', from: '6', to: '7' },
      { code: 'outlier_jump', from: '10', to: '12' },
    ]);
  });

  it('one size only: a fixed jump of 0', () => {
    const t = table(sheet([{ letter: 'A', values: [68] }], ['6']));
    const { derived, values } = recalculate(t, choose(t));
    expect(derived.parameters[0]).toMatchObject({ method: 'fixed', fixedIncrement: 0 });
    expect(values).toEqual([[68]]);
  });

  it('ranges that the general size order cannot reproduce fall back to manual rules (D-15)', () => {
    const t = table(sheet([{ letter: 'B', values: B }]));
    const [b] = deriveGrading(t, choose(t)).parameters;
    if (!b) throw new Error('no parameter');
    const keys = t.sizes.map((s) => s.key);
    const inOrder = keys.map((key, i) => ({ key, id: key, label: key, generalOrder: i + 1 }));
    expect(withGeneralOrder(b, inOrder)).toBe(b);
    // "12" sits before "10" in the general size table.
    const swapped = inOrder.map((r) => (r.generalOrder === 7 ? { ...r, generalOrder: 8 } : r.generalOrder === 8 ? { ...r, generalOrder: 7 } : r));
    const fallback = withGeneralOrder(b, swapped);
    expect(fallback.method).toBe('manual');
    expect(fallback.manual.map((r) => r.increment)).toEqual([3, 3, 3, 3, 3, 2, 2]);
  });
});
