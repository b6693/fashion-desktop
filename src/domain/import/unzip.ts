// Reading a ZIP archive (an .xlsx file) – pure TypeScript, no packages (BR-23).
// ZIP: PKWARE APPNOTE (end of central directory → central directory → local headers).
// Deflate: RFC 1951 – stored, fixed Huffman and dynamic Huffman blocks (after zlib's "puff").

/** The file is not a readable ZIP / xlsx. The use case turns it into a rule violation for the UI. */
export class ImportFileError extends Error {
  constructor(readonly reason: 'not_zip' | 'unsupported_compression' | 'corrupt' | 'not_xlsx') {
    super(`import file: ${reason}`);
    this.name = 'ImportFileError';
  }
}

const MAX_BITS = 15;
const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CODE_LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

interface Huffman {
  readonly counts: Uint16Array;
  readonly symbols: Uint16Array;
}

const huffman = (lengths: ArrayLike<number>): Huffman => {
  const counts = new Uint16Array(MAX_BITS + 1);
  for (let i = 0; i < lengths.length; i += 1) counts[lengths[i] ?? 0] = (counts[lengths[i] ?? 0] ?? 0) + 1;
  counts[0] = 0;
  const offsets = new Uint16Array(MAX_BITS + 1);
  for (let len = 1; len < MAX_BITS; len += 1) offsets[len + 1] = (offsets[len] ?? 0) + (counts[len] ?? 0);
  const symbols = new Uint16Array(lengths.length);
  for (let symbol = 0; symbol < lengths.length; symbol += 1) {
    const len = lengths[symbol] ?? 0;
    if (len !== 0) {
      symbols[offsets[len] ?? 0] = symbol;
      offsets[len] = (offsets[len] ?? 0) + 1;
    }
  }
  return { counts, symbols };
};

const FIXED = (() => {
  const lengths = new Uint8Array(288);
  lengths.fill(8, 0, 144);
  lengths.fill(9, 144, 256);
  lengths.fill(7, 256, 280);
  lengths.fill(8, 280, 288);
  return { literals: huffman(lengths), distances: huffman(new Uint8Array(30).fill(5)) };
})();

class Inflater {
  private position = 0;
  private bitBuffer = 0;
  private bitCount = 0;
  private output: Uint8Array;
  private length = 0;

  constructor(
    private readonly input: Uint8Array,
    expectedSize: number,
  ) {
    this.output = new Uint8Array(Math.max(expectedSize, 1024));
  }

  private bits(count: number): number {
    let value = this.bitBuffer;
    while (this.bitCount < count) {
      if (this.position >= this.input.length) throw new ImportFileError('corrupt');
      value |= (this.input[this.position] ?? 0) << this.bitCount;
      this.position += 1;
      this.bitCount += 8;
    }
    this.bitBuffer = value >>> count;
    this.bitCount -= count;
    return value & ((1 << count) - 1);
  }

  private push(byte: number) {
    if (this.length === this.output.length) {
      const grown = new Uint8Array(this.output.length * 2);
      grown.set(this.output);
      this.output = grown;
    }
    this.output[this.length] = byte;
    this.length += 1;
  }

  private decode(h: Huffman): number {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= MAX_BITS; len += 1) {
      code |= this.bits(1);
      const count = h.counts[len] ?? 0;
      if (code - count < first) return h.symbols[index + (code - first)] ?? 0;
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new ImportFileError('corrupt');
  }

  private stored() {
    this.bitBuffer = 0;
    this.bitCount = 0;
    if (this.position + 4 > this.input.length) throw new ImportFileError('corrupt');
    const len = (this.input[this.position] ?? 0) | ((this.input[this.position + 1] ?? 0) << 8);
    const nlen = (this.input[this.position + 2] ?? 0) | ((this.input[this.position + 3] ?? 0) << 8);
    if (len !== (~nlen & 0xffff)) throw new ImportFileError('corrupt');
    this.position += 4;
    if (this.position + len > this.input.length) throw new ImportFileError('corrupt');
    for (let i = 0; i < len; i += 1) this.push(this.input[this.position + i] ?? 0);
    this.position += len;
  }

