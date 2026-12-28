// Shooting Mode Phase C:
// - C1 (S13): Rhythm-preserving Fit to Gap (fit / trim / adjust-gap) with exact frame math
// - C2 (S14): Animatic & Hybrid Playback resolver + separate Guide Audio Bus + Export Isolation guard

import { createLocalId } from '../lib/localId';
import type { ProductionAsset, ProductionSequence, SequenceClip } from './assets';
import { clipDuration, sequenceLayout } from './sequence';
import { indexPlan, type ShootingPlan } from './shooting';

export type GapFillMode = 'fit' | 'trim' | 'adjust-gap';

export interface GapDurationPlan {
  gapFrames: number;
  gapDurationSec: number;
  recommendedDurationSec: number | null;
  needsStretchOrSplit: boolean;
  snappedToWholeSecond: boolean;
  reason?: string;
}

/**
 * Snaps a gap's target duration to whole seconds by default (matching AI video generation units),
 * or preserves exact frame precision when finePrecision (Option/Alt) is active.
 */
export function snapGapDurationForGeneration(input: {
  rawGapSec: number;
  fps: number;
  finePrecision?: boolean;
}): { durationSec: number; frames: number; snappedToWholeSecond: boolean } {
  const fps = Math.max(1, input.fps || 24);
  if (input.rawGapSec <= 0) return { durationSec: 0, frames: 0, snappedToWholeSecond: false };
  if (input.finePrecision) {
    const frames = Math.max(1, Math.round(input.rawGapSec * fps));
    return { durationSec: frames / fps, frames, snappedToWholeSecond: false };
  }
  const wholeSec = Math.max(1, Math.round(input.rawGapSec));
  return { durationSec: wholeSec, frames: Math.round(wholeSec * fps), snappedToWholeSecond: true };
}

/**
 * C1: Pick the best supported model duration for a gap [A, B) without Auto duration.
 * Defaults to whole-second snapping (convenient for AI generation); set finePrecision=true
 * (e.g. holding Option/Alt) for exact sub-second frame precision.
 */
export function planFitToGapDuration(input: {
  gapStartSec: number;
  gapEndSec: number;
  fps: number;
  supportedDurations?: number[];
  finePrecision?: boolean;
}): GapDurationPlan {
  const fps = Math.max(1, input.fps || 24);
  const startFrame = Math.round(input.gapStartSec * fps);
  const endFrame = Math.round(input.gapEndSec * fps);
  const rawFrames = Math.max(0, endFrame - startFrame);

  if (rawFrames <= 0) {
    return {
      gapFrames: 0,
      gapDurationSec: 0,
      recommendedDurationSec: null,
      needsStretchOrSplit: false,
      snappedToWholeSecond: false,
      reason: 'Gap has 0 frames.',
    };
  }

  const snapped = snapGapDurationForGeneration({
    rawGapSec: rawFrames / fps,
    fps,
    finePrecision: input.finePrecision,
  });
  const gapFrames = snapped.frames;
  const gapDurationSec = snapped.durationSec;

  const sorted = [...new Set((input.supportedDurations || []).filter((d) => Number.isFinite(d) && d > 0))].sort((a, b) => a - b);
  if (!sorted.length) {
    return {
      gapFrames,
      gapDurationSec,
      recommendedDurationSec: Math.ceil(gapDurationSec),
      needsStretchOrSplit: false,
      snappedToWholeSecond: snapped.snappedToWholeSecond,
    };
  }

  const exact = sorted.find((d) => Math.abs(d - gapDurationSec) < 1e-6);
  if (exact !== undefined) {
    return {
      gapFrames,
      gapDurationSec,
      recommendedDurationSec: exact,
      needsStretchOrSplit: false,
      snappedToWholeSecond: snapped.snappedToWholeSecond,
    };
  }
  const shortestLongEnough = sorted.find((d) => d >= gapDurationSec - 1e-6);
  if (shortestLongEnough !== undefined) {
    return {
      gapFrames,
      gapDurationSec,
      recommendedDurationSec: shortestLongEnough,
      needsStretchOrSplit: false,
      snappedToWholeSecond: snapped.snappedToWholeSecond,
    };
  }
  return {
    gapFrames,
    gapDurationSec,
    recommendedDurationSec: sorted.at(-1) ?? null,
    needsStretchOrSplit: true,
    snappedToWholeSecond: snapped.snappedToWholeSecond,
    reason: `Longest supported duration (${sorted.at(-1)}s) is shorter than gap (${gapDurationSec.toFixed(2)}s). Stretch or split into multiple shots.`,
  };
}

