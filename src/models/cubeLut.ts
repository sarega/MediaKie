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

  // Sample neutral gray ramp (0.25, 0.5, 0.75) + saturated primaries to estimate ClipColor for instant preview
  const sample3d = (ri: number, gi: number, bi: number): [number, number, number] => {
    if (kind === '1d') {
      const idx = clamp(Math.round(((ri + gi + bi) / 3) * (size - 1)), 0, size - 1);
      return entries[idx];
    }
    const r = clamp(Math.round(ri * (size - 1)), 0, size - 1);
    const g = clamp(Math.round(gi * (size - 1)), 0, size - 1);
    const b = clamp(Math.round(bi * (size - 1)), 0, size - 1);
    // Standard .cube order: red varies fastest, then green, then blue
    return entries[r + g * size + b * size * size] ?? [ri, gi, bi];
  };

  const low = sample3d(0.25, 0.25, 0.25);
  const mid = sample3d(0.5, 0.5, 0.5);
  const high = sample3d(0.75, 0.75, 0.75);
  const luma = ([r, g, b]: [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  const midLuma = luma(mid);
  const exposure = Math.round(clamp((midLuma - 0.5) * 140, -100, 100));
  const spread = luma(high) - luma(low);
  const contrast = Math.round(clamp((spread - 0.5) * 160, -100, 100));
  const temperature = Math.round(clamp((mid[0] - mid[2]) * 180, -100, 100));
  const tint = Math.round(clamp(((mid[0] + mid[2]) / 2 - mid[1]) * 180, -100, 100));

  // Estimate saturation from pure red & blue corners
  const redOut = sample3d(0.85, 0.2, 0.2);
  const redChroma = Math.max(...redOut) - Math.min(...redOut);
  const saturation = Math.round(clamp((redChroma - 0.65) * 140, -100, 100));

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
