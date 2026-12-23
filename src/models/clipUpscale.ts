// Non-destructive per-clip AI Upscale, Review, Approve/Replace, Rollback, and Export resolution checks.
import type {
  ClipUpscaleInfo,
  ProductionAsset,
  ProductionSequence,
  SequenceClip,
  SequenceResolution,
} from './assets';

export const SEQUENCE_RESOLUTIONS: readonly SequenceResolution[] = ['720p', '1080p', '1440p', '2160p'] as const;
export type UpscaleTargetResolution = '1080p' | '1440p' | '2160p';

export function resolutionHeight(res: SequenceResolution): number {
  if (res === '2160p') return 2160;
  if (res === '1440p') return 1440;
  if (res === '1080p') return 1080;
  return 720;
}

export function resolutionLabel(res: SequenceResolution): string {
  if (res === '2160p') return '4K';
  if (res === '1440p') return '2K';
  return res;
}

export function resolutionOptionLabel(res: SequenceResolution): string {
  if (res === '2160p') return '2160p (4K)';
  if (res === '1440p') return '1440p (2K)';
  return res;
}

export function upscaleApiParamFor(res: UpscaleTargetResolution): '1080P' | '2K' | '4K' {
  if (res === '2160p') return '4K';
  if (res === '1440p') return '2K';
  return '1080P';
}

export function clipSourceShortSide(asset?: ProductionAsset): number | null {
  const w = asset?.metadata?.width;
  const h = asset?.metadata?.height;
  if (w && h && Number.isFinite(w) && Number.isFinite(h)) return Math.min(w, h);
  if (h && Number.isFinite(h)) return h;
  return null;
}

export interface LowResClipEntry {
  clipId: string;
  assetId: string;
  assetName: string;
  kind: 'video' | 'image';
  track: 'V1' | 'overlay';
  sourceHeight: number;
  targetHeight: number;
  upscaleStatus?: ClipUpscaleInfo['status'];
}

// Find every visual clip on the timeline whose active asset is lower resolution
// than the target Export resolution (with a small 5% tolerance for cropped/anamorphic media).
export function findLowResolutionClips(
  sequence: ProductionSequence,
  assets: ProductionAsset[],
  targetRes: SequenceResolution = sequence.resolution,
): LowResClipEntry[] {
  const targetHeight = resolutionHeight(targetRes);
  const threshold = Math.round(targetHeight * 0.92);
  const byId = new Map(assets.map((a) => [a.id, a]));
  const low: LowResClipEntry[] = [];

  const check = (clip: SequenceClip, track: 'V1' | 'overlay') => {
    const asset = byId.get(clip.assetId);
    if (!asset || (asset.kind !== 'video' && asset.kind !== 'image')) return;
    const h = clipSourceShortSide(asset);
    if (h !== null && h < threshold) {
      low.push({
        clipId: clip.id,
        assetId: asset.id,
        assetName: asset.name,
        kind: asset.kind,
        track,
        sourceHeight: h,
        targetHeight,
        upscaleStatus: clip.upscale?.status,
      });
    }
  };

  for (const c of sequence.clips) check(c, 'V1');
  for (const ov of sequence.overlays ?? []) check(ov, 'overlay');
  return low;
}

function mapVisualClip(
  sequence: ProductionSequence,
  clipId: string,
  fn: <T extends SequenceClip>(c: T) => T,
): ProductionSequence {
  return {
    ...sequence,
    clips: sequence.clips.map((c) => (c.id === clipId ? fn(c) : c)),
    overlays: sequence.overlays?.map((ov) => (ov.id === clipId ? fn(ov) : ov)),
  };
}

// Attach a finished upscale result in 'pending' review state without replacing
// the active timeline asset yet, so the user can wipe-compare and approve.
export function stageClipUpscaleReview(
  sequence: ProductionSequence,
  clipId: string,
  upscaledAssetId: string,
  model: string,
  resolution: UpscaleTargetResolution,
): ProductionSequence {
  return mapVisualClip(sequence, clipId, (c) => ({
    ...c,
    upscale: {
      originalAssetId: c.upscale?.originalAssetId ?? c.assetId,
      upscaledAssetId,
      model,
      resolution,
      status: 'pending',
    },
  }));
}

// Approve & Replace: swaps clip.assetId to the upscaled asset while preserving
// every edit property (trim, fade, keyframes, color, volume, transition) and
// retaining originalAssetId for instant rollback.
export function approveClipUpscale(
  sequence: ProductionSequence,
  clipId: string,
  override?: { upscaledAssetId: string; model: string; resolution: UpscaleTargetResolution },
): ProductionSequence {
  return mapVisualClip(sequence, clipId, (c) => {
    const info = override
      ? {
          originalAssetId: c.upscale?.originalAssetId ?? c.assetId,
          upscaledAssetId: override.upscaledAssetId,
          model: override.model,
          resolution: override.resolution,
        }
      : c.upscale;
    if (!info) return c;
    return {
      ...c,
      assetId: info.upscaledAssetId,
      upscale: {
        ...info,
        status: 'approved',
        approvedAt: new Date().toISOString(),
      },
    };
  });
}

// Non-destructive rollback to original source asset (keeps upscaledAssetId cached
// so the user can re-apply later without spending credits again).
export function revertClipUpscale(sequence: ProductionSequence, clipId: string): ProductionSequence {
  return mapVisualClip(sequence, clipId, (c) => {
    if (!c.upscale) return c;
    return {
      ...c,
      assetId: c.upscale.originalAssetId,
      upscale: {
        ...c.upscale,
        status: 'reverted',
      },
    };
  });
}

// Re-apply an already-generated cached upscale without re-running the AI model.
export function reapplyClipUpscale(sequence: ProductionSequence, clipId: string): ProductionSequence {
  return mapVisualClip(sequence, clipId, (c) => {
    if (!c.upscale) return c;
    return {
      ...c,
      assetId: c.upscale.upscaledAssetId,
      upscale: {
        ...c.upscale,
        status: 'approved',
        approvedAt: new Date().toISOString(),
      },
    };
  });
}

// Discard a pending or reverted upscale reference (if currently approved, reverts first).
export function discardClipUpscale(sequence: ProductionSequence, clipId: string): ProductionSequence {
  return mapVisualClip(sequence, clipId, (c) => {
    if (!c.upscale) return c;
    const { upscale, ...rest } = c;
    return {
      ...rest,
      assetId: upscale.status === 'approved' ? upscale.originalAssetId : c.assetId,
    } as typeof c;
  });
}
