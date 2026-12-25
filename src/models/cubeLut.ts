// Standard Adobe / DaVinci Resolve .cube 1D/3D LUT parser + live preview approximation.
import type { ClipColor } from './assets';

export interface ParsedCubeLut {
  title: string;
  size: number;
  kind: '3d' | '1d';
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  entriesCount: number;
  /** Deterministic ClipColor approximation for instant CSS/Metal preview */
  previewColor: ClipColor;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function parseCubeLut(text: string, fallbackName = 'Custom LUT'): ParsedCubeLut {
  const lines = text.split(/\r?\n/);
  let title = fallbackName.replace(/\.cube$/i, '');
  let size3d = 0;
  let size1d = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const entries: Array<[number, number, number]> = [];

  for (const raw of lines) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    if (/^TITLE\s+/i.test(line)) {
      title = line.replace(/^TITLE\s+/i, '').replace(/^["']|["']$/g, '').trim() || title;
      continue;
    }
    if (/^LUT_3D_SIZE\s+/i.test(line)) {
      size3d = Number(line.split(/\s+/)[1]);
      continue;
    }
    if (/^LUT_1D_SIZE\s+/i.test(line)) {
      size1d = Number(line.split(/\s+/)[1]);
      continue;
    }
    if (/^DOMAIN_MIN\s+/i.test(line)) {
      const nums = line.split(/\s+/).slice(1, 4).map(Number);
      if (nums.length === 3 && nums.every(Number.isFinite)) domainMin = [nums[0], nums[1], nums[2]];
      continue;
    }
    if (/^DOMAIN_MAX\s+/i.test(line)) {
      const nums = line.split(/\s+/).slice(1, 4).map(Number);
      if (nums.length === 3 && nums.every(Number.isFinite)) domainMax = [nums[0], nums[1], nums[2]];
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length === 3) {
      const r = Number(parts[0]);
      const g = Number(parts[1]);
      const b = Number(parts[2]);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        entries.push([r, g, b]);
      }
    }
  }

  const kind: '3d' | '1d' = size3d > 0 ? '3d' : size1d > 0 ? '1d' : '3d';
  const size = kind === '3d' ? size3d : size1d;
  if (!Number.isInteger(size) || size < 2 || size > 65) {
    throw new Error('Invalid .cube LUT: missing or unsupported LUT_3D_SIZE / LUT_1D_SIZE (2–65).');
  }
  const expected = kind === '3d' ? size * size * size : size;
  if (entries.length < expected) {
    throw new Error(`Invalid .cube LUT: expected ${expected} RGB entries, found ${entries.length}.`);
  }

  // Sample neutral gray ramp (0.25, 0.5, 0.75) + saturated primaries using exact
  // per-channel 1D linear or 3D trilinear interpolation (with domain normalization)
  // so identity LUTs of any size (1D, 2×2×2, 32³, 33³, 64³) produce zero bias.
  const normDomain = (v: number, ch: 0 | 1 | 2) => {
    const span = domainMax[ch] - domainMin[ch];
    return span > 1e-6 ? clamp((v - domainMin[ch]) / span, 0, 1) : clamp(v, 0, 1);
  };
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const sample3d = (ri: number, gi: number, bi: number): [number, number, number] => {
    const nr = normDomain(ri, 0);
    const ng = normDomain(gi, 1);
    const nb = normDomain(bi, 2);
    if (kind === '1d') {
      const sampleCh = (u: number, ch: 0 | 1 | 2) => {
        const pos = u * (size - 1);
        const i0 = clamp(Math.floor(pos), 0, size - 1);
        const i1 = clamp(Math.ceil(pos), 0, size - 1);
        const f = pos - i0;
        return lerp(entries[i0]?.[ch] ?? u, entries[i1]?.[ch] ?? u, f);
      };
      return [sampleCh(nr, 0), sampleCh(ng, 1), sampleCh(nb, 2)];
    }
    const rx = nr * (size - 1);
    const gx = ng * (size - 1);
    const bx = nb * (size - 1);
    const r0 = clamp(Math.floor(rx), 0, size - 1), r1 = clamp(Math.ceil(rx), 0, size - 1), rf = rx - r0;
    const g0 = clamp(Math.floor(gx), 0, size - 1), g1 = clamp(Math.ceil(gx), 0, size - 1), gf = gx - g0;
    const b0 = clamp(Math.floor(bx), 0, size - 1), b1 = clamp(Math.ceil(bx), 0, size - 1), bf = bx - b0;
    const at = (r: number, g: number, b: number) => entries[r + g * size + b * size * size] ?? [nr, ng, nb];
    const c000 = at(r0, g0, b0), c100 = at(r1, g0, b0);
    const c010 = at(r0, g1, b0), c110 = at(r1, g1, b0);
    const c001 = at(r0, g0, b1), c101 = at(r1, g0, b1);
    const c011 = at(r0, g1, b1), c111 = at(r1, g1, b1);
    const out: [number, number, number] = [0, 0, 0];
    for (let ch = 0; ch < 3; ch++) {
      const c00 = lerp(c000[ch], c100[ch], rf);
      const c10 = lerp(c010[ch], c110[ch], rf);
      const c01 = lerp(c001[ch], c101[ch], rf);
      const c11 = lerp(c011[ch], c111[ch], rf);
      const c0 = lerp(c00, c10, gf);
      const c1 = lerp(c01, c11, gf);
      out[ch] = lerp(c0, c1, bf);
    }
    return out;
  };

  const low = sample3d(0.25, 0.25, 0.25);
  const mid = sample3d(0.5, 0.5, 0.5);
  const high = sample3d(0.75, 0.75, 0.75);
  const luma = ([r, g, b]: [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  const round0 = (n: number) => Math.round(n) || 0;
  const midLuma = luma(mid);
  const exposure = round0(clamp((midLuma - 0.5) * 140, -100, 100));
  const spread = luma(high) - luma(low);
  const contrast = round0(clamp((spread - 0.5) * 160, -100, 100));
  const temperature = round0(clamp((mid[0] - mid[2]) * 180, -100, 100));
  const tint = round0(clamp(((mid[0] + mid[2]) / 2 - mid[1]) * 180, -100, 100));

  // Estimate saturation from pure red & blue corners
  const redOut = sample3d(0.85, 0.2, 0.2);
  const redChroma = Math.max(...redOut) - Math.min(...redOut);
  const saturation = round0(clamp((redChroma - 0.65) * 140, -100, 100));

  return {
    title,
    size,
    kind,
    domainMin,
    domainMax,
    entriesCount: entries.length,
    previewColor: {
      exposure,
      contrast,
      saturation,
      temperature,
      tint,
      lutName: title,
      lutIntensity: 100,
    },
  };
}

export const BUILTIN_FILM_LUTS: Array<{ id: string; name: string; swatch: string; color: ClipColor }> = [
  {
    id: 'lut-kodak-2383',
    name: 'Kodak 2383 Print',
    swatch: 'linear-gradient(135deg, #92400e, #fbbf24)',
    color: { exposure: 4, contrast: 22, saturation: 10, temperature: 18, tint: -6, vignette: 20, grain: 14, lutName: 'Kodak 2383 Print', lutIntensity: 100 },
  },
  {
    id: 'lut-teal-orange',
    name: 'Teal & Orange',
    swatch: 'linear-gradient(135deg, #0d9488, #ea580c)',
    color: { exposure: 0, contrast: 24, saturation: 18, temperature: 12, tint: -14, vignette: 24, lutName: 'Teal & Orange', lutIntensity: 100 },
  },
  {
    id: 'lut-fuji-eterna',
    name: 'Fuji Eterna Soft',
    swatch: 'linear-gradient(135deg, #334155, #a7f3d0)',
    color: { exposure: 6, contrast: -8, saturation: -14, temperature: -8, tint: -10, grain: 10, lutName: 'Fuji Eterna Soft', lutIntensity: 100 },
  },
  {
    id: 'lut-bleach-bypass',
    name: 'Bleach Bypass',
    swatch: 'linear-gradient(135deg, #18181b, #94a3b8)',
    color: { exposure: -4, contrast: 38, saturation: -48, temperature: -10, sharpen: 18, grain: 22, vignette: 32, lutName: 'Bleach Bypass', lutIntensity: 100 },
  },
];
