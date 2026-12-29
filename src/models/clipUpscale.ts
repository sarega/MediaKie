import {projectDimensions} from './projectFormat';
// Non-destructive per-clip AI Upscale, Review, Approve/Replace, Rollback, and Export resolution checks.
import type {
  ClipUpscaleInfo,
  ProductionAsset,
  ProductionSequence,
  SequenceClip,
  SequenceResolution,
} from './assets';
import { MODEL_REGISTRY, estimateCost } from './registry';

export const SEQUENCE_RESOLUTIONS: readonly SequenceResolution[] = ['720p', '1080p', '1440p', '2160p'] as const;
export type UpscaleTargetResolution = '1080p' | '1440p' | '2160p';
export type VideoUpscaleModelId = 'video/upscale' | 'topaz/video-upscale';

export function topazFactorForTarget(res: UpscaleTargetResolution): '2' | '4' {
  return res === '2160p' ? '4' : '2';
}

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
  targetRes?: SequenceResolution,
): LowResClipEntry[] {
  const dim=projectDimensions(sequence);
  const targetHeight=targetRes?resolutionHeight(targetRes):Math.min(dim.width,dim.height);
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

/**
 * Stages a completed upscale asset onto multiple clips at once (used when a
 * deduplicated source asset is shared across split clips on the timeline).
 */
export function stageAssetUpscaleReview(
  sequence: ProductionSequence,
  clipIds: string[],
  upscaledAssetId: string,
  model: string,
  resolution: UpscaleTargetResolution,
): ProductionSequence {
  const idSet = new Set(clipIds);
  const apply = <T extends SequenceClip>(c: T): T =>
    idSet.has(c.id)
      ? {
          ...c,
          upscale: {
            originalAssetId: c.upscale?.originalAssetId ?? c.assetId,
            upscaledAssetId,
            model,
            resolution,
            status: 'pending',
          },
        }
      : c;
  return {
    ...sequence,
    clips: sequence.clips.map(apply),
    overlays: sequence.overlays?.map(apply),
  };
}

/**
 * Approves & replaces all clips currently in 'pending' upscale review state in
 * one atomic undoable update, preserving originalAssetId for per-clip rollback.
 */
export function approveAllPendingUpscales(sequence: ProductionSequence): {
  sequence: ProductionSequence;
  approvedCount: number;
} {
  let approvedCount = 0;
  const now = new Date().toISOString();
  const apply = <T extends SequenceClip>(c: T): T => {
    if (c.locked || c.upscale?.status !== 'pending') return c;
    approvedCount++;
    return {
      ...c,
      assetId: c.upscale.upscaledAssetId,
      upscale: {
        ...c.upscale,
        status: 'approved',
        approvedAt: now,
      },
    };
  };
  return {
    sequence: {
      ...sequence,
      clips: sequence.clips.map(apply),
      overlays: sequence.overlays?.map(apply),
    },
    approvedCount,
  };
}

export function countPendingUpscales(sequence: ProductionSequence): number {
  let count = 0;
  for (const c of sequence.clips) if (!c.locked && c.upscale?.status === 'pending') count++;
  for (const ov of sequence.overlays ?? []) if (!ov.locked && ov.upscale?.status === 'pending') count++;
  return count;
}

export interface SingleUpscaleEstimate {
  modelId: string;
  credits: number | null;
  usd: number | null;
  durationSec: number;
}

export function estimateSingleUpscaleCost(
  asset: ProductionAsset,
  targetRes: UpscaleTargetResolution,
  videoModel: VideoUpscaleModelId = 'video/upscale',
): SingleUpscaleEstimate {
  const modelId = asset.kind === 'video' ? videoModel : 'topaz/image-upscale';
  const regModel = MODEL_REGISTRY.find((m) => m.id === modelId);
  const durationSec = asset.kind === 'video' ? Math.max(0, Number(asset.metadata?.duration) || 0) : 0;
  if (!regModel) return { modelId, credits: null, usd: null, durationSec };

  if (asset.kind === 'video') {
    const params =
      videoModel === 'topaz/video-upscale'
        ? { upscale_factor: topazFactorForTarget(targetRes) }
        : { resolution: upscaleApiParamFor(targetRes) };
    if (durationSec <= 0) return { modelId, credits: null, usd: null, durationSec: 0 };
    const est = estimateCost(regModel, 'kie', params, 'video', durationSec);
    return {
      modelId,
      credits: est.credits != null ? +est.credits.toFixed(2) : null,
      usd: est.usd != null ? +est.usd.toFixed(3) : null,
      durationSec,
    };
  }

  const params = { upscale_factor: topazFactorForTarget(targetRes) };
  const est = estimateCost(regModel, 'kie', params, 'image');
  return {
    modelId,
    credits: est.credits != null ? +est.credits.toFixed(2) : null,
    usd: est.usd != null ? +est.usd.toFixed(3) : null,
    durationSec: 0,
  };
}

export interface BatchUpscaleItemPlan {
  assetId: string;
  asset: ProductionAsset;
  clipIds: string[];
  kind: 'video' | 'image';
  modelId: string;
  resolution: UpscaleTargetResolution;
  durationSec: number;
  estimatedCredits: number | null;
  estimatedUsd: number | null;
}

export interface BatchUpscalePlan {
  selectedClipCount: number;
  eligibleClipCount: number;
  uniqueItems: BatchUpscaleItemPlan[];
  skippedAlreadyAtTarget: number;
  skippedLocked: number;
  totalVideoSec: number;
  videoCount: number;
  imageCount: number;
  estimatedCredits: number;
  estimatedUsd: number;
  unknownCostCount: number;
  /** Rough wall-clock range in minutes (with concurrency=2). */
  estimatedMinutesLow: number;
  estimatedMinutesHigh: number;
}

/**
 * Deduplicates selected clips by source asset, skips locked & already-at-target
 * clips, and calculates exact total duration & credit cost before submission.
 */
export function planBatchUpscale(
  sequence: ProductionSequence,
  assets: ProductionAsset[],
  selectedClipIds: Iterable<string>,
  targetRes: UpscaleTargetResolution,
  videoModel: VideoUpscaleModelId = 'video/upscale',
): BatchUpscalePlan {
  const idSet = new Set(selectedClipIds);
  const byId = new Map(assets.map((a) => [a.id, a]));
  const targetHeight = resolutionHeight(targetRes);
  const threshold = Math.round(targetHeight * 0.92);

  let selectedClipCount = 0;
  let eligibleClipCount = 0;
  let skippedAlreadyAtTarget = 0;
  let skippedLocked = 0;

  const grouped = new Map<string, { asset: ProductionAsset; clipIds: string[] }>();
  const visualClips: SequenceClip[] = [...sequence.clips, ...(sequence.overlays ?? [])];

  for (const clip of visualClips) {
    if (!idSet.has(clip.id)) continue;
    selectedClipCount++;
    if (clip.locked) {
      skippedLocked++;
      continue;
    }
    const asset = byId.get(clip.assetId);
    if (!asset || (asset.kind !== 'video' && asset.kind !== 'image')) continue;
    const h = clipSourceShortSide(asset);
    if (h !== null && h >= threshold) {
      skippedAlreadyAtTarget++;
      continue;
    }
    eligibleClipCount++;
    const existing = grouped.get(asset.id);
    if (existing) {
      existing.clipIds.push(clip.id);
    } else {
      grouped.set(asset.id, { asset, clipIds: [clip.id] });
    }
  }

  const uniqueItems: BatchUpscaleItemPlan[] = [];
  let totalVideoSec = 0;
  let videoCount = 0;
  let imageCount = 0;
  let estimatedCredits = 0;
  let estimatedUsd = 0;
  let unknownCostCount = 0;

  for (const { asset, clipIds } of grouped.values()) {
    const est = estimateSingleUpscaleCost(asset, targetRes, videoModel);
    if (asset.kind === 'video') {
      videoCount++;
      totalVideoSec += est.durationSec;
    } else {
      imageCount++;
    }
    if (est.credits !== null) {
      estimatedCredits += est.credits;
      estimatedUsd += est.usd ?? est.credits * 0.005;
    } else {
      unknownCostCount++;
    }
    uniqueItems.push({
      assetId: asset.id,
      asset,
      clipIds,
      kind: asset.kind as 'video' | 'image',
      modelId: est.modelId,
      resolution: targetRes,
      durationSec: est.durationSec,
      estimatedCredits: est.credits,
      estimatedUsd: est.usd,
    });
  }

  // Rough wall-clock processing estimate (with 2 concurrent remote upscale jobs):
  // ~4-10s processing per 1s of video at 2K/4K, plus ~10-20s per image.
  const secFactorLow = targetRes === '2160p' ? 4 : 2.5;
  const secFactorHigh = targetRes === '2160p' ? 10 : 6;
  const concurrency = Math.max(1, Math.min(2, uniqueItems.length));
  const rawLowSec = (totalVideoSec * secFactorLow + imageCount * 8) / concurrency;
  const rawHighSec = (totalVideoSec * secFactorHigh + imageCount * 20) / concurrency;

  return {
    selectedClipCount,
    eligibleClipCount,
    uniqueItems,
    skippedAlreadyAtTarget,
    skippedLocked,
    totalVideoSec: +totalVideoSec.toFixed(1),
    videoCount,
    imageCount,
    estimatedCredits: +estimatedCredits.toFixed(2),
    estimatedUsd: +estimatedUsd.toFixed(2),
    unknownCostCount,
    estimatedMinutesLow: Math.max(0.5, +(rawLowSec / 60).toFixed(1)),
    estimatedMinutesHigh: Math.max(1, +(rawHighSec / 60).toFixed(1)),
  };
}
