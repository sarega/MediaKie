// P5: Adaptive Preview Resolution (Auto / Full / Half / Quarter) & Directional Prefetch.
// Applies strictly to Preview; Export always renders at the sequence's full target resolution.

export type PreviewQuality = 'auto' | 'full' | 'half' | 'quarter';
export type ConcretePreviewQuality = 'full' | 'half' | 'quarter';

export const PREVIEW_QUALITIES: readonly PreviewQuality[] = ['auto', 'full', 'half', 'quarter'] as const;

export function normalizePreviewQuality(value: unknown): PreviewQuality {
  return value === 'full' || value === 'half' || value === 'quarter' || value === 'auto' ? value : 'auto';
}

export function previewScaleForQuality(quality: ConcretePreviewQuality): number {
  return quality === 'quarter' ? 0.25 : quality === 'half' ? 0.5 : 1;
}

export function previewRenderDimensions(
  ratio: '16:9' | '9:16' | '1:1',
  quality: ConcretePreviewQuality,
  baseHeight = 720,
): { width: number; height: number } {
  const scale = previewScaleForQuality(quality);
  const baseW = ratio === '16:9' ? Math.round((baseHeight * 16) / 9) : baseHeight;
  const baseH = ratio === '9:16' ? Math.round((baseHeight * 16) / 9) : baseHeight;
  const even = (n: number) => Math.max(64, Math.round(n / 2) * 2);
  return { width: even(baseW * scale), height: even(baseH * scale) };
}

// Hysteresis controller prevents resolution oscillation when frame times hover
// near the deadline. Steps down quickly on sustained overload, steps back up
// conservatively once headroom is stable.
export class AdaptiveQualityController {
  private level: ConcretePreviewQuality = 'full';
  private window: number[] = [];
  private overCount = 0;
  private underCount = 0;
  private readonly downThresholdFrames = 12;
  private readonly upThresholdFrames = 48;

  get current(): ConcretePreviewQuality {
    return this.level;
  }

  reset(initial: ConcretePreviewQuality = 'full') {
    this.level = initial;
    this.window = [];
    this.overCount = 0;
    this.underCount = 0;
  }

  observe(frameTimeMs: number, fps: number, memoryPressure = false): ConcretePreviewQuality {
    const budgetMs = 1000 / Math.max(1, fps);
    this.window.push(Math.max(0, frameTimeMs));
    if (this.window.length > 8) this.window.shift();
    const avg = this.window.reduce((a, b) => a + b, 0) / this.window.length;

    if (memoryPressure || avg > budgetMs * 0.8) {
      this.overCount++;
      this.underCount = 0;
      if (this.overCount >= this.downThresholdFrames) {
        this.overCount = 0;
        if (this.level === 'full') this.level = 'half';
        else if (this.level === 'half') this.level = 'quarter';
      }
    } else if (avg < budgetMs * 0.35) {
      this.underCount++;
      this.overCount = 0;
      if (this.underCount >= this.upThresholdFrames) {
        this.underCount = 0;
        if (this.level === 'quarter') this.level = 'half';
        else if (this.level === 'half') this.level = 'full';
      }
    } else {
      this.overCount = Math.max(0, this.overCount - 1);
      this.underCount = Math.max(0, this.underCount - 1);
    }
    return this.level;
  }
}

export interface PrefetchRequest {
  start: number;
  end: number;
  priority: number;
}

// Plan directional prefetch windows around playhead while bounding memory and
// dropping stale requests outside the active viewport.
export function planDirectionalPrefetch(params: {
  playhead: number;
  direction: -1 | 0 | 1;
  duration: number;
  viewportStart: number;
  viewportEnd: number;
  windowSeconds?: number;
  maxWindows?: number;
}): PrefetchRequest[] {
  const { playhead, direction, duration, viewportStart, viewportEnd } = params;
  const step = Math.max(0.5, params.windowSeconds ?? 1);
  const maxWindows = Math.max(1, params.maxWindows ?? 6);
  if (duration <= 0) return [];
  const dir = direction === 0 ? 1 : direction;
  const out: PrefetchRequest[] = [];
  const baseBucket = Math.floor(Math.max(0, Math.min(duration, playhead)) / step);

  for (let i = 0; i < maxWindows; i++) {
    const bucket = baseBucket + dir * i;
    const start = bucket * step;
    const end = Math.min(duration, start + step);
    if (start < 0 || start >= duration || end <= start) continue;
    // Drop windows completely outside an expanded viewport margin.
    const margin = step * 2;
    if (end < viewportStart - margin || start > viewportEnd + margin) continue;
    out.push({ start, end, priority: maxWindows - i });
  }
  return out;
}