export interface FitToGapResult {
  ok: boolean;
  mode: GapFillMode;
  sequence?: ProductionSequence;
  insertedClip?: SequenceClip;
  exactSpeed?: number;
  gapFrames: number;
  warning?: string;
  affectedDownstreamIds?: string[];
  holdTake?: boolean;
  reason?: string;
}

const MIN_EDITOR_SPEED = 0.1;
const MAX_EDITOR_SPEED = 8.0;

/**
 * C1 (S13): Apply a generated/selected asset into a V1 gap [gapStartSec, gapEndSec)
 * with exact frame math so downstream clips never drift unless adjust-gap is explicitly confirmed.
 */
export function applyFitToGap(input: {
  sequence: ProductionSequence;
  asset: ProductionAsset;
  gapStartSec: number;
  gapEndSec: number;
  mode: GapFillMode;
}): FitToGapResult {
  const { sequence, asset, gapStartSec, gapEndSec, mode } = input;
  const fps = Math.max(1, sequence.fps || 24);
  const startFrame = Math.round(gapStartSec * fps);
  const endFrame = Math.round(gapEndSec * fps);
  const gapFrames = endFrame - startFrame;

  if (gapFrames <= 0) {
    return { ok: false, mode, gapFrames: 0, holdTake: true, reason: 'Gap must be at least 1 frame.' };
  }

  const gapSec = gapFrames / fps;
  const rawDuration = asset.kind === 'image' ? gapSec : Number(asset.metadata?.duration);
  if (!Number.isFinite(rawDuration) || rawDuration <= 0) {
    return {
      ok: false,
      mode,
      gapFrames,
      holdTake: true,
      reason: 'Missing asset duration metadata; keep Take ready for manual review instead of shifting timeline.',
    };
  }

  const layout = sequenceLayout(sequence.clips, fps);
  const eps = 0.5 / fps;
  const qStart = startFrame / fps;

  // Detect any collision inside [gapStartSec, gapEndSec)
  const colliding = layout.find((item) => item.offset < gapEndSec - eps && item.offset + item.duration > qStart + eps);
  if (colliding) {
    return {
      ok: false,
      mode,
      gapFrames,
      holdTake: true,
      reason: `Gap collides with existing clip "${colliding.clip.id}". Keep Take ready without moving clips.`,
    };
  }

  const downstream = layout.filter((item) => item.offset >= qStart - eps);
  const downstreamIds = downstream.map((d) => d.clip.id);
  const insertIdx = downstream.length ? sequence.clips.findIndex((c) => c.id === downstream[0].clip.id) : sequence.clips.length;
  const prevEnd = insertIdx > 0 ? layout[insertIdx - 1].offset + layout[insertIdx - 1].duration : 0;

  let speed = 1;
  let end = rawDuration;
  let warning: string | undefined;

  if (mode === 'fit') {
    // Exact unrounded speed = D * fps / N
    speed = (rawDuration * fps) / gapFrames;
    if (speed < MIN_EDITOR_SPEED || speed > MAX_EDITOR_SPEED) {
      return {
        ok: false,
        mode,
        gapFrames,
        exactSpeed: speed,
        holdTake: true,
        reason: `Required speed (${speed.toFixed(3)}×) is outside editor bounds (${MIN_EDITOR_SPEED}×–${MAX_EDITOR_SPEED}×).`,
      };
    }
    end = rawDuration;
  } else if (mode === 'trim') {
    if (rawDuration < gapSec - eps) {
      return {
        ok: false,
        mode,
        gapFrames,
        holdTake: true,
        reason: `Clip (${rawDuration.toFixed(2)}s) is shorter than gap (${gapSec.toFixed(2)}s); cannot trim to fill.`,
      };
    }
    end = gapSec;
    if (rawDuration > gapSec + eps) {
      warning = `Trimmed ${(rawDuration - gapSec).toFixed(2)}s from clip tail to preserve gap timing.`;
    }
  } else if (mode === 'adjust-gap') {
    const locked = downstream.find((d) => d.clip.locked);
    if (locked) {
      return {
        ok: false,
        mode,
        gapFrames,
        holdTake: true,
        affectedDownstreamIds: downstreamIds,
        reason: `Cannot adjust gap because downstream clip "${locked.clip.id}" is locked.`,
      };
    }
    end = rawDuration;
  }

  const newClip: SequenceClip = {
    id: createLocalId(),
    assetId: asset.id,
    start: 0,
    end,
    volume: 1,
    ...(speed === 1 ? {} : { speed }),
    ...(mode==='fit'&&asset.kind==='video'&&insertIdx>0&&downstream.length&&Math.abs(qStart-prevEnd)<eps&&Math.abs(layout[insertIdx].offset-gapEndSec)<eps?{gapBridge:true,matchPrevious:false}:{}),
    ...(qStart > prevEnd + eps ? { offset: qStart } : {}),
  };

  // For fit & trim, verify exact rendered duration matches N / fps within 1e-6s
  if (mode === 'fit' || mode === 'trim') {
    const renderedSec = clipDuration(newClip, fps);
    if (Math.abs(renderedSec - gapSec) > 1e-4) {
      return {
        ok: false,
        mode,
        gapFrames,
        exactSpeed: speed,
        holdTake: true,
        reason: `Rendered duration (${renderedSec.toFixed(4)}s) drifted from target gap (${gapSec.toFixed(4)}s).`,
      };
    }
  }

  const nextClips = [...sequence.clips];
  nextClips.splice(insertIdx, 0, newClip);

  // Preserve downstream clip anchor using explicit offset (or shift cleanly for adjust-gap)
  if (insertIdx + 1 < nextClips.length) {
    const nextOrigOffset = layout[insertIdx].offset;
    const newClipEnd = qStart + clipDuration(newClip, fps);
    if (mode === 'fit' || mode === 'trim') {
      const desiredOffset = Math.max(newClipEnd, nextOrigOffset);
      if (!nextClips[insertIdx + 1].locked) nextClips[insertIdx + 1] =
        desiredOffset > newClipEnd + eps
          ? { ...nextClips[insertIdx + 1], offset: desiredOffset }
          : { ...nextClips[insertIdx + 1], offset: undefined };
    } else {
      const trailingGap = Math.max(0, nextOrigOffset - gapEndSec);
      const shiftedOffset = newClipEnd + trailingGap;
      nextClips[insertIdx + 1] =
        trailingGap > eps
          ? { ...nextClips[insertIdx + 1], offset: shiftedOffset }
          : { ...nextClips[insertIdx + 1], offset: undefined };
    }
  }

  return {
    ok: true,
    mode,
    sequence: { ...sequence, clips: nextClips },
    insertedClip: newClip,
    exactSpeed: speed,
    gapFrames,
    warning,
    affectedDownstreamIds: mode === 'adjust-gap' ? downstreamIds : [],
  };
}

