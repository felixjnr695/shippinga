/**
 * Minimal QR Code generator (byte mode, ECC level M, versions 1-10).
 * Used for embedding tracking URLs in PDFs/documents without external deps.
 * Based on the public QR specification logic; supports the URL lengths used by GTN.
 */

type Matrix = boolean[][];

const ECC_LEVEL_M = 0; // level index for tables below

// EC codewords per block for version 1-10, level M
const EC_CODEWORDS_PER_BLOCK_M = [0, 10, 16, 26, 36, 44, 58, 64, 72, 80, 88];
// data codewords for version 1-10, level M
const DATA_CODEWORDS_M = [0, 16, 28, 44, 64, 86, 108, 124, 154, 182, 216];
// number of RS blocks (group1 count) for version 1-10, level M (single group)
const RS_BLOCKS_M = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

const ALIGNMENT_POSITIONS: number[][] = [
  [],
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

function makeMatrix(size: number, fill = false): Matrix {
  return Array.from({ length: size }, () => Array<boolean>(size).fill(fill));
}

function clone(m: Matrix): Matrix {
  return m.map((r) => r.slice());
}

function setModule(m: Matrix, row: number, col: number, val: boolean, reserved?: boolean[][]) {
  if (row < 0 || col < 0 || row >= m.length || col >= m.length) return;
  m[row][col] = val;
  if (reserved) reserved[row][col] = true;
}

function placeFinder(m: Matrix, reserved: boolean[][], row: number, col: number) {
  for (let r = -1; r <= 7; r++) {
    for (let c = -1; c <= 7; c++) {
      const rr = row + r;
      const cc = col + c;
      if (rr < 0 || cc < 0 || rr >= m.length || cc >= m.length) continue;
      let val = false;
      const inOuter = r === -1 || r === 7 || c === -1 || c === 7;
      const inBorder = r === 0 || r === 6 || c === 0 || c === 6;
      const inInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      if (!inOuter && (inBorder || inInner)) val = true;
      setModule(m, rr, cc, val, reserved);
    }
  }
}

function placeAlignment(m: Matrix, reserved: boolean[][], centerRow: number, centerCol: number) {
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const val = Math.max(Math.abs(r), Math.abs(c)) !== 1;
      setModule(m, centerRow + r, centerCol + c, val, reserved);
    }
  }
}

function placeTiming(m: Matrix, reserved: boolean[][]) {
  const size = m.length;
  for (let i = 8; i < size - 8; i++) {
    const val = i % 2 === 0;
    if (!reserved[6][i]) setModule(m, 6, i, val, reserved);
    if (!reserved[i][6]) setModule(m, i, 6, val, reserved);
  }
}

const GF256_EXP = new Uint8Array(512);
const GF256_LOG = new Uint8Array(256);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF256_EXP[i] = x;
    GF256_LOG[x] = i;
    x <<= 1;
    if (x & 256) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF256_EXP[i] = GF256_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF256_EXP[GF256_LOG[a] + GF256_LOG[b]];
}

function polyMul(p: number[], q: number[]): number[] {
  const out = Array<number>(p.length + q.length - 1).fill(0);
  for (let i = 0; i < p.length; i++) {
    for (let j = 0; j < q.length; j++) out[i + j] ^= gfMul(p[i], q[j]);
  }
  return out;
}

function rsGeneratorPoly(ecCount: number): number[] {
  let g = [1];
  for (let i = 0; i < ecCount; i++) g = polyMul(g, [1, GF256_EXP[i]]);
  return g;
}

function rsCompute(data: number[], ecCount: number): number[] {
  const gen = rsGeneratorPoly(ecCount);
  const msg = data.concat(Array<number>(ecCount).fill(0));
  for (let i = 0; i < data.length; i++) {
    const coef = msg[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) msg[i + j] ^= gfMul(gen[j], coef);
    }
  }
  return msg.slice(data.length);
}

function encodeData(text: string, version: number): number[] {
  const bytes = Array.from(Buffer.from(text, 'utf8'));
  const totalData = DATA_CODEWORDS_M[version];
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4); // byte mode
  const countLen = version >= 10 ? 16 : 8;
  pushBits(bytes.length, countLen);
  for (const b of bytes) pushBits(b, 8);
  // terminator
  const cap = totalData * 8;
  const term = Math.min(4, cap - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);
  const pad = [0xec, 0x11];
  let pi = 0;
  while (bits.length < cap) {
    pushBits(pad[pi % 2], 8);
    pi++;
  }
  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    out.push(v);
  }
  return out.slice(0, totalData);
}

