import type { ClipColor } from './assets';
import {
  clipBlurRange,
  clipColorBipolarRange,
  clipColorPositiveRange,
  clipHueRange,
  normalizeClipParameter,
} from './clipControls';

export interface ColorPresetDefinition {
  id: string;
  name: string;
  swatch: string;
  values: ClipColor;
}

export const COLOR_PRESETS: ColorPresetDefinition[] = [
  { id: 'natural', name: 'Natural', swatch: 'linear-gradient(135deg, #52525b, #a1a1aa)', values: {} },
  {
    id: 'cinematic',
    name: 'Cinematic',
    swatch: 'linear-gradient(135deg, #0f766e, #d97706)',
    values: { contrast: 18, saturation: 8, temperature: 14, tint: -8, vignette: 28, sharpen: 15, preset: 'cinematic' },
  },
  {
    id: 'warm-film',
    name: 'Warm Film',
    swatch: 'linear-gradient(135deg, #b45309, #fde68a)',
    values: { exposure: 6, contrast: 12, saturation: -8, temperature: 32, vignette: 25, grain: 22, preset: 'warm-film' },
  },
  {
    id: 'cool-moody',
    name: 'Cool Moody',
    swatch: 'linear-gradient(135deg, #1e3a8a, #64748b)',
    values: { exposure: -8, contrast: 22, saturation: -18, temperature: -30, tint: -6, vignette: 35, preset: 'cool-moody' },
  },
  {
    id: 'vibrant-mv',
    name: 'Vibrant MV',
    swatch: 'linear-gradient(135deg, #db2777, #7c3aed)',
    values: { exposure: 5, contrast: 16, saturation: 38, temperature: 8, sharpen: 20, preset: 'vibrant-mv' },
  },
  {
    id: 'noir',
    name: 'B&W Noir',
    swatch: 'linear-gradient(135deg, #18181b, #e4e4e7)',
    values: { contrast: 35, saturation: -100, vignette: 42, grain: 25, preset: 'noir' },
  },
  {
    id: 'dreamy',
    name: 'Dreamy Glow',
    swatch: 'linear-gradient(135deg, #f472b6, #fef3c7)',
    values: { exposure: 10, contrast: -12, saturation: 12, temperature: 16, blur: 1.5, vignette: 20, preset: 'dreamy' },
  },
  {
    id: 'cyberpunk',
    name: 'Cyber Neon',
    swatch: 'linear-gradient(135deg, #06b6d4, #e879f9)',
    values: { contrast: 26, saturation: 45, temperature: -22, tint: 28, vignette: 30, preset: 'cyberpunk' },
  },
];

export type NormalizedClipColor = {
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  tint: number;
  hue: number;
  vignette: number;
  blur: number;
  sharpen: number;
  grain: number;
};

export function normalizeClipColor(color?: ClipColor): NormalizedClipColor {
  return {
    exposure: normalizeClipParameter(color?.exposure ?? 0, clipColorBipolarRange),
    contrast: normalizeClipParameter(color?.contrast ?? 0, clipColorBipolarRange),
    saturation: normalizeClipParameter(color?.saturation ?? 0, clipColorBipolarRange),
    temperature: normalizeClipParameter(color?.temperature ?? 0, clipColorBipolarRange),
    tint: normalizeClipParameter(color?.tint ?? 0, clipColorBipolarRange),
    hue: normalizeClipParameter(color?.hue ?? 0, clipHueRange),
    vignette: normalizeClipParameter(color?.vignette ?? 0, clipColorPositiveRange),
    blur: normalizeClipParameter(color?.blur ?? 0, clipBlurRange),
    sharpen: normalizeClipParameter(color?.sharpen ?? 0, clipColorPositiveRange),
    grain: normalizeClipParameter(color?.grain ?? 0, clipColorPositiveRange),
  };
}

export function hasClipColor(color?: ClipColor): boolean {
  if (!color) return false;
  const n = normalizeClipColor(color);
  return Object.values(n).some((v) => v !== 0);
}

export function clipColorCssFilter(color?: ClipColor): string | undefined {
  if (!hasClipColor(color)) return undefined;
  const c = normalizeClipColor(color);
  const parts: string[] = [];
  if (c.exposure !== 0) parts.push(`brightness(${Math.max(0.25, 1 + c.exposure / 150).toFixed(3)})`);
  if (c.contrast !== 0) parts.push(`contrast(${Math.max(0.2, 1 + c.contrast / 100).toFixed(3)})`);
  if (c.saturation !== 0) parts.push(`saturate(${Math.max(0, 1 + c.saturation / 100).toFixed(3)})`);
  if (c.temperature > 0) parts.push(`sepia(${((c.temperature / 100) * 0.35).toFixed(3)})`);
  const rot = c.hue + c.tint * 0.25 + (c.temperature < 0 ? c.temperature * 0.18 : 0);
  if (Math.abs(rot) > 0.1) parts.push(`hue-rotate(${rot.toFixed(1)}deg)`);
  if (c.blur > 0) parts.push(`blur(${(c.blur * 0.8).toFixed(2)}px)`);
  return parts.length ? parts.join(' ') : undefined;
}