  private codes(literals: Huffman, distances: Huffman) {
    for (;;) {
      const symbol = this.decode(literals);
      if (symbol < 256) this.push(symbol);
      else if (symbol === 256) return;
      else {
        const lengthIndex = symbol - 257;
        if (lengthIndex >= LENGTH_BASE.length) throw new ImportFileError('corrupt');
        const len = (LENGTH_BASE[lengthIndex] ?? 0) + this.bits(LENGTH_EXTRA[lengthIndex] ?? 0);
        const distIndex = this.decode(distances);
        if (distIndex >= DIST_BASE.length) throw new ImportFileError('corrupt');
        const dist = (DIST_BASE[distIndex] ?? 0) + this.bits(DIST_EXTRA[distIndex] ?? 0);
        if (dist > this.length) throw new ImportFileError('corrupt');
        for (let i = 0; i < len; i += 1) this.push(this.output[this.length - dist] ?? 0);
      }
    }
  }

  private dynamic() {
    const literalCount = this.bits(5) + 257;
    const distanceCount = this.bits(5) + 1;
    const codeLengthCount = this.bits(4) + 4;
    const codeLengths = new Uint8Array(19);
    for (let i = 0; i < codeLengthCount; i += 1) codeLengths[CODE_LENGTH_ORDER[i] ?? 0] = this.bits(3);
    const lengthCode = huffman(codeLengths);
    const lengths = new Uint8Array(literalCount + distanceCount);
    for (let i = 0; i < lengths.length; ) {
      const symbol = this.decode(lengthCode);
      if (symbol < 16) {
        lengths[i] = symbol;
        i += 1;
        continue;
      }
      let repeat: number;
      let value = 0;
      if (symbol === 16) {
        if (i === 0) throw new ImportFileError('corrupt');
        value = lengths[i - 1] ?? 0;
        repeat = 3 + this.bits(2);
      } else if (symbol === 17) repeat = 3 + this.bits(3);
      else repeat = 11 + this.bits(7);
      if (i + repeat > lengths.length) throw new ImportFileError('corrupt');
      lengths.fill(value, i, i + repeat);
      i += repeat;
    }
    this.codes(huffman(lengths.subarray(0, literalCount)), huffman(lengths.subarray(literalCount)));
  }

  run(): Uint8Array {
    let last = 0;
    while (last === 0) {
      last = this.bits(1);
      const type = this.bits(2);
      if (type === 0) this.stored();
      else if (type === 1) this.codes(FIXED.literals, FIXED.distances);
      else if (type === 2) this.dynamic();
      else throw new ImportFileError('corrupt');
    }
    return this.output.slice(0, this.length);
  }
}

/** Raw deflate (no zlib header), as stored in ZIP entries with method 8. */
export const inflateRaw = (data: Uint8Array, expectedSize = 0): Uint8Array => new Inflater(data, expectedSize).run();

export interface ZipArchive {
  readonly names: readonly string[];
  /** The uncompressed entry, or null when the archive has no such entry. */
  read(name: string): Uint8Array | null;
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

export const readZip = (data: Uint8Array): ZipArchive => {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let eocd = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 22 - 0xffff); i -= 1) {
    if (view.getUint32(i, true) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ImportFileError('not_zip');
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const entries = new Map<string, { method: number; compressedSize: number; size: number; localOffset: number }>();
  for (let n = 0; n < count; n += 1) {
    if (offset + 46 > data.length || view.getUint32(offset, true) !== CENTRAL) throw new ImportFileError('corrupt');
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const size = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(data.subarray(offset + 46, offset + 46 + nameLength));
    entries.set(name, { method, compressedSize, size, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return {
    names: [...entries.keys()],
    read: (name) => {
      const entry = entries.get(name);
      if (!entry) return null;
      const at = entry.localOffset;
      if (at + 30 > data.length || view.getUint32(at, true) !== LOCAL) throw new ImportFileError('corrupt');
      const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
      const raw = data.subarray(start, start + entry.compressedSize);
      if (raw.length !== entry.compressedSize) throw new ImportFileError('corrupt');
      if (entry.method === 0) return raw.slice();
      if (entry.method === 8) return inflateRaw(raw, entry.size);
      throw new ImportFileError('unsupported_compression');
    },
  };
};