function interleave(version: number, data: number[]): number[] {
  const totalData = DATA_CODEWORDS_M[version];
  const ecPerBlock = EC_CODEWORDS_PER_BLOCK_M[version];
  const blocks = RS_BLOCKS_M[version];
  const shortBlock = Math.floor(totalData / blocks);
  const longCount = totalData % blocks;
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let offset = 0;
  for (let i = 0; i < blocks; i++) {
    const len = shortBlock + (i < blocks - longCount ? 0 : 1);
    const chunk = data.slice(offset, offset + len);
    dataBlocks.push(chunk);
    ecBlocks.push(rsCompute(chunk, ecPerBlock));
    offset += len;
  }
  const out: number[] = [];
  const maxData = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxData; i++) for (const b of dataBlocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < ecPerBlock; i++) for (const b of ecBlocks) out.push(b[i]);
  return out;
}

function placeData(m: Matrix, reserved: boolean[][], data: number[]) {
  const size = m.length;
  let dir = -1;
  let row = size - 1;
  let col = size - 1;
  let bitIndex = 0;
  const totalBits = data.length * 8;
  const getBit = (i: number) => ((data[Math.floor(i / 8)] >> (7 - (i % 8))) & 1) === 1;

  while (col > 0) {
    if (col === 6) col--; // skip timing column
    for (let i = 0; i < size; i++) {
      const r = dir === -1 ? row - i : i;
      for (let c = 0; c < 2; c++) {
        const cc = col - c;
        if (cc < 0 || r < 0 || r >= size) continue;
        if (reserved[r][cc]) continue;
        let val = false;
        if (bitIndex < totalBits) {
          val = getBit(bitIndex);
          bitIndex++;
        }
        m[r][cc] = val;
      }
    }
    col -= 2;
    dir = -dir;
  }
}

function maskBit(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0: return (row + col) % 2 === 0;
    case 1: return row % 2 === 0;
    case 2: return col % 3 === 0;
    case 3: return (row + col) % 3 === 0;
    case 4: return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5: return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6: return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7: return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
    default: return false;
  }
}

function applyMask(m: Matrix, reserved: boolean[][], mask: number): Matrix {
  const out = clone(m);
  for (let r = 0; r < out.length; r++) {
    for (let c = 0; c < out.length; c++) {
      if (!reserved[r][c] && maskBit(mask, r, c)) out[r][c] = !out[r][c];
    }
  }
  return out;
}

const FORMAT_BITS: number[] = (() => {
  // precomputed for ECC M (00) and mask 0-7? We'll compute.
  return [];
})();

function bchDigit(data: number): number {
  let digit = 0;
  while (data !== 0) { digit++; data >>>= 1; }
  return digit;
}

function bchEncode(data: number, poly: number): number {
  const msb = bchDigit(poly);
  data <<= msb - 1;
  while (bchDigit(data) >= msb) {
    data ^= poly << (bchDigit(data) - msb);
  }
  return data;
}

function formatInfo(mask: number): number {
  const eccLevel = 0b00; // M
  const data = (eccLevel << 3) | mask;
  let bits = (data << 10) | bchEncode(data, 0x537);
  bits ^= 0x5412;
  return bits;
}

function versionInfo(version: number): number {
  if (version < 7) return 0;
  let bits = (version << 12) | bchEncode(version, 0x1f25);
  return bits;
}

function placeFormat(m: Matrix, reserved: boolean[][], mask: number) {
  const bits = formatInfo(mask);
  const size = m.length;
  const get = (i: number) => ((bits >> i) & 1) === 1;
  // around top-left finder
  const coords1: Array<[number, number]> = [
    [8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8],
  ];
  for (let i = 0; i < 15; i++) {
    const [r,c] = coords1[i];
    setModule(m, r, c, get(14 - i), reserved);
  }
  // other two copies
  const coords2: Array<[number, number]> = [
    [size-1,8],[size-2,8],[size-3,8],[size-4,8],[size-5,8],[size-6,8],[size-7,8],[8,size-8],[8,size-7],[8,size-6],[8,size-5],[8,size-4],[8,size-3],[8,size-2],[8,size-1],
  ];
  for (let i = 0; i < 15; i++) {
    const [r,c] = coords2[i];
    setModule(m, r, c, get(14 - i), reserved);
  }
}

function placeVersion(m: Matrix, reserved: boolean[][], version: number) {
  if (version < 7) return;
  const bits = versionInfo(version);
  const size = m.length;
  for (let i = 0; i < 18; i++) {
    const bit = ((bits >> i) & 1) === 1;
    const r = Math.floor(i / 3);
    const c = (i % 3) + size - 11;
    setModule(m, r, c, bit, reserved);
    setModule(m, c, r, bit, reserved);
  }
}

