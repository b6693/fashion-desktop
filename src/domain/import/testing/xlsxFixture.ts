import { crc32, zip } from '../../export/zip';
import type { CellValue } from '../xlsxRead';

// Builds small .xlsx files for tests – the shape Excel writes: shared strings, numbers, a workbook with
// relationships. `deflate` (CompressionStream in tests) makes compressed entries (method 8).

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const columnName = (index: number): string => {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
};

export const xlsxParts = (rows: readonly (readonly CellValue[])[]): { name: string; text: string }[] => {
  const shared: string[] = [];
  const sharedIndex = (text: string) => {
    const at = shared.indexOf(text);
    if (at >= 0) return at;
    shared.push(text);
    return shared.length - 1;
  };
  const sheetRows = rows
    .map((row, r) => {
      const cells = row
        .map((cell, c) => {
          const ref = `${columnName(c)}${r + 1}`;
          if (cell === null) return '';
          if (typeof cell === 'number') return `<c r="${ref}" s="1"><v>${cell}</v></c>`;
          return `<c r="${ref}" t="s"><v>${sharedIndex(cell)}</v></c>`;
        })
        .join('');
      return `<row r="${r + 1}" spans="1:${row.length}">${cells}</row>`;
    })
    .join('');
  return [
    { name: '[Content_Types].xml', text: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
    {
      name: 'xl/workbook.xml',
      text: '<?xml version="1.0"?><workbook xmlns:r="r"><sheets><sheet name="גיליון1" sheetId="1" r:id="rId3"/></sheets></workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      text: '<?xml version="1.0"?><Relationships><Relationship Id="rId1" Type="styles" Target="styles.xml"/><Relationship Id="rId3" Type="worksheet" Target="worksheets/data.xml"/></Relationships>',
    },
    { name: 'xl/worksheets/data.xml', text: `<?xml version="1.0"?><worksheet><sheetData>${sheetRows}</sheetData></worksheet>` },
    { name: 'xl/sharedStrings.xml', text: `<?xml version="1.0"?><sst>${shared.map((s) => `<si><t>${escape(s)}</t></si>`).join('')}</sst>` },
  ];
};

/** Stored entries (no compression). */
export const storedXlsx = (rows: readonly (readonly CellValue[])[]): Uint8Array =>
  zip(xlsxParts(rows).map((p) => ({ name: p.name, data: new TextEncoder().encode(p.text) })));

/** A ZIP whose entries are compressed with `deflate` (raw deflate, method 8). */
export const deflatedZip = async (entries: readonly { name: string; data: Uint8Array }[], deflate: (data: Uint8Array) => Promise<Uint8Array>) => {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const compressed = await deflate(entry.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(8, 8, true);
    local.setUint32(14, crc32(entry.data), true);
    local.setUint32(18, compressed.length, true);
    local.setUint32(22, entry.data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, compressed);
    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x02014b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 20, true);
    header.setUint16(10, 8, true);
    header.setUint32(16, crc32(entry.data), true);
    header.setUint32(20, compressed.length, true);
    header.setUint32(24, entry.data.length, true);
    header.setUint16(28, name.length, true);
    header.setUint32(42, offset, true);
    central.push(new Uint8Array(header.buffer), name);
    offset += 30 + name.length + compressed.length;
  }
  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

export const deflatedXlsx = (rows: readonly (readonly CellValue[])[], deflate: (data: Uint8Array) => Promise<Uint8Array>) =>
  deflatedZip(
    xlsxParts(rows).map((p) => ({ name: p.name, data: new TextEncoder().encode(p.text) })),
    deflate,
  );
