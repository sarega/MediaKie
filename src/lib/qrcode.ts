// Zero-dependency ISO/IEC 18004 QR Code (Byte Mode, ECC Level M, Versions 1-10) SVG generator.
// Supports URLs up to 213 UTF-8 bytes with standard Reed-Solomon error correction and mask selection.

// Version 1..10 table for ECC Level M: [totalCodewords, ecCodewordsPerBlock, numBlocks, alignCenters]
const VERSION_M: ReadonlyArray<[number, number, number, number[]]> = [
  [0, 0, 0, []],
  [26, 10, 1, []], // v1: 16 data bytes
  [44, 16, 1, [6, 18]], // v2: 28 data bytes
  [70, 26, 1, [6, 22]], // v3: 44 data bytes
  [100, 18, 2, [6, 26]], // v4: 64 data bytes
  [134, 24, 2, [6, 30]], // v5: 86 data bytes
  [172, 16, 4, [6, 34]], // v6: 108 data bytes
  [196, 18, 4, [6, 22, 38]], // v7: 124 data bytes
  [242, 22, 4, [6, 24, 42]], // v8: 154 data bytes (2 blocks of 38 + 2 of 39 handled below)
  [292, 22, 5, [6, 26, 46]], // v9: 182 data bytes
  [346, 26, 5, [6, 28, 50]], // v10: 216 data bytes
];

// GF(256) with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGenerator(ecLen);
  const rem = new Uint8Array(ecLen);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], factor);
  }
  return rem;
}

function formatBits(mask: number): number {
  // ECC Level M = 00 (2 bits), mask = 3 bits -> 5-bit data
  const data = (0b00 << 3) | (mask & 7);
  let rem = data << 10;
  for (let i = 4; i >= 0; i--) {
    if (rem & (1 << (i + 10))) rem ^= 0x537 << i;
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function versionBits(version: number): number {
  let rem = version << 12;
  for (let i = 5; i >= 0; i--) {
    if (rem & (1 << (i + 12))) rem ^= 0x1f25 << i;
  }
  return (version << 12) | rem;
}

export interface QrMatrix {
  version: number;
  size: number;
  modules: boolean[][];
  svgPath: string;
}

export function generateQrCode(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  // Pick smallest version 1..10 where Byte mode fits (4-bit mode + 8/16-bit len + bytes + 4-bit terminator)
  let version = 0;
  for (let v = 1; v < VERSION_M.length; v++) {
    const [total, ecPerBlock, blocks] = VERSION_M[v];
    const dataCap = total - ecPerBlock * blocks;
    const headerBits = 4 + (v >= 10 ? 16 : 8);
    if (Math.ceil((headerBits + bytes.length * 8) / 8) <= dataCap) {
      version = v;
      break;
    }
  }
  if (!version) throw new Error('QR payload exceeds supported length');

  const [totalCw, ecPerBlock, numBlocks, alignCenters] = VERSION_M[version];
  const totalDataCw = totalCw - ecPerBlock * numBlocks;

  // Build bit stream: Byte mode (0100), char count, data bytes, terminator, pad bytes
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, version >= 10 ? 16 : 8);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = totalDataCw * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const dataCw: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    dataCw.push(byte);
  }
  const pads = [0xec, 0x11];
  for (let i = 0; dataCw.length < totalDataCw; i++) dataCw.push(pads[i & 1]);

  // Split into blocks and interleave data + EC codewords
  const shortLen = Math.floor(totalDataCw / numBlocks);
  const numLong = totalDataCw % numBlocks;
  const numShort = numBlocks - numLong;
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let b = 0; b < numBlocks; b++) {
    const len = shortLen + (b >= numShort ? 1 : 0);
    const slice = new Uint8Array(dataCw.slice(offset, offset + len));
    offset += len;
    dataBlocks.push(slice);
    ecBlocks.push(rsRemainder(slice, ecPerBlock));
  }
  const codewords: number[] = [];
  for (let i = 0; i < shortLen + (numLong > 0 ? 1 : 0); i++) {
    for (const blk of dataBlocks) if (i < blk.length) codewords.push(blk[i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const blk of ecBlocks) codewords.push(blk[i]);
  }

  // Initialize matrix + function module mask
  const size = version * 4 + 17;
  const mod: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    mod[r][c] = dark;
    isFunc[r][c] = true;
  };

  // Finder patterns + separators
  const drawFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr, c = c0 + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        setFunc(r, c, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const r0 of alignCenters) {
    for (const c0 of alignCenters) {
      if ((r0 === 6 && c0 === 6) || (r0 === 6 && c0 === size - 7) || (r0 === size - 7 && c0 === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFunc(r0 + dr, c0 + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Reserve format info & dark module
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      isFunc[8][i] = true;
      isFunc[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunc[8][size - 1 - i] = true;
    isFunc[size - 1 - i][8] = true;
  }
  setFunc(size - 8, 8, true);

  // Version info for v7+
  if (version >= 7) {
    const vb = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((vb >>> i) & 1) !== 0;
      const a = Math.floor(i / 3), b = (i % 3) + size - 11;
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  // Place data bits in zigzag columns
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!isFunc[r][c]) {
          let dark = false;
          if (bitIdx < totalBits) {
            dark = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) !== 0;
            bitIdx++;
          }
          mod[r][c] = dark;
        }
      }
    }
  }

  // Apply mask 0..7 and pick lowest penalty
  const maskFn = (m: number, r: number, c: number): boolean => {
    switch (m) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  };

  const applyFormat = (grid: boolean[][], mask: number) => {
    const fb = formatBits(mask);
    for (let i = 0; i <= 5; i++) grid[8][i] = ((fb >>> (14 - i)) & 1) !== 0;
    grid[8][7] = ((fb >>> 8) & 1) !== 0;
    grid[8][8] = ((fb >>> 7) & 1) !== 0;
    grid[7][8] = ((fb >>> 6) & 1) !== 0;
    for (let i = 0; i <= 5; i++) grid[5 - i][8] = ((fb >>> (5 - i)) & 1) !== 0;
    for (let i = 0; i < 8; i++) grid[8][size - 1 - i] = ((fb >>> i) & 1) !== 0;
    for (let i = 0; i < 7; i++) grid[size - 1 - i][8] = ((fb >>> (14 - i)) & 1) !== 0;
  };

  const penalty = (grid: boolean[][]): number => {
    let score = 0;
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c < size; c++) {
        if (grid[r][c] === grid[r][c - 1]) run++;
        else { if (run >= 5) score += run - 2; run = 1; }
      }
      if (run >= 5) score += run - 2;
    }
    for (let c = 0; c < size; c++) {
      let run = 1;
      for (let r = 1; r < size; r++) {
        if (grid[r][c] === grid[r - 1][c]) run++;
        else { if (run >= 5) score += run - 2; run = 1; }
      }
      if (run >= 5) score += run - 2;
    }
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = grid[r][c];
        if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) score += 3;
      }
    }
    return score;
  };

  let bestGrid = mod;
  let bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    const candidate = mod.map((row, r) => row.map((v, c) => (isFunc[r][c] ? v : v !== maskFn(m, r, c))));
    applyFormat(candidate, m);
    const s = penalty(candidate);
    if (s < bestScore) {
      bestScore = s;
      bestGrid = candidate;
    }
  }

  // Compact SVG path with 4-module quiet zone
  const quiet = 4;
  const parts: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (bestGrid[r][c]) parts.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
    }
  }

  return { version, size: size + quiet * 2, modules: bestGrid, svgPath: parts.join('') };
}