function penaltyScore(m: Matrix): number {
  const size = m.length;
  let score = 0;
  // rule 1: runs
  for (let r = 0; r < size; r++) {
    let run = 1;
    for (let c = 1; c < size; c++) {
      if (m[r][c] === m[r][c-1]) { run++; if (run === 5) score += 3; else if (run > 5) score++; }
      else run = 1;
    }
  }
  for (let c = 0; c < size; c++) {
    let run = 1;
    for (let r = 1; r < size; r++) {
      if (m[r][c] === m[r-1][c]) { run++; if (run === 5) score += 3; else if (run > 5) score++; }
      else run = 1;
    }
  }
  // rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = m[r][c];
      if (v === m[r][c+1] && v === m[r+1][c] && v === m[r+1][c+1]) score += 3;
    }
  }
  // rule 3: finder-like patterns
  const pat1 = [true,false,true,true,true,false,true,false,false,false,false];
  const pat2 = [false,false,false,false,true,false,true,true,true,false,true];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c <= size - 11; c++) {
      let ok1 = true, ok2 = true;
      for (let k = 0; k < 11; k++) { if (m[r][c+k] !== pat1[k]) ok1=false; if (m[r][c+k] !== pat2[k]) ok2=false; }
      if (ok1 || ok2) score += 40;
    }
  }
  for (let c = 0; c < size; c++) {
    for (let r = 0; r <= size - 11; r++) {
      let ok1 = true, ok2 = true;
      for (let k = 0; k < 11; k++) { if (m[r+k][c] !== pat1[k]) ok1=false; if (m[r+k][c] !== pat2[k]) ok2=false; }
      if (ok1 || ok2) score += 40;
    }
  }
  // rule 4: dark ratio
  let dark = 0;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (m[r][c]) dark++;
  const total = size * size;
  const pct = (dark * 100) / total;
  const prev5 = Math.floor(pct / 5) * 5;
  const next5 = prev5 + 5;
  score += Math.min(Math.abs(prev5 - 50) / 5, Math.abs(next5 - 50) / 5) * 10;
  return score;
}

function buildBase(version: number): { m: Matrix; reserved: boolean[][] } {
  const size = version * 4 + 17;
  const m = makeMatrix(size, false);
  const reserved = makeMatrix(size, false);
  placeFinder(m, reserved, 0, 0);
  placeFinder(m, reserved, 0, size - 7);
  placeFinder(m, reserved, size - 7, 0);
  // separators already included in finder
  // alignment
  const pos = ALIGNMENT_POSITIONS[version];
  for (const r of pos) {
    for (const c of pos) {
      // skip if overlaps finder
      if ((r <= 8 && c <= 8) || (r <= 8 && c >= size - 8) || (r >= size - 8 && c <= 8)) continue;
      placeAlignment(m, reserved, r, c);
    }
  }
  placeTiming(m, reserved);
  // dark module
  setModule(m, size - 8, 8, true, reserved);
  // reserve format areas
  for (let i = 0; i < 9; i++) {
    if (i !== 6) { if (!reserved[8][i]) reserved[8][i] = true; if (!reserved[i][8]) reserved[i][8] = true; }
  }
  for (let i = 0; i < 8; i++) { reserved[8][size - 1 - i] = true; reserved[size - 1 - i][8] = true; }
  // reserve version areas
  if (version >= 7) {
    for (let r = 0; r < 6; r++) for (let c = 0; c < 3; c++) { reserved[r][size - 11 + c] = true; reserved[size - 11 + c][r] = true; }
  }
  return { m, reserved };
}

function pickVersion(text: string): number {
  const bytes = Buffer.from(text, 'utf8').length;
  for (let v = 1; v <= 10; v++) {
    const cap = DATA_CODEWORDS_M[v];
    // overhead: mode(4) + count(8 or 16) + data + terminator up to 4
    const countBits = v >= 10 ? 16 : 8;
    const needed = Math.ceil((4 + countBits + bytes * 8) / 8);
    if (needed <= cap) return v;
  }
  throw new Error('Text too long for QR version 10');
}

export function makeQrMatrix(text: string): boolean[][] {
  const version = pickVersion(text);
  const data = interleave(version, encodeData(text, version));
  const { m: base, reserved } = buildBase(version);
  const placed = clone(base);
  const placedReserved = clone(reserved).map((row) => row.slice());
  placeData(placed, placedReserved, data);

  let best: Matrix | null = null;
  let bestScore = Infinity;
  let bestMask = 0;
  for (let mask = 0; mask < 8; mask++) {
    const masked = applyMask(placed, placedReserved, mask);
    const res2 = clone(placedReserved).map((r) => r.slice());
    placeFormat(masked, res2, mask);
    placeVersion(masked, res2, version);
    const score = penaltyScore(masked);
    if (score < bestScore) { bestScore = score; best = masked; bestMask = mask; }
  }
  // best should be set
  if (!best) throw new Error('QR generation failed');
  // ensure format/version placed on best (they are)
  void bestMask;
  return best;
}

export function renderQrToPdf(doc: PDFKit.PDFDocument, text: string, x: number, y: number, size: number): void {
  const matrix = makeQrMatrix(text);
  const count = matrix.length;
  const cell = size / count;
  // quiet zone
  doc.save();
  doc.rect(x, y, size, size).fill('#FFFFFF');
  doc.fillColor('#0B1B2B');
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (matrix[r][c]) {
        doc.rect(x + c * cell, y + r * cell, cell + 0.2, cell + 0.2).fill();
      }
    }
  }
  doc.restore();
}