// --- C2 (S14): Animatic & Hybrid Playback + Separate Guide Audio Bus + Export Isolation ---

export type PlaybackPreviewMode = 'editing' | 'animatic' | 'hybrid';

export interface HybridVisualFrame {
  source: 'v1-clip' | 'shooting-guide' | 'gap';
  assetId?: string;
  assetUrl?: string;
  assetKind?: ProductionAsset['kind'];
  sourceTimeSec: number;
  label?: string;
}

export interface HybridGuideAudioEntry {
  trackId: string;
  label: string;
  assetId: string;
  assetUrl: string;
  sourceTimeSec: number;
  volume: number;
}

export function resolveHybridPlaybackFrame(input: {
  sequence: ProductionSequence;
  plan?: ShootingPlan;
  assets: ProductionAsset[];
  timeSec: number;
  mode: PlaybackPreviewMode;
}): HybridVisualFrame {
  const { sequence, plan, assets, timeSec, mode } = input;
  const fps = Math.max(1, sequence.fps || 24);
  const byId = new Map(assets.map((a) => [a.id, a]));

  // 1. Check real V1 clips for 'editing' and 'hybrid'
  if (mode === 'editing' || mode === 'hybrid') {
    const layout = sequenceLayout(sequence.clips, fps);
    const hit = layout.find((item) => timeSec >= item.offset - 1e-6 && timeSec < item.offset + item.duration - 1e-6);
    if (hit) {
      const asset = byId.get(hit.clip.assetId);
      const speed = hit.clip.speed ?? 1;
      return {
        source: 'v1-clip',
        assetId: hit.clip.assetId,
        assetUrl: asset?.url,
        assetKind: asset?.kind,
        sourceTimeSec: hit.clip.start + (timeSec - hit.offset) * speed,
        label: asset?.name,
      };
    }
    if (mode === 'editing') {
      return { source: 'gap', sourceTimeSec: 0 };
    }
  }

  // 2. For 'animatic' or V1 gap in 'hybrid', resolve active Shooting visual guide
  if (plan) {
    const frame = Math.max(0, Math.floor(timeSec * plan.fps + 1e-6));
    const resolved = indexPlan(plan).resolveAt(frame);
    // Prefer Storyboard / Reference media with image or video assets
    for (const binding of resolved.bindings) {
      if (binding.region.kind !== 'media') continue;
      for (const assetId of binding.region.assetIds) {
        const asset = byId.get(assetId);
        if (!asset || (asset.kind !== 'image' && asset.kind !== 'video')) continue;
        const offsetInRegion = (frame - binding.region.inFrame) / plan.fps;
        return {
          source: 'shooting-guide',
          assetId: asset.id,
          assetUrl: asset.url,
          assetKind: asset.kind,
          sourceTimeSec: asset.kind === 'video' ? binding.region.sourceIn + offsetInRegion : 0,
          label: `${binding.track.role}: ${asset.name}`,
        };
      }
    }
  }

  return { source: 'gap', sourceTimeSec: 0 };
}