export function clipVignetteCss(color?: ClipColor): string | undefined {
  if (!color) return undefined;
  const vignette = normalizeClipParameter(color.vignette ?? 0, clipColorPositiveRange);
  if (vignette <= 0) return undefined;
  const alpha = ((vignette / 100) * 0.85).toFixed(3);
  return `radial-gradient(ellipse at center, transparent 42%, rgba(0, 0, 0, ${alpha}) 100%)`;
}

const clampUnit = (v: number) => Math.max(-1, Math.min(1, v));

export function clipColorFfmpegFilter(color?: ClipColor): string {
  if (!hasClipColor(color)) return '';
  const c = normalizeClipColor(color);
  const parts: string[] = [];

  if (c.exposure !== 0 || c.contrast !== 0 || c.saturation !== 0) {
    const brightness = ((c.exposure / 100) * 0.35).toFixed(4);
    const contrast = (1 + (c.contrast / 100) * 0.8).toFixed(4);
    const saturation = Math.max(0, 1 + c.saturation / 100).toFixed(4);
    parts.push(`eq=brightness=${brightness}:contrast=${contrast}:saturation=${saturation}`);
  }

  if (c.temperature !== 0 || c.tint !== 0) {
    const temp = (c.temperature / 100) * 0.35;
    const t = (c.tint / 100) * 0.3;
    const r = clampUnit(temp + t * 0.5).toFixed(4);
    const g = clampUnit(-t).toFixed(4);
    const b = clampUnit(-temp + t * 0.5).toFixed(4);
    parts.push(`colorbalance=rs=${r}:rm=${r}:rh=${r}:gs=${g}:gm=${g}:gh=${g}:bs=${b}:bm=${b}:bh=${b}`);
  }

  if (c.hue !== 0) {
    parts.push(`hue=h=${c.hue}`);
  }
  if (c.blur > 0) {
    parts.push(`gblur=sigma=${c.blur}`);
  }
  if (c.sharpen > 0) {
    parts.push(`unsharp=5:5:${((c.sharpen / 100) * 1.5).toFixed(3)}:5:5:0.0`);
  }
  if (c.grain > 0) {
    parts.push(`noise=alls=${Math.max(1, Math.round((c.grain / 100) * 28))}:allf=t+u`);
  }
  if (c.vignette > 0) {
    parts.push(`vignette=angle=${((c.vignette / 100) * 1.15).toFixed(4)}`);
  }

  return parts.length ? `,${parts.join(',')}` : '';
}

import type { SequenceAdjustmentLayer } from './assets';

export function activeAdjustmentsAt(adjustments: SequenceAdjustmentLayer[] | undefined, timeSec: number): SequenceAdjustmentLayer[] {
  if (!adjustments?.length) return [];
  return adjustments.filter((a) => timeSec >= a.offset - 1e-6 && timeSec < a.offset + a.duration - 1e-6);
}

/**
 * Merges a clip's own ClipColor with any active Adjustment Layers at the current time,
 * scaling each adjustment layer by its opacity (0..1) and lutIntensity (0..100).
 */
export function mergeClipColors(base: ClipColor | undefined, layers: SequenceAdjustmentLayer[]): ClipColor | undefined {
  if (!layers.length) return base;
  const acc = normalizeClipColor(base);
  for (const layer of layers) {
    const scale = Math.max(0, Math.min(1, layer.opacity ?? 1)) * Math.max(0, Math.min(1, (layer.color.lutIntensity ?? 100) / 100));
    if (scale <= 0) continue;
    const add = normalizeClipColor(layer.color);
    acc.exposure = normalizeClipParameter(acc.exposure + add.exposure * scale, clipColorBipolarRange);
    acc.contrast = normalizeClipParameter(acc.contrast + add.contrast * scale, clipColorBipolarRange);
    acc.saturation = normalizeClipParameter(acc.saturation + add.saturation * scale, clipColorBipolarRange);
    acc.temperature = normalizeClipParameter(acc.temperature + add.temperature * scale, clipColorBipolarRange);
    acc.tint = normalizeClipParameter(acc.tint + add.tint * scale, clipColorBipolarRange);
    acc.hue = normalizeClipParameter(acc.hue + add.hue * scale, clipHueRange);
    acc.vignette = normalizeClipParameter(acc.vignette + add.vignette * scale, clipColorPositiveRange);
    acc.blur = normalizeClipParameter(acc.blur + add.blur * scale, clipBlurRange);
    acc.sharpen = normalizeClipParameter(acc.sharpen + add.sharpen * scale, clipColorPositiveRange);
    acc.grain = normalizeClipParameter(acc.grain + add.grain * scale, clipColorPositiveRange);
  }
  return acc;
}
