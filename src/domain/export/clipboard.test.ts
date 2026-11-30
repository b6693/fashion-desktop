import { describe, expect, it } from 'vitest';
import { clipboardTable, tableHtml, tableSvg } from './clipboard';
import { buildGridExportTable, EXPORT_COLORS, EXPORT_NOTES, isEmptyExport, type ExportGrid } from './exportTable';
import { helveticaWidth } from './pdf';

// D-43: the table copied for the product file – the export layout (D-11) with the colour notes of the PDF,
// as SVG (Illustrator) and HTML (Word / Excel).

const grid: ExportGrid = {
  sizes: [
    { id: 's8', label: '8' },
    { id: 's10', label: '10' },
    { id: 's12', label: '12' },
  ],
  parameters: [
    { id: 'a', letter: 'A' },
    { id: 'j', letter: 'J' },
  ],
  values: [
    { parameterId: 'a', sizeId: 's8', value: 27.5, correctionType: null },
    { parameterId: 'a', sizeId: 's10', value: 29, correctionType: null },
    { parameterId: 'a', sizeId: 's12', value: 30.5, correctionType: 'factory_deviation' },
    { parameterId: 'j', sizeId: 's8', value: 3.5, correctionType: null },
    { parameterId: 'j', sizeId: 's10', value: 3.755, correctionType: 'professional_change' },
  ],
};

const count = (text: string, part: string): number => text.split(part).length - 1;

describe('a grid in the export layout (D-11, D-43)', () => {
  it('production: every size in order, values as shown (0.01), a missing value is an empty cell, rows coloured by their marks', () => {
    const table = buildGridExportTable(grid, 's10', 'production');
    expect(table.sizes).toEqual(['8', '10', '12']);
    expect(table.rows.map((r) => [r.letter, r.mark, r.cells.map((c) => c?.text ?? null)])).toEqual([
      ['A', 'factory_deviation', ['27.5', '29', '30.5']],
      ['J', 'professional_change', ['3.5', '3.76', null]],
    ]);
  });

  it('sample: the base size only; without a base size there is nothing to copy', () => {
    const sample = buildGridExportTable(grid, 's10', 'sample');
    expect(sample.sizes).toEqual(['10']);
    expect(sample.rows.map((r) => [r.letter, r.mark, r.cells.map((c) => c?.text)])).toEqual([
      ['A', null, ['29']],
      ['J', 'professional_change', ['3.76']],
    ]);
    expect(isEmptyExport(buildGridExportTable(grid, null, 'sample'))).toBe(true);
  });
});

describe('clipboard content (D-43)', () => {
  const table = buildGridExportTable(grid, 's10', 'production');
  const plain = buildGridExportTable({ ...grid, values: grid.values.map((v) => ({ ...v, correctionType: null })) }, 's10', 'production');
  const svgTexts = (svg: string) => [...svg.matchAll(/>([^<]+)<\/text>/g)].map((m) => m[1]);

  it('SVG without marks: one rectangle per cell in points like the PDF, gold header and letters, no notes', () => {
    const svg = tableSvg(plain);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="208.5" height="54.5" viewBox="0 0 208.5 54.5">')).toBe(true);
    expect(count(svg, '<rect ')).toBe(12);
    expect(count(svg, `fill="#${EXPORT_COLORS.header}"`)).toBe(6);
    expect(count(svg, '<text ')).toBe(3 + 2 + 5);
    expect(svg).not.toContain(EXPORT_NOTES.factory_deviation);
  });

  it('SVG with marks: like the PDF – a note per colour (grey first) highlighted in its colour, a blank line, then the table', () => {
    const svg = tableSvg(table);
    const noteWidth = helveticaWidth(EXPORT_NOTES.factory_deviation, 10) + 8;
    const width = Math.round((Math.max(208, noteWidth) + 0.5) * 100) / 100;
    expect(svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="108.5"`)).toBe(true);
    expect(svgTexts(svg).slice(0, 3)).toEqual([EXPORT_NOTES.factory_deviation, EXPORT_NOTES.professional_change, '8']);
    // The note highlights have no frame; the rows are coloured across their values.
    expect(svg).toContain(`<rect x="0.25" y="2.25" width="${Math.round(noteWidth * 100) / 100}" height="14" fill="#${EXPORT_COLORS.factory_deviation}"/>`);
    expect(count(svg, `fill="#${EXPORT_COLORS.factory_deviation}"`)).toBe(1 + 3);
    expect(count(svg, `fill="#${EXPORT_COLORS.professional_change}"`)).toBe(1 + 3);
    // The header row starts after two notes and a blank line.
    expect(svg).toContain(`<rect x="0.25" y="54.25" width="40" height="18" fill="#${EXPORT_COLORS.header}"`);
  });

  it('SVG: text is centred by its width, on the baseline of the PDF, and escaped', () => {
    const svg = tableSvg(plain);
    const x = 0.25 + 40 + 56 + (56 - helveticaWidth('10', 10)) / 2;
    expect(svg).toContain(`<text x="${Math.round(x * 100) / 100}" y="12.25" font-family="Arial, Helvetica, sans-serif" font-size="10" fill="#000000">10</text>`);
    expect(tableSvg({ sizes: ['S&M'], rows: [{ letter: '<A>', mark: null, cells: [null] }] })).toContain('>&lt;A&gt;</text>');
  });

  it('HTML: the notes highlighted in their colours, a blank line, then the table left to right with the same colours', () => {
    const html = tableHtml(table);
    expect(html.indexOf(EXPORT_NOTES.factory_deviation)).toBeLessThan(html.indexOf(EXPORT_NOTES.professional_change));
    expect(html.indexOf(EXPORT_NOTES.professional_change)).toBeLessThan(html.indexOf('<table dir="ltr"'));
    expect(html).toContain(`<span style="background:#${EXPORT_COLORS.factory_deviation}">${EXPORT_NOTES.factory_deviation}</span>`);
    expect(html).toContain('&nbsp;</p><table');
    expect(count(html, '<tr>')).toBe(3);
    expect(count(html, `bgcolor="#${EXPORT_COLORS.factory_deviation}"`)).toBe(3);
    expect(html).toMatch(/<tr><td bgcolor="#FFD966"[^>]*><\/td><td bgcolor="#FFD966"[^>]*>8<\/td>/);
    expect(html).toContain('>3.76</td>');
    expect(tableHtml(plain).startsWith('<table dir="ltr"')).toBe(true);
  });

  it('the plain text is the SVG and the rich text is the HTML', () => {
    expect(clipboardTable(table)).toEqual({ text: tableSvg(table), html: tableHtml(table) });
  });
});