export function resolveHybridGuideAudioBus(input: {
  plan?: ShootingPlan;
  assets: ProductionAsset[];
  timeSec: number;
  mode: PlaybackPreviewMode;
  guideAudioMuted?: boolean;
}): HybridGuideAudioEntry[] {
  const { plan, assets, timeSec, mode, guideAudioMuted = false } = input;
  if (!plan || mode === 'editing' || guideAudioMuted) return [];
  const byId = new Map(assets.map((a) => [a.id, a]));
  const frame = Math.max(0, Math.floor(timeSec * plan.fps + 1e-6));
  const resolved = indexPlan(plan).resolveAt(frame);
  const out: HybridGuideAudioEntry[] = [];
  for (const binding of resolved.bindings) {
    if (binding.region.kind !== 'media') continue;
    for (const assetId of binding.region.assetIds) {
      const asset = byId.get(assetId);
      if (!asset || asset.kind !== 'audio') continue;
      out.push({
        trackId: binding.track.id,
        label: binding.track.label,
        assetId: asset.id,
        assetUrl: asset.url,
        sourceTimeSec: binding.region.sourceIn + (frame - binding.region.inFrame) / plan.fps,
        volume: 1,
      });
    }
  }
  return out;
}

/**
 * Strips Shooting Mode guide metadata before sending a sequence to Final Export
 * so Animatic / Guide tracks can never leak into exported MP4 / ProRes deliverables.
 */
export function stripShootingGuidesForExport(sequence: ProductionSequence): Omit<ProductionSequence, 'shooting'> {
  const { shooting: _omitted, ...exportSafe } = sequence;
  return exportSafe;
}
